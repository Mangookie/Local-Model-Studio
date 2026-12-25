"""Offline Whisper profiles for literal speech transcription."""
import math

SUPPORTED_LANGUAGE_MODES = ("auto", "ru", "en")
SAMPLE_RATE = 16000
VAD_MIN_SECONDS = 12

def transcription_options(language="auto", samples=0):
    """Language hints are explicit, not instructions to translate or rewrite."""
    if language not in SUPPORTED_LANGUAGE_MODES:
        raise ValueError("Unsupported transcription language")
    options = {
        "language": None if language == "auto" else language,
        "task": "transcribe",
        "beam_size": 5,
        "condition_on_previous_text": False,
        "temperature": [0.0, 0.2, 0.4],
        "vad_filter": samples >= SAMPLE_RATE * VAD_MIN_SECONDS,
    }
    if options["vad_filter"]:
        options["vad_parameters"] = {
            "min_speech_duration_ms": 100,
            "min_silence_duration_ms": 500,
            "speech_pad_ms": 300,
        }
    if language == "auto":
        options["language_detection_segments"] = 3
        options["language_detection_threshold"] = 0.6
    return options

def transcription_metadata(info, requested_language):
    # A forced language is a user selection, not a probability estimated by the model.
    probability = getattr(info, "language_probability", None)
    if requested_language != "auto" or not isinstance(probability, (int, float)) or not math.isfinite(probability) or not 0 <= probability <= 1:
        probability = None
    language = getattr(info, "language", None)
    return {
        "language": language if isinstance(language, str) else None,
        "languageProbability": probability,
        "requestedLanguage": requested_language,
    }
