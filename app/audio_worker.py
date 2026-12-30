import os
import json
import time
import subprocess
import sys
from pathlib import Path

root = Path(__file__).resolve().parent.parent
mode, value, target = sys.argv[1:4]
started = time.perf_counter()
last = started
timings = {}
def mark(name):
    global last
    now = time.perf_counter()
    timings[name] = round((now-last)*1000, 3)
    last = now
if mode == "speech":
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from speech_profile import speech_profile
    from speech_voices import split_voice_segments, voice_info, explicit_voice_profile, comparison_voices
    from model_paths import resolve_model_file
    segments, explicit_voice = split_voice_segments(value)
    literal_text = "\n".join(text for _, text in segments)
    requested_engine = sys.argv[5] if len(sys.argv) > 5 else "natural"
    requested_language = sys.argv[4] if len(sys.argv) > 4 else "auto"
    speech = speech_profile(literal_text, requested_language, "natural" if explicit_voice else requested_engine)
    requested_comparison = len(sys.argv) > 6 and sys.argv[6] == "compare"
    comparison = requested_comparison and not explicit_voice
    if comparison:
        selected = comparison_voices(speech["language"], root / "local-ai" / "models")
        segments = [(speaker, literal_text) for speaker in selected]
        explicit_voice = True
    if explicit_voice:
        speech["engine"], explicit_language = explicit_voice_profile(segments, requested_language)
        if explicit_language:
            speech["language"] = explicit_language
    value = literal_text
    if speech["engine"] == "windows-sapi":
        # Installed Windows voices run offline. Pass literal text over stdin;
        # never interpolate user text into a shell command or translate it.
        powershell = Path(os.environ.get("SystemRoot", r"C:\Windows")) / "System32" / "WindowsPowerShell" / "v1.0" / "powershell.exe"
        script = r"""
$ErrorActionPreference='Stop'
[Console]::InputEncoding=[Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Speech
$reader=[System.Speech.Synthesis.SpeechSynthesizer]::new()
try {
    $voice=$reader.GetInstalledVoices() | Where-Object {$_.Enabled -and $_.VoiceInfo.Culture.TwoLetterISOLanguageName -eq $env:STUDIO_TTS_LANGUAGE} | Select-Object -First 1
    if(!$voice){throw 'TTS_VOICE_UNAVAILABLE: No installed offline voice'}
    $reader.SelectVoice($voice.VoiceInfo.Name)
    $reader.SetOutputToWaveFile($env:STUDIO_TTS_TARGET)
    $reader.Speak([Console]::In.ReadToEnd())
    [Console]::WriteLine($voice.VoiceInfo.Name)
} finally {$reader.Dispose()}
"""
        proc = subprocess.run(
            [str(powershell), "-NoLogo", "-NoProfile", "-NonInteractive", "-Command", script],
            input=value.encode("utf-8"), stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            env={**os.environ, "STUDIO_TTS_TARGET": str(Path(target).resolve()), "STUDIO_TTS_LANGUAGE": speech["language"]},
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0), timeout=600,
        )
        if proc.returncode:
            if b"TTS_VOICE_UNAVAILABLE" in proc.stderr:
                raise RuntimeError("TTS_VOICE_UNAVAILABLE: No installed offline voice")
            raise RuntimeError("TTS_VOICE_FAILED: Offline voice could not synthesize the text")
        if not Path(target).is_file() or Path(target).stat().st_size <= 44:
            raise RuntimeError("TTS_VOICE_FAILED: Offline voice produced no audio")
        speech["voice"] = proc.stdout.decode("utf-8", errors="replace").strip()[:100]
        mark("inferenceMs")
    else:
        import torch
        mark("torchImportMs")
        import soundfile as sf
        mark("audioImportMs")
        torch.set_num_threads(4)
        mark("threadInitMs")
        timings["importMs"] = round(sum(timings[k] for k in ("torchImportMs", "audioImportMs", "threadInitMs")), 3)
        import gc
        import hashlib
        model = None
        active_engine = None
        validated = set()
        rendered = []
        sample_count = 0
        voice_timeline = []
        model_seconds = 0.0
        inference_seconds = 0.0
        for speaker, text in segments:
            info = voice_info(speaker)
            if info["engine"] != active_engine:
                load_started = time.perf_counter()
                if model is not None:
                    del model
                    model = None
                    gc.collect()
                model_path = resolve_model_file(root / "local-ai" / "models", info["file"])
                if not model_path.is_file() or model_path.is_symlink():
                    raise RuntimeError("TTS_MODEL_UNAVAILABLE: Voice package is not installed")
                if "size" in info and model_path.stat().st_size != info["size"]:
                    raise RuntimeError("TTS_MODEL_UNAVAILABLE: Voice package is incomplete")
                # The two new packages are pinned to the exact inspected files.
                if "sha256" in info and info["engine"] not in validated:
                    with model_path.open("rb") as source:
                        digest = hashlib.file_digest(source, "sha256").hexdigest()
                    if digest != info["sha256"]:
                        raise RuntimeError("TTS_MODEL_UNAVAILABLE: Voice package failed integrity check")
                    validated.add(info["engine"])
                model = torch.package.PackageImporter(str(model_path)).load_pickle("tts_models", "model")
                model.to(torch.device("cpu"))
                active_engine = info["engine"]
                model_seconds += time.perf_counter() - load_started
            if speaker not in model.speakers:
                raise RuntimeError("TTS_UNKNOWN_VOICE: Voice is not installed")
            if rendered:
                gap = 12000 if comparison else 2400
                rendered.append(torch.zeros(gap))
                sample_count += gap
            infer_started = time.perf_counter()
            with torch.inference_mode():
                segment_audio = model.apply_tts(text=text, speaker=speaker, sample_rate=24000).detach().cpu().reshape(-1)
            rendered.append(segment_audio)
            if comparison:
                voice_timeline.append({"voice": speaker, "label": info["label"], "startSeconds": round(sample_count / 24000, 3), "durationSeconds": round(segment_audio.numel() / 24000, 3)})
            sample_count += segment_audio.numel()
            inference_seconds += time.perf_counter() - infer_started
        audio = torch.cat(rendered)
        timings["modelLoadMs"] = round(model_seconds * 1000, 3)
        timings["inferenceMs"] = round(inference_seconds * 1000, 3)
        last = time.perf_counter()
        sf.write(target, audio.detach().cpu().numpy(), 24000)
        mark("writeMs")
        speech["voice"] = ", ".join(dict.fromkeys(speaker for speaker, _ in segments))
        if comparison:
            speech["comparison"] = True
            speech["segments"] = voice_timeline
