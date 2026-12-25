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
    speech = speech_profile(value, sys.argv[4] if len(sys.argv) > 4 else "auto")
    if speech["engine"] == "windows-sapi":
        # The installed Windows English voice runs offline. Pass literal text over stdin;
        # never interpolate user text into a shell command or translate it.
        powershell = Path(os.environ.get("SystemRoot", r"C:\Windows")) / "System32" / "WindowsPowerShell" / "v1.0" / "powershell.exe"
        script = r"""
$ErrorActionPreference='Stop'
[Console]::InputEncoding=[Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Speech
$reader=[System.Speech.Synthesis.SpeechSynthesizer]::new()
try {
    $voice=$reader.GetInstalledVoices() | Where-Object {$_.Enabled -and $_.VoiceInfo.Culture.TwoLetterISOLanguageName -eq 'en'} | Select-Object -First 1
    if(!$voice){throw 'TTS_EN_UNAVAILABLE: No installed offline English voice'}
    $reader.SelectVoice($voice.VoiceInfo.Name)
    $reader.SetOutputToWaveFile($env:STUDIO_TTS_TARGET)
    $reader.Speak([Console]::In.ReadToEnd())
    [Console]::WriteLine($voice.VoiceInfo.Name)
} finally {$reader.Dispose()}
"""
        proc = subprocess.run(
            [str(powershell), "-NoLogo", "-NoProfile", "-NonInteractive", "-Command", script],
            input=value.encode("utf-8"), stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            env={**os.environ, "STUDIO_TTS_TARGET": str(Path(target).resolve())},
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0), timeout=600,
        )
        if proc.returncode:
            if b"TTS_EN_UNAVAILABLE" in proc.stderr:
                raise RuntimeError("TTS_EN_UNAVAILABLE: No installed offline English voice")
            raise RuntimeError("TTS_EN_FAILED: Offline English voice could not synthesize the text")
        if not Path(target).is_file() or Path(target).stat().st_size <= 44:
            raise RuntimeError("TTS_EN_FAILED: Offline English voice produced no audio")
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
        model_path = root / "models" / "silero-v5-ru.pt"
        model = torch.package.PackageImporter(str(model_path)).load_pickle("tts_models", "model")
        model.to(torch.device("cpu"))
        mark("modelLoadMs")
        audio = model.apply_tts(text=value, speaker="xenia", sample_rate=24000)
        mark("inferenceMs")
        sf.write(target, audio.detach().cpu().numpy(), 24000)
        mark("writeMs")
        speech["voice"] = "xenia"
elif mode == "transcription":
    import numpy as np
    from faster_whisper import WhisperModel
    mark("importMs")
    model = WhisperModel(str(root / "models" / "whisper-small"), device="cpu", compute_type="int8", cpu_threads=4, local_files_only=True)
    mark("modelLoadMs")
    # Decode with our local FFmpeg to avoid PyAV API changes across versions.
    decoded = subprocess.run(
        [str(root / "tools" / "ffmpeg" / "ffmpeg.exe"), "-nostdin",
         "-hide_banner", "-loglevel", "error", "-i", value, "-vn",
         "-f", "f32le", "-ac", "1", "-ar", "16000", "-"],
        stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=True,
    )
    waveform = np.frombuffer(decoded.stdout, dtype=np.float32)
    mark("decodeMs")
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from asr_profile import transcription_options, transcription_metadata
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
