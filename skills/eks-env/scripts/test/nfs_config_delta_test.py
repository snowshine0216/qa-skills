#!/usr/bin/env python3
"""Regression tests for NFS config delta helpers."""
import json
import subprocess
import tempfile
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path


HELPER = Path(__file__).parents[1] / "lib" / "nfs-config-delta.py"


def run(*args):
    return subprocess.run(["python3", HELPER, *map(str, args)], text=True,
                          capture_output=True, check=False)


class ConfigDeltaTest(unittest.TestCase):
    def test_properties_preserves_runtime_and_target_only_settings(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            source = root / "source.properties"
            target = root / "target.properties"
            merged = root / "merged.properties"
            source.write_text("feature.flag=true\nidentityToken.secretKey=old\ncustom=x\n")
            target.write_text("feature.flag=false\nidentityToken.secretKey=fresh\ntarget.only=keep\n")
            result = run("properties", source, target, merged)
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual(
                merged.read_text(),
                "feature.flag=true\nidentityToken.secretKey=fresh\ntarget.only=keep\ncustom=x\n",
            )

    def test_properties_supports_java_separators_escapes_continuations_and_duplicates(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            source = root / "source.properties"
            target = root / "target.properties"
            merged = root / "merged.properties"
            source.write_text(
                "feature\\:flag:enabled\\\n"
                "  -continued\n"
                "path\\=key=source\n"
                "duplicate=old\n"
                "duplicate=new\n"
                "identityToken.secretKey:old-secret\n"
            )
            target.write_text(
                "feature\\:flag=disabled\n"
                "path\\=key:target\n"
                "duplicate=target\n"
                "identityToken.secretKey:fresh-secret\n"
                "target.only:keep\n"
            )

            result = run("properties", source, target, merged)

            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual(
                merged.read_text(),
                "feature\\:flag:enabled\\\n"
                "  -continued\n"
                "path\\=key=source\n"
                "duplicate=new\n"
                "identityToken.secretKey:fresh-secret\n"
                "target.only:keep\n",
            )

    def test_mobile_adds_missing_config_and_index_entry_without_losing_target_state(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            source, target = root / "source", root / "target"
            source.mkdir(); target.mkdir()
            (source / "mobileConfig-legacy.xml").write_text("<config>legacy</config>\n")
            (source / "mobileConfig.xml").write_text("<root><cnfs><cnf cid=\"legacy\"/></cnfs></root>\n")
            (target / "mobileConfig-fresh.xml").write_text("<config>fresh</config>\n")
            (target / "mobileConfig.xml").write_text("<root><cnfs><cnf cid=\"fresh\"/></cnfs></root>\n")
            plan = root / "plan.json"
            result = run("mobile", source, target, plan)
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual((target / "mobileConfig-fresh.xml").read_text(), "<config>fresh</config>\n")
            self.assertEqual((target / "mobileConfig-legacy.xml").read_text(), "<config>legacy</config>\n")
            self.assertIn('cid="fresh"', (target / "mobileConfig.xml").read_text())
            self.assertIn('cid="legacy"', (target / "mobileConfig.xml").read_text())
            index = ET.parse(target / "mobileConfig.xml").getroot()
            self.assertEqual([node.attrib["cid"] for node in index.find("cnfs")], ["fresh", "legacy"])
            self.assertEqual(json.loads(plan.read_text())["files"], ["mobileConfig-legacy.xml"])

    def test_mobile_unequal_collision_fails_closed(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            source, target = root / "source", root / "target"
            source.mkdir(); target.mkdir()
            (source / "mobileConfig-a.xml").write_text("missing")
            (source / "mobileConfig-z.xml").write_text("old")
            (target / "mobileConfig-z.xml").write_text("new")
            (source / "mobileConfig.xml").write_text("<root><cnfs><cnf cid=\"a\"/><cnf cid=\"z\"/></cnfs></root>")
            (target / "mobileConfig.xml").write_text("<root><cnfs><cnf cid=\"z\"/></cnfs></root>")
            result = run("mobile", source, target, root / "plan.json")
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("collision", result.stderr)
            self.assertFalse((target / "mobileConfig-a.xml").exists())

    def test_mobile_missing_target_index_is_added_and_keeps_target_files(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            source, target = root / "source", root / "target"
            source.mkdir(); target.mkdir()
            (source / "mobileConfig-a.xml").write_text("a")
            (source / "mobileConfig-b.xml").write_text("b")
            (source / "mobileConfig.xml").write_text(
                "<root><cnfs><cnf cid=\"a\"/><cnf cid=\"b\"/></cnfs></root>"
            )
            (target / "_deleteme").write_text("target-only")
            result = run("mobile", source, target, root / "plan.json")
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual((target / "_deleteme").read_text(), "target-only")
            self.assertEqual((target / "mobileConfig-a.xml").read_text(), "a")
            self.assertEqual((target / "mobileConfig-b.xml").read_text(), "b")
            self.assertTrue((target / "mobileConfig.xml").exists())

    def test_mobile_source_without_configs_is_a_noop(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            source, target = root / "source", root / "target"
            source.mkdir(); target.mkdir()
            (source / "_deleteme").write_text("source marker")
            (target / "_deleteme").write_text("target marker")
            plan = root / "plan.json"
            result = run("mobile", source, target, plan)
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual((target / "_deleteme").read_text(), "target marker")
            self.assertEqual(json.loads(plan.read_text()), {"files": [], "index": None})

    def test_mobile_merges_into_regenerated_index_with_a_different_name(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            source, target = root / "source", root / "target"
            source.mkdir(); target.mkdir()
            (source / "mobileConfig-legacy.xml").write_text("legacy")
            (source / "mobileConfig.xml").write_text(
                '<root><cnfs><cnf cid="legacy"/></cnfs></root>'
            )
            (target / "generated-index.xml").write_text(
                '<root><cnfs><cnf cid="fresh"/></cnfs></root>'
            )
            result = run("mobile", source, target, root / "plan.json")
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertFalse((target / "mobileConfig.xml").exists())
            index = (target / "generated-index.xml").read_text()
            self.assertIn('cid="fresh"', index)
            self.assertIn('cid="legacy"', index)

    def test_mobile_rejects_ambiguous_target_indexes(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            source, target = root / "source", root / "target"
            source.mkdir(); target.mkdir()
            (source / "mobileConfig-legacy.xml").write_text("legacy")
            (source / "mobileConfig.xml").write_text('<root><cnfs><cnf cid="legacy"/></cnfs></root>')
            (target / "one.xml").write_text('<root><cnfs><cnf cid="one"/></cnfs></root>')
            (target / "two.xml").write_text('<root><cnfs><cnf cid="two"/></cnfs></root>')
            result = run("mobile", source, target, root / "plan.json")
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("expected exactly one", result.stderr)


if __name__ == "__main__":
    unittest.main()