elif mode == "transcription":
    # The embedded Windows interpreter does not add the script directory.
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from model_paths import resolve_model_file
    from asr_profile import transcription_options, transcription_metadata
    import numpy as np
    from faster_whisper import WhisperModel
    mark("importMs")
    model = WhisperModel(str(resolve_model_file(root / "local-ai" / "models", "whisper-small")), device="cpu", compute_type="int8", cpu_threads=4, local_files_only=True)
    mark("modelLoadMs")
    # Decode with our local FFmpeg to avoid PyAV API changes across versions.
    decoded = subprocess.run(
        [str(root / "local-ai" / "tools" / "ffmpeg" / "ffmpeg.exe"), "-nostdin",
         "-hide_banner", "-loglevel", "error", "-i", value, "-vn",
         "-f", "f32le", "-ac", "1", "-ar", "16000", "-"],
        stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=True,
    )
    waveform = np.frombuffer(decoded.stdout, dtype=np.float32)
    mark("decodeMs")
    language = sys.argv[4] if len(sys.argv) > 4 else "auto"
    options = transcription_options(language, waveform.size)
    if not waveform.size or float(np.max(np.abs(waveform))) < 0.0001:
        # Exact/near silence is not a request to invent speech.
        transcript = ""
        transcription = {"language": None, "languageProbability": None, "requestedLanguage": language}
    else:
        segments, info = model.transcribe(waveform, **options)
        transcript = "\n".join(segment.text.strip() for segment in segments if segment.text.strip())
        transcription = transcription_metadata(info, language)
    mark("inferenceMs")
    Path(target).write_text(transcript, encoding="utf-8")
    mark("writeMs")
else:
    raise ValueError("Unsupported audio mode")

timings["totalMs"] = round((time.perf_counter()-started)*1000, 3)
print(json.dumps({"timings": timings, **({"transcription": transcription} if mode == "transcription" else {"speech": speech})}))
