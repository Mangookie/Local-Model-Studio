import base64
import io
import os
from pathlib import Path
import tempfile
import unittest
import wave
import sys
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import voice_clone_worker as worker


def reference(samples, rate=24000, channels=1, width=2):
    out = io.BytesIO()
    with wave.open(out, "wb") as w:
        w.setnchannels(channels)
        w.setsampwidth(width)
        w.setframerate(rate)
        w.writeframes(samples)
    return base64.b64encode(out.getvalue()).decode("ascii")


class VoiceCloneWorkerTest(unittest.TestCase):
    def test_reference_format_and_signal(self):
        src = (np.sin(np.arange(48000) * .1) * 10000).astype("<i2").tobytes()
        data = worker.reference_audio(reference(src), np)
        self.assertEqual(len(data), 48000)
        self.assertAlmostEqual(float(np.max(data)), 10000/32768, places=3)
        for invalid in [reference(src, rate=16000), reference(src, channels=2),
                        reference(bytes(96000)), reference(src[:10]), "invalid"]:
            with self.assertRaises(worker.WorkerError):
                worker.reference_audio(invalid, np)

    def test_phrase_split_limits(self):
        text = "Сначала проверим слово. " * 120
        chunks = worker.split_text(text)
        self.assertTrue(all(0 < len(c) <= 130 for c in chunks))
        self.assertEqual(" ".join(chunks), text.strip())
        with self.assertRaises(worker.WorkerError):
            worker.split_text("a" * 131)

    def test_output_safety_and_format(self):
        with tempfile.TemporaryDirectory(prefix="studio-voice-clone-") as dirname:
            root = Path(dirname)
            target = worker.target_path(str(root / "test.wav"), root)
            worker.write_wav(target, np.array([-.8, -.4, 0., .4, .8], dtype=np.float32), np)
            with wave.open(str(target), "rb") as wav:
                self.assertEqual((wav.getnchannels(), wav.getsampwidth(), wav.getframerate(), wav.getnframes()), (1, 2, 24000, 5))
            before = target.read_bytes()
            with self.assertRaises(worker.WorkerError):
                worker.target_path(str(target), root)
            with self.assertRaises(FileExistsError):
                worker.write_wav(target, np.ones(10, dtype=np.float32), np)
            self.assertEqual(target.read_bytes(), before)
            for bad in [str(root / ".." / "bad.wav"), str(root / "bad.mp3"), "relative.wav"]:
                with self.assertRaises(worker.WorkerError):
                    worker.target_path(bad, root)
            self.assertEqual([x.name for x in root.iterdir()], ["test.wav"])

    def test_verified_asset(self):
        import hashlib
        with tempfile.TemporaryDirectory(prefix="studio-voice-clone-") as dirname:
            path = Path(dirname) / "fixture.bin"
            data = b"fixture"
            path.write_bytes(data)
            digest = hashlib.sha256(data).hexdigest()
            worker.checked_asset(path, digest, len(data))
            worker.checked_asset(path, digest, len(data), verify_hash=False,
                                 verified_at=path.stat().st_mtime_ns)
            for bad in [(digest, 0), ("0"*64, len(data))]:
                with self.assertRaises(worker.WorkerError):
                    worker.checked_asset(path, bad[0], bad[1])
            with self.assertRaises(worker.WorkerError):
                worker.checked_asset(path, digest, len(data), verify_hash=False, verified_at=0)


if __name__ == "__main__":
    unittest.main()
