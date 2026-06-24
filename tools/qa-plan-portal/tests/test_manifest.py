import os
import sys
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "lib"))

import manifest  # noqa: E402


class ValidKey(unittest.TestCase):
    def test_accepts_normal_keys(self):
        self.assertTrue(manifest.valid_key("BCVE-8234"))
        self.assertTrue(manifest.valid_key("BCDA-9155"))

    def test_rejects_bad_keys(self):
        for bad in ["", "foo", "bcve-8234", "BCVE8234", "../etc/passwd", "BCVE-", "A-1"]:
            self.assertFalse(manifest.valid_key(bad), bad)


class ExtractTitle(unittest.TestCase):
    def test_uses_first_h1(self):
        md = "\n\n#  Feature QA Plan — BCVE-8234 \n\nbody"
        self.assertEqual(manifest.extract_title(md, "BCVE-8234"), "Feature QA Plan — BCVE-8234")

    def test_falls_back_to_first_nonempty_line(self):
        md = "\n\nSome intro line\n## sub\n"
        self.assertEqual(manifest.extract_title(md, "K-1"), "Some intro line")

    def test_falls_back_to_key_when_empty(self):
        self.assertEqual(manifest.extract_title("   \n\n", "BCIN-7289"), "BCIN-7289")

    def test_ignores_h2_when_no_h1(self):
        md = "## not a title\n"
        self.assertEqual(manifest.extract_title(md, "K-9"), "## not a title")


class BuildManifest(unittest.TestCase):
    def test_sorts_by_key_and_preserves_fields(self):
        entries = [
            {"key": "BCVE-8234", "title": "Z", "size": 10, "mtime": 2.0},
            {"key": "BCDA-9155", "title": "A", "size": 20, "mtime": 1.0},
        ]
        out = manifest.build_manifest(entries)
        self.assertEqual([p["key"] for p in out], ["BCDA-9155", "BCVE-8234"])
        self.assertEqual(out[0], {"key": "BCDA-9155", "title": "A", "size": 20, "mtime": 1.0})


if __name__ == "__main__":
    unittest.main()
