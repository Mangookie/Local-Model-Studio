"""Pure tier tests. No audio devices, model loads, or private content."""
import unittest
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from call_asr_policy import initial_tier, fallback_reason
class TierPolicy(unittest.TestCase):
    def setUp(self):
        self.good = {"avgLogprob":-.19,"maxNoSpeech":.04,"maxCompression":1.1}
    def test_short(self):
        self.assertEqual(initial_tier(3.2,True),("base",None))
    def test_long(self):
        self.assertEqual(initial_tier(8,True),("small","long-turn"))
    def test_missing(self):
        self.assertEqual(initial_tier(3,False),("small","base-unavailable"))
    def test_ru(self):
        self.assertIsNone(fallback_reason("Привет, как дела?",.92,self.good,"auto"))
    def test_en(self):
        self.assertIsNone(fallback_reason("Open the folder",.95,self.good,"auto"))
    def test_explicit(self):
        self.assertIsNone(fallback_reason("Open the folder",None,self.good,"en"))
    def test_confidence(self):
        self.assertEqual(fallback_reason("Open the folder",.4,self.good,"auto"),"language-confidence")
        self.assertEqual(fallback_reason("Open the folder",.9,{**self.good,"avgLogprob":-1.0},"auto"),"recognition-confidence")
    def test_complex(self):
        self.assertEqual(fallback_reason("Запиши формулу",.95,self.good,"auto"),"complex")
        self.assertEqual(fallback_reason("Version 2.4",.95,self.good,"auto"),"complex")
    def test_empty(self):
        self.assertEqual(fallback_reason("",.9,self.good,"auto"),"empty")
if __name__=="__main__":
    unittest.main()