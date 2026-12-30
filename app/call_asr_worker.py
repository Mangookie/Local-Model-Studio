"""Short foreground voice-turn ASR only; never records audio or retains inputs."""
import os
import sys
import json
import time
import subprocess
import hashlib
import gc
import math
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parent.parent
MAX_SAMPLES = 16000 * 21
MAX_BYTES = 12 * 1024 * 1024

def ms(start):
    return round((time.perf_counter() - start) * 1000, 3)

def emit(value):
    print(json.dumps(value, ensure_ascii=True), flush=True)

init = time.perf_counter()
import numpy as np
from faster_whisper import WhisperModel
sys.path.insert(0, str(Path(__file__).resolve().parent))
from asr_profile import transcription_metadata
from call_asr_policy import initial_tier, fallback_reason
MODELS = ROOT / "local-ai" / "models"
SPEECH_MODELS = MODELS / "speech-recognition"
BASE = SPEECH_MODELS / "whisper-base"
BASE_MANIFEST = {
    "config.json": (2309, "git", "867cf1a0fece1394e01d55e287ba2f09a577c046"),
    "model.bin": (145217532, "sha256", "d01c3014881c9c6f3133c182f3d2887eb6ca1c789a7538c5c007196857a0a6a9"),
    "tokenizer.json": (2203239, "git", "7818adb6de9fa3064d3ff81226fdd675be1f6344"),
    "vocabulary.txt": (459861, "git", "c9074644d9d1205686f16d411564729461324b75"),
}
def regular_model_directory(folder):
    try:
        if not folder.is_dir() or folder.is_symlink() or folder.resolve() != folder:
            return False
        return all((folder / name).is_file() and not (folder / name).is_symlink()
                   and (folder / name).stat().st_nlink == 1 for name in BASE_MANIFEST)
    except OSError:
        return False

def verify_base():
    if not regular_model_directory(BASE):
        return False
    try:
        for name,(size,kind,want) in BASE_MANIFEST.items():
            f = BASE / name
            if f.stat().st_size != size:
                return False
            h = hashlib.sha256() if kind == "sha256" else hashlib.sha1()
            if kind == "git":
                h.update(("blob " + str(size) + "\0").encode("ascii"))
            with f.open("rb") as source:
                while True:
                    data = source.read(1024 * 1024)
                    if not data:
                        break
                    h.update(data)
            if h.hexdigest() != want:
                return False
        return True
    except OSError:
        return False

BASE_OK = verify_base()
SMALL = next((p for p in (SPEECH_MODELS / "whisper-small", MODELS / "whisper-small") if regular_model_directory(p)), None)
if SMALL is None:
    raise RuntimeError("local Small model unavailable")
import_ms = ms(init)
model = None
model_tier = None
def switch_model(tier):
    global model, model_tier
    if model is not None and model_tier == tier:
        return 0.0, True
    start = time.perf_counter()
    if model is not None:
        # Never instantiate a second model before dropping the first model's
        # CPU weights. A failed unload ends this job instead of double loading.
        try:
            unload = getattr(model.model, "unload_model", None)
            if callable(unload):
                unload()
        finally:
            model = None
            model_tier = None
            gc.collect()
    target = BASE if tier == "base" else SMALL
    model = WhisperModel(str(target), device="cpu", compute_type="int8",
                         cpu_threads=min(6, max(2, (os.cpu_count() or 4) - 2)),
                         local_files_only=True)
    model_tier = tier
    return ms(start), False

def recognize(waveform, language, tier, accurate=False):
    segments, info = model.transcribe(
        waveform, language=None if language == "auto" else language,
        task="transcribe", beam_size=3 if tier == "small" and accurate else 1,
        best_of=1, temperature=0.0,
        condition_on_previous_text=False, vad_filter=False,
        language_detection_segments=1, language_detection_threshold=0.6)
    rows = list(segments)
    text = "\n".join(s.text.strip() for s in rows if s.text.strip())[:4000]
    def vals(name):
        return [v for s in rows for v in [getattr(s,name,None)]
                if isinstance(v,(int,float)) and math.isfinite(v)]
    lp = vals("avg_logprob")
    ns = vals("no_speech_prob")
    cr = vals("compression_ratio")
    quality = {"avgLogprob":round(sum(lp)/len(lp),4) if lp else None,
               "maxNoSpeech":round(max(ns),4) if ns else None,
               "maxCompression":round(max(cr),4) if cr else None}
    return text, transcription_metadata(info, language), quality

emit({"type":"ready", "timings":{"importMs":import_ms},"baseAvailable":BASE_OK})

