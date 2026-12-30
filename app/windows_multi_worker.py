"""Synthesize two genuinely different installed Russian Windows voices offline.

Invoked only by the compound workflow's guarded fallback. No Torch import,
downloads, security changes or shell interpolation of the user's text.
"""
import base64
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import time
import wave

RATE = 16000
MAX_CHARS = 3600
MAX_SECONDS = 240

SCRIPT = r"""
$ErrorActionPreference='Stop'
[Console]::InputEncoding=[Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null=[Windows.Media.SpeechSynthesis.SpeechSynthesizer,Windows.Media.SpeechSynthesis,ContentType=WindowsRuntime]
$null=[Windows.Media.SpeechSynthesis.SpeechSynthesisStream,Windows.Media.SpeechSynthesis,ContentType=WindowsRuntime]
$null=[Windows.Storage.Streams.DataReader,Windows.Storage.Streams,ContentType=WindowsRuntime]
$asTask=[System.WindowsRuntimeSystemExtensions].GetMethods()|Where-Object {$_.Name -eq 'AsTask' -and $_.IsGenericMethodDefinition -and $_.GetGenericArguments().Count -eq 1 -and $_.GetParameters().Count -eq 1}|Select-Object -First 1
function Wait-Operation($op,$type){$task=$asTask.MakeGenericMethod($type).Invoke($null,@($op));$task.GetAwaiter().GetResult()}
$inputJson=ConvertFrom-Json -InputObject ([Console]::In.ReadToEnd())
$segments=@($inputJson.parts)
if($segments.Count -ne 2){throw 'TTS_MULTI_INVALID_SEGMENTS'}
$available=@([Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices|Where-Object {$_.Language -like 'ru-*'})
$male=$available|Where-Object {[string]$_.Gender -eq 'Male'}|Select-Object -First 1
$female=$available|Where-Object {[string]$_.Gender -eq 'Female'}|Select-Object -First 1
if(!$male -or !$female -or $male.Id -eq $female.Id){throw 'TTS_MULTI_VOICE_UNAVAILABLE'}
$chosen=@($male,$female)
$results=@()
for($i=0;$i -lt 2;$i++){
    $voice=$chosen[$i]
    $s=[Windows.Media.SpeechSynthesis.SpeechSynthesizer]::new()
    try {
        $s.Voice=$voice
        if($s.Voice.Id -ne $voice.Id){throw 'TTS_MULTI_VOICE_MISMATCH'}
        $stream=Wait-Operation ($s.SynthesizeTextToStreamAsync([string]$segments[$i])) ([Windows.Media.SpeechSynthesis.SpeechSynthesisStream])
        try {
            if($stream.Size -lt 44 -or $stream.Size -gt 8000000){throw 'TTS_MULTI_BAD_DURATION'}
            $reader=[Windows.Storage.Streams.DataReader]::new($stream.GetInputStreamAt(0))
            try {
                $n=Wait-Operation ($reader.LoadAsync([uint32]$stream.Size)) ([uint32])
                if($n -ne $stream.Size){throw 'TTS_MULTI_BAD_WAV'}
                $bytes=New-Object byte[] $n
                $reader.ReadBytes($bytes)
                $results+=@{name=$s.Voice.DisplayName;gender=[string]$s.Voice.Gender;wav=[Convert]::ToBase64String($bytes)}
            } finally {$reader.Dispose()}
        } finally {$stream.Dispose()}
    } finally {$s.Dispose()}
}
[Console]::WriteLine((ConvertTo-Json -InputObject @($results) -Depth 4 -Compress))
"""


