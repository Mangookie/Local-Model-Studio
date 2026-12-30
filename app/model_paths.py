"""Known category paths; legacy installs remain readable during migration."""
from pathlib import Path
CATEGORIES = {
    "whisper-small": "speech-recognition", "whisper-base": "speech-recognition",
    "silero-v5-ru.pt": "speech-synthesis", "silero-v5-cis-base-nostress.pt": "speech-synthesis",
    "silero-v3-en.pt": "speech-synthesis",
}
def resolve_model_file(model_dir, name):
    if name not in CATEGORIES:
        raise ValueError("Unsupported model artifact")
    model_dir = Path(model_dir)
    target = model_dir / CATEGORIES[name] / name
    legacy = model_dir / name
    for value in (target, legacy):
        if value.exists() or value.is_symlink():
            if value.is_symlink() or value.resolve() != value.absolute():
                raise RuntimeError("Unsafe model path")
            return value
    return target
