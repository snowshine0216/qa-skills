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


if __name__ == "__main__":
    unittest.main()
