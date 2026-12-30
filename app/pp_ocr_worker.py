"""Offline CPU OCR for explicitly selected Local AI Studio image inputs."""
from __future__ import annotations

import argparse
import contextlib
import json
import os
from pathlib import Path
import socket
import stat
import sys
import warnings

HERE = Path(__file__).resolve().parent
# Support only the current and legacy Studio runtime layouts. Never broaden
# the image allowlist to arbitrary ancestor folders after a directory move.
if HERE.name != "ocr" or HERE.parent.name != "tools":
    raise RuntimeError("Unsupported OCR runtime location")
if HERE.parent.parent.name == "local-ai":
    PROJECT = HERE.parents[2]
else:
    PROJECT = HERE.parents[1]
if not (PROJECT / "app" / "server.mjs").is_file():
    raise RuntimeError("Studio project root was not found")
ROOTS = (
    PROJECT / "data" / "outputs",
    PROJECT / "Files To(or)Frow Local Model" / "To Local Model",
    PROJECT / "Files To(or)Frow Local Model" / "Files",
    HERE / "selftest",
)
DETECTION = HERE / "models" / "PP-OCRv5_mobile_det_infer"
RECOGNITION = HERE / "models" / "cyrillic_PP-OCRv5_mobile_rec_infer"
MAX_BYTES = 30 * 1024 * 1024
MAX_PIXELS = 20_000_000
MAX_SIDE = 2400
MAX_TEXT = 1024 * 1024
FORMATS = {".png", ".jpg", ".jpeg", ".webp", ".bmp", ".tif", ".tiff"}

# All model files are explicitly local. No automatic downloads/source checks.
os.environ["PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK"] = "True"
os.environ["PADDLE_HOME"] = str(HERE / "cache")
os.environ["PADDLEX_HOME"] = str(HERE / "cache")
os.environ["HF_HOME"] = str(HERE / "cache" / "hf")
os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["TRANSFORMERS_OFFLINE"] = "1"
os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"
os.environ["PADDLE_PDX_LOG_LEVEL"] = "ERROR"
os.environ["GLOG_minloglevel"] = "2"
os.environ["FLAGS_minloglevel"] = "2"
os.environ["OMP_NUM_THREADS"] = "2"
os.environ["MKL_NUM_THREADS"] = "2"
os.environ["OPENBLAS_NUM_THREADS"] = "2"
os.environ["CUDA_VISIBLE_DEVICES"] = ""


def deny_network(*args, **kwargs):
    raise PermissionError("OCR worker is offline")


# Python HTTP clients cannot open outbound connections during OCR. The selected
# Paddle inference backend only uses local model files and CPU.
socket.socket.connect = deny_network
socket.socket.connect_ex = deny_network
socket.create_connection = deny_network


def normal(path: Path) -> str:
    return os.path.normcase(os.path.abspath(os.fspath(path)))


def is_reparse(info: os.stat_result) -> bool:
    return bool(getattr(info, "st_file_attributes", 0) &
                getattr(stat, "FILE_ATTRIBUTE_REPARSE_POINT", 0x400))


def check_components(file: Path) -> os.stat_result:
    """Reject symlinks/junctions/reparse parents and special/hardlinked files."""
    if not file.is_absolute() or any(
        p in {".", ".."} or ":" in p for p in file.parts[1:]
    ):
        raise ValueError("Invalid local image path")
    allowed = False
    for root in ROOTS:
        try:
            if os.path.commonpath([normal(root), normal(file)]) == normal(root):
                allowed = True
                break
        except ValueError:
            continue
    if not allowed:
        raise ValueError("Image is outside authorized Local AI folders")
    for parent in reversed(file.parents):
        info = parent.lstat()
        if not stat.S_ISDIR(info.st_mode) or stat.S_ISLNK(info.st_mode) or is_reparse(info):
            raise ValueError("Linked/special image directories are not permitted")
    info = file.lstat()
    if not stat.S_ISREG(info.st_mode) or stat.S_ISLNK(info.st_mode) or is_reparse(info) or info.st_nlink != 1:
        raise ValueError("Linked/special image files are not permitted")
    if normal(file.resolve(strict=True)) != normal(file):
        raise ValueError("Image path does not match the authorized name")
    if file.suffix.lower() not in FORMATS or info.st_size < 1 or info.st_size > MAX_BYTES:
        raise ValueError("Unsupported image format or size (maximum 30 MiB)")
    return info


