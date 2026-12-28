"""Select a local speech engine without rewriting the literal text."""
import unicodedata

def speech_profile(text, language="auto", engine="natural"):
    if language not in ("auto","ru","en"):
        raise ValueError("Unsupported speech language")
    if engine not in ("natural","fast"):
        raise ValueError("Unsupported speech engine")
    counts={"ru":0,"en":0,"other":0}
    for char in str(text):
        if not char.isalpha():
            continue
        name=unicodedata.name(char,"")
        script="ru" if "CYRILLIC" in name else "en" if "LATIN" in name else "other"
        counts[script]+=1
    if counts["other"]:
        raise ValueError("TTS_UNSUPPORTED_SCRIPT: Only Russian and English offline voices are installed")
    mixed=bool(counts["ru"] and counts["en"])
    requested=language
    if language=="auto":
        language="en" if counts["en"]>counts["ru"] else "ru"
    if (language=="ru" and not counts["ru"] and counts["en"]) or (language=="en" and not counts["en"] and counts["ru"]):
        raise ValueError("TTS_WRONG_LANGUAGE: Select the language of the input text")
    return {"language":language,"requestedLanguage":requested,"engine":"windows-sapi" if language=="en" or engine=="fast" else "silero-v5-ru","mixedScript":mixed}