def render_windows_multi(parts, target, language="ru"):
    if (language != "ru" or not isinstance(parts, list) or len(parts) != 2 or
            not all(isinstance(p, str) and p.strip() and "\x00" not in p for p in parts) or
            sum(len(p) for p in parts) > MAX_CHARS):
        raise ValueError("TTS_MULTI_INVALID_SEGMENTS")
    target = Path(target)
    if not target.is_absolute() or target.exists() or target.is_symlink() or target.suffix.lower() != ".wav":
        raise ValueError("TTS_MULTI_INVALID_TARGET")
    began = time.perf_counter()
    powershell = Path(os.environ.get("SystemRoot", r"C:\Windows")) / "System32" / "WindowsPowerShell" / "v1.0" / "powershell.exe"
    proc = subprocess.run(
        [str(powershell), "-NoLogo", "-NoProfile", "-NonInteractive", "-Command", SCRIPT],
        input=json.dumps({"parts": parts}, ensure_ascii=False).encode("utf-8"),
        stdout=subprocess.PIPE, stderr=subprocess.PIPE,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0), timeout=120,
    )
    if proc.returncode:
        if b"TTS_MULTI_VOICE_UNAVAILABLE" in proc.stderr:
            raise RuntimeError("TTS_MULTI_VOICE_UNAVAILABLE")
        raise RuntimeError("TTS_MULTI_SYNTHESIS_FAILED")
    if len(proc.stdout) > 20 * 1024 * 1024:
        raise RuntimeError("TTS_MULTI_OUTPUT_TOO_LARGE")
    rows = json.loads(proc.stdout.decode("utf-8"))
    if not isinstance(rows, list) or len(rows) != 2:
        raise RuntimeError("TTS_MULTI_BAD_RECEIPT")
    names = []
    timeline = []
    pcm = bytearray()
    gap_frames = RATE // 5
    for i, row in enumerate(rows):
        if not isinstance(row, dict):
            raise RuntimeError("TTS_MULTI_BAD_RECEIPT")
        name, gender = row.get("name"), row.get("gender")
        expected = "Male" if i == 0 else "Female"
        if gender != expected or not isinstance(name, str) or not name.strip() or len(name) > 100 or any(c in name for c in "\r\n\x00"):
            raise RuntimeError("TTS_MULTI_BAD_VOICE")
        label = name.strip()
        names.append(label)
        raw = base64.b64decode(row.get("wav", ""), validate=True)
        if len(raw) < 44 or raw[:4] != b"RIFF" or raw[8:12] != b"WAVE":
            raise RuntimeError("TTS_MULTI_BAD_WAV")
        with wave.open(io.BytesIO(raw), "rb") as wav:
            if (wav.getnchannels(), wav.getsampwidth(), wav.getframerate(), wav.getcomptype()) != (1, 2, RATE, "NONE"):
                raise RuntimeError("TTS_MULTI_INCOMPATIBLE_WAV")
            frames = wav.getnframes()
            if frames < 1 or frames > RATE * MAX_SECONDS:
                raise RuntimeError("TTS_MULTI_BAD_DURATION")
            audio = wav.readframes(frames)
            if len(audio) != frames * 2 or not any(audio):
                raise RuntimeError("TTS_MULTI_EMPTY_AUDIO")
        if i:
            pcm.extend(b"\0" * (gap_frames * 2))
        start = len(pcm) // 2
        if start + frames > RATE * MAX_SECONDS:
            raise RuntimeError("TTS_MULTI_TOO_LONG")
        pcm.extend(audio)
        timeline.append({"voice": "windows_male" if i == 0 else "windows_female",
                         "label": label, "startSeconds": round(start / RATE, 3),
                         "durationSeconds": round(frames / RATE, 3)})
    def persona(name):
        return name.lower().removesuffix(" desktop").strip()
    if persona(names[0]) == persona(names[1]):
        raise RuntimeError("TTS_MULTI_DUPLICATE_VOICES")
    inference_ms = (time.perf_counter() - began) * 1000
    output = io.BytesIO()
    with wave.open(output, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(pcm)
    # Exclusive creation: never overwrite an existing or linked target.
    with target.open("xb") as f:
        f.write(output.getvalue())
    return {
        "timings": {"inferenceMs": round(inference_ms, 3), "totalMs": round((time.perf_counter() - began) * 1000, 3)},
        "speech": {"engine": "windows-winrt", "language": "ru", "requestedLanguage": language,
                   "mixedScript": False, "voice": ", ".join(names), "multiPart": True, "segments": timeline}
    }


if __name__ == "__main__":
    if len(sys.argv) != 4:
        raise ValueError("TTS_MULTI_INVALID_ARGUMENTS")
    try:
        result = render_windows_multi(json.loads(sys.argv[1]), sys.argv[2], sys.argv[3])
    except Exception as exc:
        # Never put text, file paths or PowerShell stderr into public job errors.
        marker = str(exc)
        print(marker if marker.startswith("TTS_MULTI_") and len(marker) < 80 else "TTS_MULTI_FAILED", file=sys.stderr)
        sys.exit(2)
    print(json.dumps(result, ensure_ascii=False))

