"""Run with Studio embedded Python; no model, user files, or network."""
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from asr_profile import transcription_options, transcription_metadata

class SpeechProfileTest(unittest.TestCase):
    def test_literal_russian(self):
        opts=transcription_options("ru",16000)
        self.assertEqual(opts["language"],"ru")
        self.assertEqual(opts["task"],"transcribe")
        self.assertEqual(opts["beam_size"],5)
        self.assertFalse(opts["vad_filter"])
        self.assertFalse(opts["condition_on_previous_text"])
    def test_language_detection(self):
        opts=transcription_options("auto",48000)
        self.assertIsNone(opts["language"])
        self.assertEqual(opts["language_detection_segments"],3)
        self.assertEqual(opts["task"],"transcribe")
    def test_english(self):
        opts=transcription_options("en",32000)
        self.assertEqual(opts["language"],"en")
        self.assertNotIn("language_detection_segments",opts)
    def test_long_recording(self):
        opts=transcription_options("ru",20*16000)
        self.assertTrue(opts["vad_filter"])
        self.assertEqual(opts["vad_parameters"]["speech_pad_ms"],300)
    def test_unknown_language(self):
        with self.assertRaises(ValueError):
            transcription_options("invalid",16000)
    def test_metadata(self):
        info=SimpleNamespace(language="ru",language_probability=.89)
        self.assertEqual(transcription_metadata(info,"auto"),{"language":"ru","languageProbability":.89,"requestedLanguage":"auto"})
        self.assertIsNone(transcription_metadata(info,"ru")["languageProbability"])
        self.assertIsNone(transcription_metadata(SimpleNamespace(language="ru",language_probability=float("nan")),"auto")["languageProbability"])
if __name__ == "__main__":
    unittest.main()
