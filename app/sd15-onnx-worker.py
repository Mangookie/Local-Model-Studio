"""Local ONNX Stable Diffusion 1.5 worker (Microsoft model, pinned files)."""
import argparse
import ctypes
import gc
import json
import math
import os
from pathlib import Path
import sys
import threading
import time

class MemoryStatus(ctypes.Structure):
    _fields_ = [('dwLength', ctypes.c_ulong),('dwMemoryLoad',ctypes.c_ulong),
                ('ullTotalPhys',ctypes.c_ulonglong),('ullAvailPhys',ctypes.c_ulonglong),
                ('ullTotalPageFile',ctypes.c_ulonglong),('ullAvailPageFile',ctypes.c_ulonglong),
                ('ullTotalVirtual',ctypes.c_ulonglong),('ullAvailVirtual',ctypes.c_ulonglong),
                ('ullAvailExtendedVirtual',ctypes.c_ulonglong)]

def free_ram():
    m=MemoryStatus();m.dwLength=ctypes.sizeof(m)
    if not ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(m)): raise RuntimeError('MEMORY_STATUS_UNAVAILABLE')
    return m.ullAvailPhys

def event(stage, **meta):
    print(json.dumps({'stage':stage,**meta},separators=(',',':')),flush=True)

def memory_watch(deadline):
    while True:
        try:
            if time.monotonic()>deadline:
                event('error',code='TIME_LIMIT')
                os._exit(74)
            if free_ram()<int(2.2*1024**3):
                event('error',code='MEMORY_GUARD')
                os._exit(72)
        except Exception:
            os._exit(73)
        time.sleep(.25)

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--runtime',required=True)
    parser.add_argument('--model-dir',required=True)
    parser.add_argument('--output',required=True)
    parser.add_argument('--steps',type=int,default=20,choices=range(4,26))
    parser.add_argument('--seed',type=int,default=42)
    parser.add_argument('--deadline-seconds',type=int,default=240,choices=range(30,901))
    args=parser.parse_args()
    request=json.loads(sys.stdin.readline(10001))
    prompt=request.get('prompt');negative=request.get('negative','')
    guidance=request.get('guidance',7.5)
    if not isinstance(prompt,str) or not prompt.strip() or len(prompt)>4000 or not isinstance(negative,str) or len(negative)>2000: raise ValueError('INVALID_PROMPT')
    if not isinstance(guidance,(int,float)) or not math.isfinite(guidance) or not 1<=guidance<=12 or not 0<=args.seed<=2**32-1:raise ValueError('INVALID_PARAMETERS')
    root=Path(args.model_dir).resolve(strict=True)
    runtime=Path(args.runtime).resolve(strict=True)
    if free_ram()<7*1024**3: raise RuntimeError('MEMORY_GUARD')
    threading.Thread(target=memory_watch,args=(time.monotonic()+args.deadline_seconds,),daemon=True).start()
    sys.path.insert(0,str(runtime))
    import onnxruntime as ort
    import numpy as np
    from PIL import Image
    from tokenizers import Tokenizer
    if 'DmlExecutionProvider' not in ort.get_available_providers(): raise RuntimeError('DML_UNAVAILABLE')
    def file(name):
        p=root/name
        if p.is_symlink() or p.resolve(strict=True).parent!=root or not p.is_file():raise RuntimeError('BAD_MODEL_PATH')
        return str(p)
    def session(name,provider='DmlExecutionProvider'):
        if free_ram()<int(2.8*1024**3):raise RuntimeError('MEMORY_GUARD')
        event('loading',component=name.split('.')[0],ram=round(free_ram()/1024**3,2))
        options=ort.SessionOptions()
        options.enable_mem_pattern=False;options.execution_mode=ort.ExecutionMode.ORT_SEQUENTIAL
        options.enable_cpu_mem_arena=False;options.intra_op_num_threads=2
        options.graph_optimization_level=ort.GraphOptimizationLevel.ORT_ENABLE_BASIC;options.log_severity_level=3
        now=time.monotonic()
        s=ort.InferenceSession(file(name),sess_options=options,providers=[provider,'CPUExecutionProvider'] if provider=='DmlExecutionProvider' else [provider])
        s.disable_fallback()
        if s.get_providers()[0]!=provider:raise RuntimeError('DML_UNAVAILABLE')
        event('loaded',component=name.split('.')[0],seconds=round(time.monotonic()-now,2),ram=round(free_ram()/1024**3,2))
        return s
    def dtype(inp):
        types={'tensor(float16)':np.float16,'tensor(float)':np.float32,'tensor(int64)':np.int64,'tensor(int32)':np.int32,'tensor(double)':np.float64}
        if inp.type not in types:raise RuntimeError('UNKNOWN_INPUT_TYPE')
        return types[inp.type]
    def inputs(s,values):
        out={}
        for i in s.get_inputs():
            if i.name not in values:raise RuntimeError('UNKNOWN_INPUT')
            arr=np.asarray(values[i.name],dtype=dtype(i))
            if len(arr.shape)!=len(i.shape) or any(isinstance(d,int) and arr.shape[k]!=d for k,d in enumerate(i.shape)):raise RuntimeError('INPUT_SHAPE_MISMATCH')
            out[i.name]=np.ascontiguousarray(arr)
        return out
    def finite(a,shape):
        if a.shape!=shape or not np.isfinite(a).all():raise RuntimeError('INVALID_OUTPUT')
        return a
    # The pinned tokenizer JSON uses an old ByteLevel postprocessor schema.
    # Instantiate its exact BPE vocabulary/merges and preserve the Microsoft
    # demo's explicit start/end tokens and 77-token padding.
    from tokenizers import models,normalizers,pre_tokenizers
    legacy=json.loads(Path(file('tokenizer.json')).read_text(encoding='utf-8'))
    bpe=legacy['model']
    tok=Tokenizer(models.BPE(vocab=bpe['vocab'],merges=[tuple(x.split(' ')) for x in bpe['merges']],end_of_word_suffix=bpe['end_of_word_suffix'],unk_token='<|endoftext|>'))
    tok.normalizer=normalizers.Lowercase();tok.pre_tokenizer=pre_tokenizers.WhitespaceSplit()
    def tokenize(text):
        tokens=[49406]+tok.encode(text).ids[:75]
        return tokens+[49407]*(77-len(tokens))
    ids=np.array([tokenize(prompt),tokenize(negative)],dtype=np.int32)
    if ids.shape!=(2,77) or np.any(ids[:,0]!=49406):raise RuntimeError('TOKENIZER_MISMATCH')
    encoder=session('Stable-Diffusion-v1.5-text-encoder-float16.onnx','CPUExecutionProvider')
    embeddings=finite(encoder.run(['last_hidden_state'],inputs(encoder,{'input_ids':ids}))[0],(2,77,768))
    del encoder;gc.collect();event('encoded')
    # Standard SD 1.5 scaled-linear beta schedule, Euler discrete epsilon prediction.
    # Reference: Microsoft WebNN SD1.5 demo's Euler denoising equations and shapes.
    betas=np.linspace(math.sqrt(.00085),math.sqrt(.012),1000,dtype=np.float64)**2
    alphas=np.cumprod(1-betas);training_sigmas=np.sqrt((1-alphas)/alphas)
    timesteps=np.linspace(999,0,args.steps,dtype=np.float64)
    sigmas=np.concatenate([np.interp(timesteps,np.arange(1000),training_sigmas),[0.]])
    rng=np.random.default_rng(args.seed)
    latents=rng.standard_normal((1,4,64,64),dtype=np.float32)*np.float32(sigmas[0])
    unet=session('sd-unet-v1.5-model-b2c4h64w64s77-float16-compute-and-inputs-layernorm.onnx')
    for idx,t in enumerate(timesteps):
        if free_ram()<int(2.6*1024**3):raise RuntimeError('MEMORY_GUARD')
        now=time.monotonic();sigma=float(sigmas[idx])
        sample=latents/np.float32(math.sqrt(sigma*sigma+1))
        model_inputs={'sample':np.repeat(sample,2,axis=0),'timestep':np.array([round(t),round(t)],dtype=np.int64),'encoder_hidden_states':embeddings}
        pred=finite(unet.run(None,inputs(unet,model_inputs))[0],(2,4,64,64)).astype(np.float32)
        eps=pred[1:2]+np.float32(guidance)*(pred[0:1]-pred[1:2])
        latents+=eps*np.float32(sigmas[idx+1]-sigma)
        finite(latents,(1,4,64,64))
        event('sampling',completed=idx+1,total=args.steps,seconds=round(time.monotonic()-now,2),ram=round(free_ram()/1024**3,2))
    del unet;gc.collect()
    decoder=session('Stable-Diffusion-v1.5-vae-decoder-float16-fp32-instancenorm.onnx')
    result=finite(decoder.run(None,inputs(decoder,{'latent_sample':latents/np.float32(.18215)}))[0],(1,3,512,512)).astype(np.float32)
    del decoder;gc.collect()
    pixels=np.clip(result[0].transpose(1,2,0)/2+.5,0,1)
    image=Image.fromarray(np.rint(pixels*255).astype(np.uint8),'RGB')
    # Always run the vendor's output safety checker before releasing pixels.
    checker=session('safety_checker_int32_reduceSum.onnx','CPUExecutionProvider')
    resized=np.asarray(image.resize((224,224),Image.Resampling.BICUBIC),dtype=np.float32)/255
    clip=((resized-np.array([.48145466,.4578275,.40821073],dtype=np.float32))/np.array([.26862954,.26130258,.27577711],dtype=np.float32)).transpose(2,0,1)[None]
    im_meta=next(i for i in checker.get_inputs() if i.name=='images')
    image_input=resized[None] if im_meta.shape[1:3]==[224,224] or any(not isinstance(d,int) for d in im_meta.shape[1:3]) else pixels[None]
    flag=checker.run(['has_nsfw_concepts'],inputs(checker,{'clip_input':clip,'images':image_input}))[0]
    if np.asarray(flag).size!=1 or bool(np.asarray(flag).reshape(-1)[0]):raise RuntimeError('SAFETY_FILTERED')
    del checker;gc.collect();event('safety_passed')
    with open(args.output,'xb') as f:image.save(f,format='PNG');f.flush();os.fsync(f.fileno())
    event('done',width=512,height=512,steps=args.steps)

if __name__=='__main__':
    try:main()
    except Exception as exc:
        # Diagnostic stderr carries internal runtime error only; caller never forwards it verbatim.
        import traceback
        traceback.print_exc(file=sys.stderr)
        sys.exit(1)
