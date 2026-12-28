# Synthetic on-device benchmark; no files or inputs outside Studio.
import ctypes, json, os, time
from ctypes import wintypes
from pathlib import Path
root=Path(__file__).resolve().parents[2]
class PMC(ctypes.Structure):
    _fields_=[('cb',wintypes.DWORD),('PageFaultCount',wintypes.DWORD)]+[(k,ctypes.c_size_t) for k in ('PeakWorkingSetSize','WorkingSetSize','QuotaPeakPagedPoolUsage','QuotaPagedPoolUsage','QuotaPeakNonPagedPoolUsage','QuotaNonPagedPoolUsage','PagefileUsage','PeakPagefileUsage','PrivateUsage')]
def memory():
    x=PMC();x.cb=ctypes.sizeof(x)
    ctypes.windll.kernel32.GetCurrentProcess.restype=wintypes.HANDLE
    get_info=ctypes.windll.psapi.GetProcessMemoryInfo
    get_info.argtypes=[wintypes.HANDLE,ctypes.POINTER(PMC),wintypes.DWORD]
    get_info.restype=wintypes.BOOL
    if not get_info(ctypes.windll.kernel32.GetCurrentProcess(),ctypes.byref(x),x.cb): return None
    return {'workingMiB':round(x.WorkingSetSize/1048576,1),'privateMiB':round(x.PrivateUsage/1048576,1)}
phases={};last=time.perf_counter()
def mark(key):
    global last
    now=time.perf_counter();phases[key]={'ms':round((now-last)*1000,1),'memory':memory()};last=now
import torch
mark('torchImport');import soundfile as sf
mark('soundfileImport');torch.set_num_threads(4)
mark('threads');model=torch.package.PackageImporter(str(root / 'local-ai' / 'models'/'silero-v5-ru.pt')).load_pickle('tts_models','model');model.to(torch.device('cpu'))
mark('modelLoad')
for i in range(3):
    audio=model.apply_tts(text='Проверка выполнена.',speaker='xenia',sample_rate=24000)
    mark('synthesis'+str(i+1));assert audio.numel()>1000
    path=root/'STUDIO-AUDIT-EVIDENCE-20261224'/('iteration3-warm-audio-'+str(i+1)+'.wav')
    sf.write(str(path),audio.detach().cpu().numpy(),24000);mark('write'+str(i+1))
print(json.dumps(phases,ensure_ascii=False))