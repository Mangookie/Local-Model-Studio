"""Pure routing policy for the bounded live-call profile (not long-file ASR)."""
import math
import re

BASE_MAX_SECONDS = 7.5
MIN_LANGUAGE_CONFIDENCE = 0.72
MIN_AVG_LOGPROB = -0.72
MAX_NO_SPEECH = 0.55
MAX_COMPRESSION = 2.3
_COMPLEX = re.compile(
    r"\d|[=<>±√∑]|(?:\b(?:formula|equation|decimal|fraction|source code|"
    r"password|serial number|version number|coordinate|hexadecimal)\b|"
    r"формул|уравнен|дробь|десятич|исходн.{0,8}код|парол|серийн.{0,12}номер|"
    r"координат|шестнадцат|точн.{0,10}(?:цифр|числ))", re.I)

def initial_tier(duration_seconds, base_available):
    if not base_available:
        return "small", "base-unavailable"
    if duration_seconds > BASE_MAX_SECONDS:
        return "small", "long-turn"
    return "base", None

def fallback_reason(text, language_probability, quality, requested_language):
    if not text.strip():
        return "empty"
    if _COMPLEX.search(text) or len(text.split()) >= 13:
        return "complex"
    if requested_language == "auto" and (
        language_probability is None or not math.isfinite(language_probability)
        or language_probability < MIN_LANGUAGE_CONFIDENCE):
        return "language-confidence"
    p = quality.get("avgLogprob")
    ns = quality.get("maxNoSpeech")
    cr = quality.get("maxCompression")
    if (p is None or not math.isfinite(p) or p < MIN_AVG_LOGPROB
            or ns is not None and (not math.isfinite(ns) or ns > MAX_NO_SPEECH)
            or cr is not None and (not math.isfinite(cr) or cr > MAX_COMPRESSION)):
        return "recognition-confidence"
    return None
