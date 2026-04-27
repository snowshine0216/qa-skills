"""Gap tests for migrate-config-merge.py.

Covers paths missed by migrate_config_merge_test.py:
  - detect_behavior_changes returns non-empty list (asserted in stdout)
  - force_set_property append-when-absent branch
  - parse_properties with comments, blank lines, and no-'=' lines
  - behavior_changes surfaced as non-(none) in the summary stdout
"""

import sys
import tempfile
import unittest
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path

HERE = Path(__file__).resolve().parent
SKILL_ROOT = HERE.parent
SCRIPT = SKILL_ROOT / "lib" / "migrate-config-merge.py"
FIXTURES = HERE / "fixtures"

# Load module once for direct unit tests
_spec = spec_from_file_location("merge_mod", str(SCRIPT))
_mod = module_from_spec(_spec)
_spec.loader.exec_module(_mod)  # type: ignore[union-attr]

parse_properties = _mod.parse_properties
force_set_property = _mod.force_set_property
detect_behavior_changes = _mod.detect_behavior_changes
merge = _mod.merge


def run_merge(tanzu_source, eks_current, alias, eks_env_id, out_path, expect_fail=False):
    import subprocess
    cmd = [
        sys.executable, str(SCRIPT),
        "--tanzu-source", str(tanzu_source),
        "--eks-current", str(eks_current),
        "--alias", alias,
        "--eks-env-id", eks_env_id,
        "--out", str(out_path),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True)
    if not expect_fail and proc.returncode != 0:
        raise AssertionError(f"merge failed: rc={proc.returncode}\nstderr:\n{proc.stderr}")
    return proc.returncode, proc.stdout, proc.stderr


# ------------------------------------------------------------------ #
# parse_properties                                                     #
# ------------------------------------------------------------------ #

class ParsePropertiesEdgeCasesTest(unittest.TestCase):
    def test_blank_lines_ignored(self):
        text = "\n\nfoo=bar\n\n"
        result = parse_properties(text)
        self.assertEqual(result, {"foo": "bar"})

    def test_comment_lines_ignored(self):
        text = "# this is a comment\nfoo=bar\n# another comment\n"
        result = parse_properties(text)
        self.assertNotIn("#", result)
        self.assertEqual(result["foo"], "bar")

    def test_line_without_equals_ignored(self):
        text = "no_equals_sign\nkey=value\n"
        result = parse_properties(text)
        self.assertNotIn("no_equals_sign", result)
        self.assertIn("key", result)

    def test_value_may_contain_equals(self):
        # Java .properties allows = inside values; partition on first =
        text = "key=a=b=c\n"
        result = parse_properties(text)
        self.assertEqual(result["key"], "a=b=c")

    def test_whitespace_stripped_from_key(self):
        text = "  spaced_key  =value\n"
        result = parse_properties(text)
        self.assertIn("spaced_key", result)

    def test_empty_value_parsed(self):
        text = "empty_key=\n"
        result = parse_properties(text)
        self.assertIn("empty_key", result)
        self.assertEqual(result["empty_key"], "")


# ------------------------------------------------------------------ #
# force_set_property                                                   #
# ------------------------------------------------------------------ #

class ForceSetPropertyTest(unittest.TestCase):
    def test_replaces_existing_key(self):
        text = "foo=old\nbar=baz\n"
        result = force_set_property(text, "foo", "new")
        self.assertIn("foo=new", result)
        self.assertNotIn("foo=old", result)

    def test_appends_when_key_absent(self):
        """The append-when-absent branch — critical for secret injection."""
        text = "other=value\n"
        result = force_set_property(text, "iserver.trustToken", "TokenXXX")
        self.assertIn("iserver.trustToken=TokenXXX", result)
        # Original content must be preserved
        self.assertIn("other=value", result)

    def test_appends_newline_before_key_when_text_lacks_trailing_newline(self):
        text = "other=value"  # no trailing newline
        result = force_set_property(text, "newkey", "val")
        # Result must contain both lines, separated by a newline
        self.assertIn("other=value\n", result)
        self.assertIn("newkey=val", result)

    def test_replaces_only_first_occurrence(self):
        # Duplicate keys: only the first should be replaced
        text = "key=first\nkey=second\n"
        result = force_set_property(text, "key", "replaced")
        self.assertIn("key=replaced", result)
        # Second occurrence should survive unchanged
        self.assertIn("key=second", result)


# ------------------------------------------------------------------ #
# detect_behavior_changes                                              #
# ------------------------------------------------------------------ #

class DetectBehaviorChangesTest(unittest.TestCase):
    def test_reports_sameSite_change(self):
        eks_text = "cookie.att.sameSite=STRICT\nfoo=bar\n"
        merged_text = "cookie.att.sameSite=NONE\nfoo=bar\n"
        changes = detect_behavior_changes(eks_text, merged_text)
        self.assertTrue(
            any("cookie.att.sameSite" in c for c in changes),
            f"expected sameSite change in: {changes}",
        )

    def test_reports_auth_modes_change(self):
        eks_text = "auth.modes.available=1,4096\n"
        merged_text = "auth.modes.available=1,64,1048576,67108864\n"
        changes = detect_behavior_changes(eks_text, merged_text)
        self.assertTrue(
            any("auth.modes.available" in c for c in changes),
            f"expected auth.modes.available change in: {changes}",
        )

    def test_no_change_when_identical(self):
        text = "cookie.att.sameSite=NONE\nauth.modes.available=1\n"
        changes = detect_behavior_changes(text, text)
        self.assertEqual(changes, [])

    def test_key_absent_in_one_side_not_reported(self):
        eks_text = "other=val\n"
        merged_text = "cookie.att.sameSite=NONE\n"
        changes = detect_behavior_changes(eks_text, merged_text)
        # Key only in merged but not eks → should NOT appear as a change
        self.assertEqual(changes, [])


# ------------------------------------------------------------------ #
# behavior_changes surfaced in stdout when they exist (end-to-end)    #
# ------------------------------------------------------------------ #

class BehaviorChangesSurfacedInStdoutTest(unittest.TestCase):
    """jlonq fixtures have differing cookie.att.sameSite (STRICT vs NONE).
    The summary must show a non-(none) behavior_changes line."""

    def test_behavior_changes_non_none_in_stdout(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "merged.properties"
            _, stdout, _ = run_merge(
                FIXTURES / "jlonq" / "tanzu-source" / "configOverride.properties",
                FIXTURES / "jlonq" / "eks-current" / "configOverride.properties",
                "jlonq",
                "mstr-env-xyd9e",
                out,
            )
            # The line must exist
            bc_line = next(
                (l for l in stdout.splitlines() if l.startswith("behavior_changes:")), None
            )
            self.assertIsNotNone(bc_line, "behavior_changes line missing from stdout")
            # Must NOT be the empty-sentinel value
            self.assertNotIn("(none)", bc_line,
                             "expected non-empty behavior_changes for jlonq fixture")
            # Must mention at least one sentinel key
            self.assertTrue(
                any(k in bc_line for k in (
                    "cookie.att.sameSite",
                    "auth.modes.available",
                    "allowAllOrigins",
                    "oauth2.storage",
                )),
                f"no known sentinel key in behavior_changes line: {bc_line}",
            )


if __name__ == "__main__":
    unittest.main()
