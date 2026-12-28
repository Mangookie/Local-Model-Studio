import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from speech_profile import speech_profile

class SpeechProfileTest(unittest.TestCase):
    def test_auto_english(self):
        p=speech_profile("hello helloy, dear girl")
        self.assertEqual(p["language"],"en")
        self.assertEqual(p["engine"],"windows-sapi")
    def test_auto_russian(self):
        p=speech_profile("Привет, локальная студия!")
        self.assertEqual(p["language"],"ru")
        self.assertEqual(p["engine"],"silero-v5-ru")
    def test_fast_russian_is_local_windows(self):
        p=speech_profile("Привет", "ru", "fast")
        self.assertEqual(p["language"],"ru")
        self.assertEqual(p["engine"],"windows-sapi")
    def test_fast_english_is_local_windows(self):
        self.assertEqual(speech_profile("Hello", "en", "fast")["engine"],"windows-sapi")
    def test_bad_engine(self):
        with self.assertRaisesRegex(ValueError,"Unsupported speech engine"):
            speech_profile("Привет", "ru", "cloud")
    def test_numbers_default_russian(self):
        self.assertEqual(speech_profile("42")["language"],"ru")
    def test_mixed(self):
        self.assertTrue(speech_profile("Привет, Studio!")["mixedScript"])
    def test_explicit_mismatch(self):
        with self.assertRaisesRegex(ValueError,"TTS_WRONG_LANGUAGE"):
            speech_profile("Hello", "ru")
    def test_unsupported(self):
        with self.assertRaisesRegex(ValueError,"TTS_UNSUPPORTED_SCRIPT"):
            speech_profile("こんにちは")
if __name__=="__main__":
    unittest.main()
