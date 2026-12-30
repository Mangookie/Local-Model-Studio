"""Exercise both OCR directory layouts and reject out-of-scope media.

Run with any Python 3; this checks path admission without importing Pillow,
Paddle or Windows-specific components. The installed worker has its own live
recognition check in app/install-ocr.ps1.
"""
import os
from pathlib import Path
import runpy
import shutil
import socket
import tempfile
import unittest

APP = Path(__file__).resolve().parents[1]


class RuntimePaths(unittest.TestCase):
    def exercise(self, legacy, worker_name):
        with tempfile.TemporaryDirectory(prefix="studio-ocr-path-") as temp:
            root = Path(temp).resolve() / "Studio"
            app = root / "app"
            app.mkdir(parents=True)
            (app / "server.mjs").touch()
            worker_dir = root / ("tools" if legacy else "local-ai/tools") / "ocr"
            worker_dir.mkdir(parents=True)
            worker = worker_dir / worker_name
            shutil.copyfile(APP / worker_name, worker)
            # The worker applies its process-local offline safeguards during
            # import. Restore them so this test does not alter its runner.
            original_env = dict(os.environ)
            connect, connect_ex = socket.socket.connect, socket.socket.connect_ex
            create_connection = socket.create_connection
            try:
                scope = runpy.run_path(str(worker))
                self.assertEqual(root, scope["PROJECT"])
                self.assertEqual(
                    (root / "data/outputs",
                     root / "Files To(or)Frow Local Model/To Local Model",
                     root / "Files To(or)Frow Local Model/Files",
                     worker_dir / "selftest"), scope["ROOTS"])
                outputs = root / "data/outputs"
                outputs.mkdir(parents=True)
                valid = outputs / "sample.png"
                valid.write_bytes(b"synthetic path-check bytes")
                self.assertEqual(valid.stat().st_size,
                                 scope["check_components"](valid).st_size)
                outside = root / "private.png"
                outside.write_bytes(b"synthetic outside allowlist")
                with self.assertRaises(ValueError):
                    scope["check_components"](outside)
                with self.assertRaises(ValueError):
                    scope["check_components"](outputs / ".." / ".." / "private.png")
                link = outputs / "linked.png"
                try:
                    os.link(valid, link)
                except OSError:
                    pass  # Some filesystems disallow creating hard links.
                else:
                    with self.assertRaises(ValueError):
                        scope["check_components"](link)
            finally:
                socket.socket.connect, socket.socket.connect_ex = connect, connect_ex
                socket.create_connection = create_connection
                os.environ.clear()
                os.environ.update(original_env)

    def test_windows_ocr_after_migration(self):
        self.exercise(False, "ocr_worker.py")

    def test_windows_ocr_legacy(self):
        self.exercise(True, "ocr_worker.py")

    def test_optional_paddle_after_migration(self):
        self.exercise(False, "pp_ocr_worker.py")

    def test_optional_paddle_legacy(self):
        self.exercise(True, "pp_ocr_worker.py")


if __name__ == "__main__":
    unittest.main()