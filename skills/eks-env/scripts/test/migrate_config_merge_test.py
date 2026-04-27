"""Unit tests for migrate-config-merge.py.

The script under test reads a tanzu source and an EKS-current snapshot,
merges them according to the rules in the design spec, and writes the
result. These tests cover the deterministic substitution rules and the
size guard.
"""

import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
SKILL_ROOT = HERE.parent
SCRIPT = SKILL_ROOT / "lib" / "migrate-config-merge.py"
FIXTURES = HERE / "fixtures"


def run_merge(tanzu_source, eks_current, alias, eks_env_id, out_path, expect_fail=False):
    """Invoke migrate-config-merge.py and return (returncode, stdout, stderr)."""
    cmd = [
        sys.executable,
        str(SCRIPT),
        "--tanzu-source", str(tanzu_source),
        "--eks-current", str(eks_current),
        "--alias", alias,
        "--eks-env-id", eks_env_id,
        "--out", str(out_path),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True)
    if not expect_fail and proc.returncode != 0:
        raise AssertionError(f"merge failed unexpectedly: rc={proc.returncode}\nstderr:\n{proc.stderr}")
    return proc.returncode, proc.stdout, proc.stderr


class HostnameSubstitutionTest(unittest.TestCase):
    def test_replaces_internal_pod_hostname(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "merged.properties"
            run_merge(
                FIXTURES / "jlonq" / "tanzu-source" / "configOverride.properties",
                FIXTURES / "jlonq" / "eks-current" / "configOverride.properties",
                "jlonq",
                "mstr-env-xyd9e",
                out,
            )
            content = out.read_text()
            self.assertNotIn("mci-jlonq-dev-iserver", content,
                             "internal pod hostname should be rewritten")
            self.assertIn("mstr-env-xyd9e-iserver-0", content,
                          "merged file should reference EKS iserver pod")


class PublicDnsUntouchedTest(unittest.TestCase):
    def test_public_dns_hostname_is_not_rewritten(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "merged.properties"
            run_merge(
                FIXTURES / "jlonq" / "tanzu-source" / "configOverride.properties",
                FIXTURES / "jlonq" / "eks-current" / "configOverride.properties",
                "jlonq",
                "mstr-env-xyd9e",
                out,
            )
            content = out.read_text()
            self.assertIn("mci-jlonq-dev.hypernow", content,
                          "public DNS hostname must be preserved (uses '.', not '-')")


class EksSecretsWinTest(unittest.TestCase):
    def test_eks_secrets_overwrite_tanzu_values(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "merged.properties"
            run_merge(
                FIXTURES / "jlonq" / "tanzu-source" / "configOverride.properties",
                FIXTURES / "jlonq" / "eks-current" / "configOverride.properties",
                "jlonq",
                "mstr-env-xyd9e",
                out,
            )
            content = out.read_text()
            self.assertIn("iserver.trustToken=TokenBBBBBBBB", content,
                          "merged file must use the EKS-side trustToken (B-prefix in fixture)")
            self.assertNotIn("iserver.trustToken=TokenAAAAAAAA", content,
                             "tanzu trustToken (A-prefix) must not appear in merged output")


class MissingEksSecretAbortsTest(unittest.TestCase):
    def test_missing_eks_secret_exits_nonzero(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp = Path(tmp)
            tanzu = tmp / "tanzu.properties"
            eks = tmp / "eks.properties"
            tanzu.write_text("foo=bar\niserver.trustToken=TokenA\n")
            eks.write_text("foo=baz\n")  # missing trustToken
            rc, _, stderr = run_merge(tanzu, eks, "x", "y", tmp / "out", expect_fail=True)
            self.assertNotEqual(rc, 0)
            self.assertIn("trustToken", stderr)


class SizeGuardTest(unittest.TestCase):
    """Size guard: merged < 0.5 * tanzu_size aborts.

    Trigger by monkey-patching `merge` to return a deliberately tiny string,
    so we don't have to engineer a substitution that shrinks the input.
    """

    def test_merge_aborts_when_output_under_half_of_tanzu(self):
        from importlib.util import spec_from_file_location, module_from_spec

        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            tanzu = tmp_path / "tanzu.properties"
            eks = tmp_path / "eks.properties"
            tanzu.write_text(
                "x" * 10000
                + "\niserver.trustToken=A\nidentityToken.secretKey=A\ntrustStore.passphrase=A\n"
            )
            eks.write_text(
                "iserver.trustToken=B\nidentityToken.secretKey=B\ntrustStore.passphrase=B\n"
            )

            spec = spec_from_file_location(
                "merge_mod", str(SKILL_ROOT / "lib" / "migrate-config-merge.py")
            )
            mod = module_from_spec(spec)
            spec.loader.exec_module(mod)  # type: ignore[union-attr]

            original_merge = mod.merge
            argv_backup = sys.argv
            try:
                mod.merge = lambda *_a, **_kw: ("tiny", {"substitutions": 0, "secrets_preserved": []})
                sys.argv = [
                    "merge-mod",
                    "--tanzu-source", str(tanzu),
                    "--eks-current", str(eks),
                    "--alias", "x",
                    "--eks-env-id", "y",
                    "--out", str(tmp_path / "out"),
                ]
                rc = mod.main()
                self.assertEqual(rc, 1)
            finally:
                mod.merge = original_merge
                sys.argv = argv_backup


class StdoutSummaryShapeTest(unittest.TestCase):
    def test_summary_includes_all_required_keys(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "merged.properties"
            _, stdout, _ = run_merge(
                FIXTURES / "jlonq" / "tanzu-source" / "configOverride.properties",
                FIXTURES / "jlonq" / "eks-current" / "configOverride.properties",
                "jlonq",
                "mstr-env-xyd9e",
                out,
            )
            for required in (
                "substitutions:",
                "secrets_preserved:",
                "behavior_changes:",
                "tanzu_size:",
                "merged_size:",
                "eks_current_size:",
            ):
                self.assertIn(required, stdout, f"summary missing '{required}'")


class ParityWithManualRunTest(unittest.TestCase):
    """Compare automated merge against the manually-produced merged file.

    The expected/ fixtures came from the manual jlonq + pkb3f cutovers
    (jlonq used eks-env-id `mstr-env-xyd9e`, pkb3f used `mstr-env-wi3u4`).
    Any drift in merge logic shows up as a byte-level diff here.
    """

    def _parity(self, alias: str, eks_env_id: str):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "merged.properties"
            run_merge(
                FIXTURES / alias / "tanzu-source" / "configOverride.properties",
                FIXTURES / alias / "eks-current" / "configOverride.properties",
                alias,
                eks_env_id,
                out,
            )
            actual = out.read_bytes()
            expected = (FIXTURES / alias / "expected" / "configOverride.properties.merged").read_bytes()
            self.assertEqual(actual, expected, f"merge output for {alias} drifted from manual run")

    def test_jlonq_byte_identical(self):
        self._parity("jlonq", "mstr-env-xyd9e")

    def test_pkb3f_byte_identical(self):
        self._parity("pkb3f", "mstr-env-wi3u4")


if __name__ == "__main__":
    unittest.main()