def matching_identity(a: os.stat_result, b: os.stat_result) -> bool:
    return (a.st_dev, a.st_ino, a.st_size, a.st_mtime_ns) == (
        b.st_dev, b.st_ino, b.st_size, b.st_mtime_ns
    )


def image_array(file: Path):
    from PIL import Image, ImageOps
    import numpy as np
    expected = check_components(file)
    flags = os.O_RDONLY | getattr(os, "O_BINARY", 0) | getattr(os, "O_NOFOLLOW", 0)
    fd = os.open(file, flags)
    try:
        actual = os.fstat(fd)
        current = check_components(file)
        if not matching_identity(expected, actual) or not matching_identity(actual, current):
            raise ValueError("Image changed before reading")
        if not stat.S_ISREG(actual.st_mode) or actual.st_nlink != 1 or is_reparse(actual):
            raise ValueError("Linked or special image")
        Image.MAX_IMAGE_PIXELS = MAX_PIXELS
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with os.fdopen(fd, "rb", closefd=False) as stream:
                with Image.open(stream) as image:
                    if image.width < 1 or image.height < 1 or image.width * image.height > MAX_PIXELS:
                        raise ValueError("Image exceeds pixel limit (20 MP)")
                    image.load()
                    image = ImageOps.exif_transpose(image)
                    image.thumbnail((MAX_SIDE, MAX_SIDE), Image.Resampling.LANCZOS)
                    rgb = np.asarray(image.convert("RGB"))
                    # PaddleOCR consumes BGR arrays.
                    arr = rgb[:, :, ::-1].copy()
        if not matching_identity(actual, os.fstat(fd)):
            raise ValueError("Image changed during reading")
        return arr
    finally:
        os.close(fd)


def check_model_dir(directory: Path):
    if not directory.is_dir() or directory.is_symlink() or is_reparse(directory.lstat()):
        raise RuntimeError("Preinstalled OCR model is unavailable")
    for name in ("inference.json", "inference.pdiparams", "inference.yml"):
        file = directory / name
        info = file.lstat()
        if not stat.S_ISREG(info.st_mode) or is_reparse(info) or info.st_nlink != 1 or info.st_size < 1:
            raise RuntimeError("OCR model files are not valid")


def extract_text(file: Path) -> str:
    check_model_dir(DETECTION)
    check_model_dir(RECOGNITION)
    arr = image_array(file)
    from paddleocr import PaddleOCR

    pipeline = PaddleOCR(
        text_detection_model_name="PP-OCRv5_mobile_det",
        text_detection_model_dir=str(DETECTION),
        text_recognition_model_name="cyrillic_PP-OCRv5_mobile_rec",
        text_recognition_model_dir=str(RECOGNITION),
        use_doc_orientation_classify=False,
        use_doc_unwarping=False,
        use_textline_orientation=False,
        device="cpu",
        enable_mkldnn=False,
        cpu_threads=2,
        text_det_limit_side_len=1600,
        text_det_limit_type="max",
        text_recognition_batch_size=4,
        text_rec_score_thresh=0.25,
    )
    lines = []
    size = 0
    for result in pipeline.predict(arr):
        texts = result.get("rec_texts", [])
        for raw in texts:
            if not isinstance(raw, str):
                continue
            line = "".join(c for c in raw.strip() if c >= " " or c in "\t")
            if not line:
                continue
            length = len(line.encode("utf-8")) + 1
            if len(lines) >= 1000 or size + length > MAX_TEXT:
                return "\n".join(lines)
            lines.append(line)
            size += length
    return "\n".join(lines)


def main():
    parser = argparse.ArgumentParser(description="Offline PP-OCRv5 CPU worker")
    parser.add_argument("--file", required=True, help="Local authorized image path")
    args = parser.parse_args()
    saved_stdout = os.dup(1)
    error = None
    text = ""
    try:
        # Keep stdout exclusively JSON, including when native Paddle libraries
        # emit diagnostic output; diagnostics are redirected to stderr.
        os.dup2(2, 1)
        with contextlib.redirect_stdout(sys.stderr):
            text = extract_text(Path(args.file))
    except Exception as exc:
        error = exc
        if os.environ.get("LOCAL_AI_OCR_DEBUG") == "1":
            import traceback
            traceback.print_exc(file=sys.stderr)
    finally:
        os.dup2(saved_stdout, 1)
        os.close(saved_stdout)
    if error is not None:
        print("OCR failed: " + type(error).__name__, file=sys.stderr)
        return 2
    sys.stdout.reconfigure(encoding="utf-8")
    print(json.dumps({"text": text}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