def decode(value):
    # Decode incrementally through the bundled PyAV, never an unbounded
    # whole-file conversion. Compatible with single-frame and list resamplers.
    fmt = {"wav":"wav","webm":"matroska","ogg":"ogg","mp4":"mov","m4a":"mov","mov":"mov","mp3":"mp3","aac":"aac","flac":"flac"}.get(value.suffix.lower().lstrip('.'))
    if not fmt:
        raise ValueError("format")
    try:
        import av
        pieces = []
        count = 0
        opts = {"protocol_whitelist":"file,pipe"}
        if fmt == "mov":
            opts["enable_drefs"] = "0"
        with value.open("rb") as local_source, av.open(local_source, mode="r", format=fmt, options=opts) as source:
            stream = next(s for s in source.streams if s.type == "audio")
            resampler = av.AudioResampler(format="s16", layout="mono", rate=16000)
            def collect(frames):
                nonlocal count
                if frames is None:
                    return
                if not isinstance(frames, (list, tuple)):
                    frames = [frames]
                for frame in frames:
                    arr = frame.to_ndarray().reshape(-1).astype(np.int16, copy=False)
                    count += arr.size
                    if count > MAX_SAMPLES:
                        raise ValueError("duration")
                    pieces.append(arr.copy())
            for frame in source.decode(stream):
                collect(resampler.resample(frame))
            collect(resampler.resample(None))
        if not pieces:
            return np.empty(0, dtype=np.float32), "pyav"
        return np.concatenate(pieces).astype(np.float32) / 32768.0, "pyav"
    except ValueError:
        raise
    except Exception:
        # Keep the existing, bounded FFmpeg path as compatibility fallback.
        # No model or runtime change, download or external connection.
        proc = subprocess.run(
            [str(ROOT / "local-ai" / "tools" / "ffmpeg" / "ffmpeg.exe"),
             "-nostdin", "-hide_banner", "-loglevel", "error", "-protocol_whitelist", "file,pipe", "-f", fmt, *(["-enable_drefs", "0"] if fmt == "mov" else []), "-i", str(value),
             "-vn", "-t", "21.05", "-f", "f32le", "-ac", "1", "-ar", "16000", "-"],
            stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=True, timeout=12,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        data = np.frombuffer(proc.stdout, dtype=np.float32)
        if data.size > MAX_SAMPLES:
            raise ValueError("duration")
        return data, "ffmpeg"

def run(request):
    if not isinstance(request, dict) or set(request) != {"id","input","target","language"}:
        raise ValueError("request")
    language = request["language"]
    if language not in ("auto","ru","en"):
        raise ValueError("language")
    value, target = Path(request["input"]), Path(request["target"])
    if (not value.is_absolute() or not target.is_absolute() or not value.is_file()
        or value.is_symlink() or value.stat().st_size > MAX_BYTES or value.stat().st_size < 1
        or target.exists() or target.is_symlink() or target.suffix.lower() != ".txt"):
        raise ValueError("path")
    data = ROOT / "data"
    if value.parent not in (data / "outputs", data / "call-media") or target.parent != value.parent or value.parent.resolve() != value.parent.absolute() or value.resolve() != value.absolute() or value.stat().st_nlink != 1:
        raise ValueError("path")
    if value.parent == data / "call-media" and (not re.fullmatch(r"[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}-input\.(?:wav|webm|ogg|mp4|m4a|mp3|aac|flac|mov)", value.name) or target.name != value.name[:36] + ".txt"):
        raise ValueError("path")
    start = time.perf_counter()
    waveform, decoder = decode(value)
    decode_ms = ms(start)
    load_ms = 0.0
    infer_ms = 0.0
    tier = None
    reason = None
    model_warm = False
    attempts = 0
    quality = None
    if waveform.size == 0 or float(np.max(np.abs(waveform))) < 0.0001:
        transcript = ""
        metadata = {"language":None,"languageProbability":None,"requestedLanguage":language}
    else:
        tier, reason = initial_tier(waveform.size / 16000, BASE_OK)
        try:
            load_ms, model_warm = switch_model(tier)
        except Exception:
            if tier != "base":
                raise
            tier, reason = "small", "base-load-failed"
            load_ms, model_warm = switch_model(tier)
        start_infer = time.perf_counter()
        transcript, metadata, quality = recognize(waveform, language, tier, reason not in (None, "base-unavailable", "base-load-failed"))
        infer_ms = ms(start_infer)
        attempts = 1
        if tier == "base":
            correction = fallback_reason(transcript, metadata["languageProbability"], quality, language)
            if correction:
                tier, reason = "small", correction
                switched, model_warm = switch_model(tier)
                load_ms += switched
                start_infer = time.perf_counter()
                transcript, metadata, quality = recognize(waveform, language, tier, reason not in (None, "base-unavailable", "base-load-failed"))
                infer_ms += ms(start_infer)
                attempts += 1
    start_write = time.perf_counter()
    with target.open("x", encoding="utf-8") as file:
        file.write(transcript)
    write_ms = ms(start_write)
    return {"type":"result","id":request["id"],"transcription":metadata,
            "decoder":decoder,"tier":tier,"fallbackReason":reason,"attempts":attempts,"modelWarm":model_warm,"quality":quality,"timings":{"decodeMs":decode_ms,"modelLoadMs":load_ms,"inferenceMs":infer_ms,
            "writeMs":write_ms,"totalMs":ms(start)}}

while True:
    line = sys.stdin.readline(32769)
    if not line:
        break
    if len(line) > 32768 or not line.endswith("\n"):
        break
    req = None
    try:
        req = json.loads(line)
        emit(run(req))
    except Exception as error:
        # Error category only. Never log any paths, audio or transcript.
        emit({"type":"error","id":req.get("id") if isinstance(req,dict) else None,
              "code":"duration" if isinstance(error,ValueError) and str(error)=="duration" else "asr"})
    finally:
        req = None
        line = None
