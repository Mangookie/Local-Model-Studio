"""Resolve explicit voice markers using the shared, local Silero registry."""
import json
import re
from pathlib import Path
from model_paths import resolve_model_file

CATALOG = json.loads(Path(__file__).with_name("speech-voices.json").read_text(encoding="utf-8"))
VOICE_ALIASES = {}
VOICE_INFO = {}
for package in CATALOG["packages"]:
    voices = package.get("voices", [])
    if "range" in package:
        r = package["range"]
        voices = [{"id": f'{r["prefix"]}{i}', "label": f'{r["labelPrefix"]} {i + 1:03}', "aliases": []}
                  for i in range(r["start"], r["end"] + 1)]
    for voice in voices:
        identifier = voice["id"]
        VOICE_INFO[identifier] = {**voice, **{k: package[k] for k in ("engine", "language", "file")},
                                  **{k: package[k] for k in ("size", "sha256") if k in package}}
        for alias in [identifier, *voice.get("aliases", [])]:
            VOICE_ALIASES[alias.casefold()] = identifier

DEFAULT_VOICE = "xenia"
MARKERS = re.compile(r"\(([^()\r\n]{1,80})\)")

def voice_info(identifier):
    return VOICE_INFO[identifier]

def split_voice_segments(text):
    directives=[]
    for match in MARKERS.finditer(text):
        value=" ".join(match[1].strip().casefold().split())
        explicit=re.match(r"^(?:голос|voice)\s*:\s*(.*)$",value)
        alias=explicit[1] if explicit else value
        voice=VOICE_ALIASES.get(alias)
        if voice:
            directives.append((match,voice))
        elif explicit or value.endswith(" голосом"):
            raise ValueError("TTS_UNKNOWN_VOICE: Unsupported voice marker")
    if not directives:
        return [(DEFAULT_VOICE,text)],False
    if len(directives)==1 and not text[directives[0][0].end():].strip():
        marker,voice=directives[0]
        body=text[:marker.start()].strip()
        if not body:
            raise ValueError("TTS_EMPTY_VOICE_TEXT: No text to speak")
        return [(voice,body)],True
    segments=[]
    current=DEFAULT_VOICE
    cursor=0
    for match,voice in directives:
        fragment=text[cursor:match.start()].strip()
        if fragment:
            segments.append((current,fragment))
        current=voice
        cursor=match.end()
    tail=text[cursor:].strip()
    if tail:
        segments.append((current,tail))
    if not segments:
        raise ValueError("TTS_EMPTY_VOICE_TEXT: No text to speak")
    if len(segments)>24:
        raise ValueError("TTS_TOO_MANY_VOICE_SEGMENTS: Use at most 24 voice segments")
    return segments,True

def explicit_voice_profile(segments, requested_language):
    """Validate the actual text of each selected voice; mixed languages are
    supported only when every segment uses a matching voice and language auto."""
    from speech_profile import speech_profile
    languages = set()
    engines = set()
    for speaker, text in segments:
        voice = voice_info(speaker)
        language = voice["language"]
        if requested_language not in ("auto", language):
            raise ValueError("TTS_VOICE_LANGUAGE: Explicit voice and selected language disagree")
        speech_profile(text, language, "natural")
        languages.add(language)
        engines.add(voice["engine"])
    return next(iter(engines)) if len(engines) == 1 else "silero-multi", next(iter(languages)) if len(languages) == 1 else None

def comparison_voices(language, model_dir):
    """Choose three distinct installed voices across genders and, for Russian,
    the standard and accent packs. Do not offer unavailable packages."""
    model_dir = Path(model_dir)
    candidates = {}
    for identifier, info in VOICE_INFO.items():
        if info["language"] != language:
            continue
        file = resolve_model_file(model_dir, info["file"])
        if not file.is_file() or file.is_symlink() or ("size" in info and file.stat().st_size != info["size"]):
            continue
        candidates[identifier] = info
    preferred = ("aidar", "baya", "ru_alexandr", "eugene", "xenia") if language == "ru" else ("en_1", "en_0", "en_117", "en_35")
    ordered = [identifier for identifier in preferred if identifier in candidates]
    ordered += [identifier for identifier in candidates if identifier not in ordered]
    selected = []
    for gender in ("male", "female"):
        match = next((identifier for identifier in ordered if candidates[identifier].get("gender") == gender and identifier not in selected), None)
        if match:
            selected.append(match)
    for identifier in ordered:
        if identifier not in selected:
            selected.append(identifier)
        if len(selected) >= 3:
            break
    if len(selected) < 3:
        raise ValueError("TTS_MODEL_UNAVAILABLE: At least three installed voices are required for comparison")
    return selected[:3]
