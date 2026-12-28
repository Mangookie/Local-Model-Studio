import unittest, sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from speech_voices import split_voice_segments

class VoiceMarkers(unittest.TestCase):
    def test_normal_parentheses_are_literal(self):
        self.assertEqual(split_voice_segments("Текст (примечание)."),([("xenia","Текст (примечание).")],False))
    def test_prefix_and_switch(self):
        self.assertEqual(split_voice_segments("(голос: Айдар) Привет! (голос: Бая) Пока."),([("aidar","Привет!"),("baya","Пока.")],True))
    def test_suffix(self):
        self.assertEqual(split_voice_segments("Привет! (мужским голосом)"),([("aidar","Привет!")],True))
    def test_all_names(self):
        for voice in ("aidar","baya","kseniya","eugene","xenia"):
            self.assertEqual(split_voice_segments(f"(голос: {voice}) Текст")[0],[(voice,"Текст")])
    def test_invalid_explicit(self):
        with self.assertRaisesRegex(ValueError,"TTS_UNKNOWN_VOICE"):
            split_voice_segments("(голос: неизвестный) Текст")
        with self.assertRaisesRegex(ValueError,"TTS_EMPTY_VOICE_TEXT"):
            split_voice_segments("(голос: Айдар)")
    def test_normal_before_switch(self):
        self.assertEqual(split_voice_segments("Первая фраза. (женским голосом) Вторая."),([("xenia","Первая фраза."),("xenia","Вторая.")],True))

    def test_extended_voices_and_language_selection(self):
        from speech_voices import VOICE_INFO, explicit_voice_profile
        self.assertEqual(len(VOICE_INFO),152)
        self.assertEqual(sum(v["language"]=="ru" for v in VOICE_INFO.values()),34)
        self.assertEqual(sum(v["language"]=="en" for v in VOICE_INFO.values()),118)
        segments,explicit=split_voice_segments("(голос: Александр) Привет. (голос: en_117) Hello.")
        self.assertTrue(explicit)
        self.assertEqual(segments,[("ru_alexandr","Привет."),("en_117","Hello.")])
        self.assertEqual(explicit_voice_profile(segments,"auto"),("silero-multi",None))
        self.assertEqual(explicit_voice_profile([("ru_karina","Добрый день")],"ru"),("silero-v5-cis","ru"))
        self.assertEqual(explicit_voice_profile([("en_0","Hello")],"en"),("silero-v3-en","en"))
        with self.assertRaisesRegex(ValueError,"TTS_VOICE_LANGUAGE"):
            explicit_voice_profile([("en_0","Hello")],"ru")
        with self.assertRaisesRegex(ValueError,"TTS_WRONG_LANGUAGE"):
            explicit_voice_profile([("en_0","Привет")],"auto")
        with self.assertRaisesRegex(ValueError,"TTS_UNKNOWN_VOICE"):
            split_voice_segments("(голос: en_118) Hello")


    def test_comparison_chooses_distinct_installed_male_and_female_voices(self):
        from speech_voices import VOICE_INFO, comparison_voices
        from tempfile import TemporaryDirectory
        from unittest.mock import patch
        fixture = {identifier: {**info, "size": 3} for identifier, info in VOICE_INFO.items()}
        with TemporaryDirectory() as temp, patch.dict(VOICE_INFO, fixture, clear=True):
            root = Path(temp)
            (root / "silero-v5-ru.pt").write_bytes(b"abc")
            ru = comparison_voices("ru", root)
            self.assertEqual(len(set(ru)),3)
            self.assertEqual({VOICE_INFO[v]["gender"] for v in ru},{"male","female"})
            self.assertTrue(all(VOICE_INFO[v]["engine"]=="silero-v5-ru" for v in ru))
            with self.assertRaisesRegex(ValueError,"TTS_MODEL_UNAVAILABLE"):
                comparison_voices("en", root)
            (root / "silero-v5-cis-base-nostress.pt").write_bytes(b"abc")
            self.assertIn("ru_alexandr",comparison_voices("ru",root))
            (root / "silero-v3-en.pt").write_bytes(b"abc")
            en = comparison_voices("en",root)
            self.assertEqual(len(set(en)),3)
            self.assertEqual({VOICE_INFO[v]["gender"] for v in en},{"male","female"})


if __name__=="__main__":
    unittest.main()