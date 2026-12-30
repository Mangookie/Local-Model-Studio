"""Offline Chatterbox multilingual CPU worker. JSON in/out, no remote access."""
import argparse
import base64
import hashlib
import io
import json
import math
import os
from pathlib import Path
import re
import sys
import tempfile
import time
import unicodedata
import uuid
import wave

sys.dont_write_bytecode = True

ROOT = Path(__file__).resolve().parents[1]
TOOLS = ROOT / "local-ai" / "tools" / "chatterbox"
PACKAGE = TOOLS / "chatterbox_addon"
MODELS = ROOT / "local-ai" / "models" / "speech-synthesis" / "chatterbox"
OUTPUTS = ROOT / "data" / "outputs"
CALL_MEDIA = ROOT / "data" / "call-media"
SOURCE_HASHES = {
    "__init__.py": "d992a0ffc52de73d76660f173246aee51f233e0037b056037135d7907ca32cc1",
    "dsp.py": "6eecc8cfb9fda4b15580df6ced0a5ef720ff085afcc693119754494d58165c8c",
    "engine.py": "9a4fdd6495b280021eb25975ed964e81a478daf1d84f05f018d555323c7f6307",
    "numbers.py": "a817970fadc6d86d8cdb310a89b25113d63de9dab105508e6e7fe2fe6fb018ea",
    "onnxdata.py": "897b9a12021960999743a5b0fc9f83d5b39e12fd7ff8cd02cf8d044212a7a6d7",
    "pins.json": "c9d9cb228f2b9e172fc969438fe27c22e8da08b73870416cbb267157023ac8dd",
    "text.py": "9d6075e6eed4b265e62d3fb7cd7665df1ca0781e1adc4194c45ec694af091f24",
}
SAMPLE_RATE = 24000
MAX_TEXT = 3600
MAX_OUTPUT_SAMPLES = min(SAMPLE_RATE * 240, (8_000_000 - 44) // 2)
MAX_REFERENCE_SECONDS = 30
MAX_JSON = 3_000_000
MODEL_NAME = "chatterbox-multilingual-onnx-cpu"


class WorkerError(Exception):
    pass


def fail(message):
    raise WorkerError(message)


def checked_asset(path, digest, size=None, verify_hash=True, verified_at=None):
    if not path.is_file() or path.is_symlink() or path.resolve() != path.absolute():
        fail("Missing or unsafe pinned Chatterbox asset.")
    stat = path.stat()
    if stat.st_nlink != 1 or (size is not None and stat.st_size != size):
        fail("Pinned Chatterbox asset has an unexpected size or link.")
    if not verify_hash:
        if verified_at is None or stat.st_mtime_ns > verified_at:
            fail("Pinned Chatterbox asset needs installation verification.")
        return
    with path.open("rb") as file:
        current = os.fstat(file.fileno())
        if (current.st_dev, current.st_ino, current.st_size) != (stat.st_dev, stat.st_ino, stat.st_size):
            fail("Pinned Chatterbox asset changed during verification.")
        if hashlib.file_digest(file, "sha256").hexdigest() != digest:
            fail("Pinned Chatterbox asset integrity check failed.")


def dependencies(full=True):
    # Verify source BEFORE importing any external package code.
    for name, digest in SOURCE_HASHES.items():
        checked_asset(PACKAGE / name, digest)
    pins = json.loads((PACKAGE / "pins.json").read_text(encoding="utf-8"))
    verified_at = None
    if not full:
        state = MODELS / 'verified-assets.json'
        if not state.is_file() or state.is_symlink() or state.resolve() != state.absolute() or state.stat().st_nlink != 1 or state.stat().st_size > 1024:
            fail('Chatterbox installation has not verified all assets.')
        value = json.loads(state.read_text(encoding='utf-8'))
        if value != {'version': 1, 'sourceCommit': '254cc03f644cd72be00b27750bad56aa4637524c', 'pinsSha256': SOURCE_HASHES['pins.json']}:
            fail('Chatterbox installation verification does not match pinned assets.')
        verified_at = state.stat().st_mtime_ns
    for repo in ("multilingual", "turbo"):
        for file in pins[repo]["files"]:
            if repo == "turbo" and file["path"] not in (
                "onnx/conditional_decoder_q4.onnx", "onnx/conditional_decoder_q4.onnx_data"
            ):
                continue
            checked_asset(MODELS / repo / file["path"], file["sha256"], file["size"], verify_hash=full, verified_at=verified_at)
    try:
        import numpy as np
        import onnxruntime as ort
        if "CPUExecutionProvider" not in ort.get_available_providers():
            fail("ONNX Runtime CPU provider is unavailable.")
        # Do not permit a downloaded module to pick up user site packages.
        sys.path.insert(0, str(TOOLS))
        from chatterbox_addon import engine
    except (ImportError, OSError):
        fail("Required NumPy or ONNX Runtime CPU dependency is unavailable.")
    return np, ort, engine


def parse_request():
    raw = sys.stdin.buffer.read(MAX_JSON + 1)
    if len(raw) > MAX_JSON:
        fail("Request is too large.")
    try:
        payload = json.loads(raw.decode("utf-8"))
    except (UnicodeError, ValueError):
        fail("Invalid UTF-8 JSON request.")
    if not isinstance(payload, dict) or set(payload) != {"reference", "text", "language", "target"}:
        fail("Expected reference, text, language and target fields only.")
    if payload["language"] not in ("ru", "en"):
        fail("Supported languages are ru and en.")
    text = payload["text"]
    if not isinstance(text, str) or not text.strip() or len(text) > MAX_TEXT:
        fail("Text must contain 1 to 3600 characters.")
    if any(unicodedata.category(c) in ("Cc", "Cf", "Cs") and c not in "\r\n\t" for c in text):
        fail("Text contains unsupported control characters.")
    payload["text"] = " ".join(unicodedata.normalize("NFC", text).split())
    return payload


def reference_audio(raw, np):
    if not isinstance(raw, str) or not raw or len(raw) > 2_500_000:
        fail("Reference must be a base64 encoded PCM WAV.")
    try:
        data = base64.b64decode(raw, validate=True)
        with wave.open(io.BytesIO(data), "rb") as wav:
            n = wav.getnframes()
            if (wav.getnchannels(), wav.getsampwidth(), wav.getframerate(), wav.getcomptype()) != (1, 2, SAMPLE_RATE, "NONE"):
                fail("Reference must be mono 24000 Hz signed 16-bit PCM WAV.")
            if not (SAMPLE_RATE * 2 <= n <= SAMPLE_RATE * MAX_REFERENCE_SECONDS):
                fail("Reference must contain 2 to 30 seconds of audio.")
            pcm = wav.readframes(n)
            if len(pcm) != n * 2:
                fail("Reference WAV is truncated.")
    except (ValueError, wave.Error, EOFError):
        fail("Invalid reference WAV.")
    samples = np.frombuffer(pcm, dtype="<i2").astype(np.float32) / 32768
    if not np.all(np.isfinite(samples)) or float(np.sqrt(np.mean(samples ** 2))) < .002:
        fail("Reference contains insufficient speech signal.")
    return samples


def split_text(text):
    # Keep phrases short to bound autoregressive cost and avoid 40 s model cap.
    segments = []
    for sentence in re.split(r"(?<=[.!?…])\s+", text):
        current = ""
        for word in sentence.split():
            if len(word) > 130:
                fail("A single word exceeds the supported phrase length.")
            candidate = (current + " " + word).strip()
            if len(candidate) > 130:
                segments.append(current)
                current = word
            else:
                current = candidate
        if current:
            segments.append(current)
    return segments


def target_path(raw, test_dir, private_call=False):
    if not isinstance(raw, str) or len(raw) > 600:
        fail("Invalid WAV output path.")
    target = Path(raw)
    if not target.is_absolute() or not re.fullmatch(r"[A-Za-z0-9_-][A-Za-z0-9_.-]{0,117}\.wav", target.name, flags=re.I):
        fail("Output must be an absolute WAV file path.")
    allowed = CALL_MEDIA if private_call else OUTPUTS
    if private_call and not re.fullmatch(r"[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.wav", target.name):
        fail("Invalid private call output name.")
    if private_call and test_dir is not None:
        fail("Private call output cannot use a test directory.")
    if test_dir is not None:
        allowed = Path(test_dir)
        temp = Path(tempfile.gettempdir()).resolve()
        if (not allowed.is_absolute() or allowed.resolve().parent != temp or
                not allowed.name.startswith("studio-voice-clone-")):
            fail("Invalid isolated test directory.")
    if not allowed.is_dir() or allowed.is_symlink() or allowed.resolve() != allowed.absolute():
        fail("Output directory is missing or unsafe.")
    if target.parent != allowed or target.parent.resolve() != allowed.resolve():
        fail("Output must stay within the designated output directory.")
    if target.exists() or target.is_symlink():
        fail("Output already exists.")
    return target


def write_wav(target, samples, np):
    temporary = target.parent / (".voice-clone-" + uuid.uuid4().hex + ".tmp")
    try:
        pcm = np.rint(np.clip(samples, -1.0, 32767 / 32768) * 32768).astype("<i2")
        with temporary.open("xb") as file:
            with wave.open(file, "wb") as wav:
                wav.setnchannels(1)
                wav.setsampwidth(2)
                wav.setframerate(SAMPLE_RATE)
                wav.writeframes(pcm.tobytes())
            file.flush()
            os.fsync(file.fileno())
        if os.name == "nt":
            # MoveFile on Windows fails if target already exists.
            os.rename(temporary, target)
        else:
            os.link(temporary, target)
            temporary.unlink()
    finally:
        if temporary.exists():
            temporary.unlink()


def synthesize(payload, test_dir, private_call=False):
    started = time.monotonic()
    target = target_path(payload["target"], test_dir, private_call)
    chunks = split_text(payload["text"])
    np, ort, engine = dependencies()
    samples = reference_audio(payload["reference"], np)
    del payload["reference"]
    files = engine.graph_files("multilingual", lambda repo, name: MODELS / repo / name)
    model = engine.load("multilingual", files, threads=engine.default_threads())
    reference = model.prepare_reference(samples)
    samples.fill(0)
    del samples
    parts = []
    total = 0
    for i, segment in enumerate(chunks):
        audio = np.asarray(model.synthesize(segment, reference, language=payload["language"], seed=42 + i), dtype=np.float32).squeeze()
        if (audio.ndim != 1 or not SAMPLE_RATE // 10 <= len(audio) <= SAMPLE_RATE * 45
                or not np.all(np.isfinite(audio)) or float(np.sqrt(np.mean(audio ** 2))) < .0005):
            fail("The model did not produce valid speech audio.")
        gap = int(SAMPLE_RATE * .15) if parts else 0
        total += len(audio) + gap
        if total > MAX_OUTPUT_SAMPLES:
            fail('Generated speech exceeded the 8 MB output limit. Split the text into shorter requests.')
        if parts:
            parts.append(np.zeros(gap, dtype=np.float32))
        parts.append(audio)
    joined = np.concatenate(parts)
    write_wav(target, joined, np)
    return {"durationSeconds": round(len(joined) / SAMPLE_RATE, 3),
            "elapsedMs": round((time.monotonic() - started) * 1000)}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--status", action="store_true")
    parser.add_argument("--test-dir", type=Path)
    parser.add_argument("--private-call-output", action="store_true")
    args = parser.parse_args()
    try:
        if args.status:
            _, ort, _ = dependencies(full=False)
            result = {"available": True, "model": MODEL_NAME, "provider": "CPUExecutionProvider",
                      "runtimeVersion": ort.__version__, "languages": ["ru", "en"],
                      "sampleRate": SAMPLE_RATE, "maxTextChars": MAX_TEXT}
        else:
            result = synthesize(parse_request(), args.test_dir, args.private_call_output)
        print(json.dumps(result, ensure_ascii=True), flush=True)
        return 0
    except WorkerError as error:
        print(json.dumps({"available": False, "error": str(error)} if args.status else {"error": str(error)}), flush=True)
        return 0 if args.status else 1
    except Exception:
        # Never echo user text, audio, paths or model internals.
        message = "Local Chatterbox worker failed. Check installed assets and available CPU memory."
        print(json.dumps({"available": False, "error": message} if args.status else {"error": message}), flush=True)
        return 0 if args.status else 1


if __name__ == "__main__":
    raise SystemExit(main())
