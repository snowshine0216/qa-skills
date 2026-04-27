# eks-env: Tanzu → EKS Migration Command — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add `migrate-from-tanzu.sh <alias>` to the `skills/eks-env` skill that migrates a MicroStrategy environment from a Tanzu TKGS cluster to the on-prem EKS Anywhere cluster, defaulting to a safe `configOverride.properties`-only merge with optional `--mode=full` for the complete six-phase manifest flow.

**Architecture:** Bash entry script (`migrate-from-tanzu.sh`) orchestrates 7 stages (config-only) or 13 stages (full); pure-Python helper (`lib/migrate-config-merge.py`) does the deterministic auto-merge; Bash helpers handle discovery (`lib/migrate-discover.sh`) and progress rendering (`lib/migrate-progress.sh`); JSON config (`migration-config.json`) maps short aliases to tanzu/eks coordinates. Each stage writes one row to `.stages.tsv`; on completion, a simplified `progress.md` is rendered from that ledger.

**Tech Stack:** Bash 5+, jq, kubectl, Python 3 stdlib (no third-party deps), unittest. No new system dependencies beyond what `eks-env` already requires.

**Spec:** `docs/superpowers/specs/2026-04-27-eks-env-migrate-from-tanzu-design.md` (commit `7160df0`).

---

## File Structure

### New files

| Path | Responsibility |
|---|---|
| `skills/eks-env/scripts/migration-config.json` | Per-alias tanzu/eks coordinates (data only) |
| `skills/eks-env/scripts/migrate-from-tanzu.sh` | Main entry: arg parse, mode dispatch, stage orchestration, prompt + dry-run handling |
| `skills/eks-env/scripts/lib/migrate-discover.sh` | Resolve alias → config; runtime-discover EKS env-id, library/biweb pod + container names |
| `skills/eks-env/scripts/lib/migrate-config-merge.py` | Pure auto-merge: tanzu source + EKS-secret preservation + hostname pattern substitution + size guard |
| `skills/eks-env/scripts/lib/migrate-progress.sh` | Render simplified `progress.md` from `.stages.tsv` and sidecar files |
| `skills/eks-env/scripts/lib/migrate-stages.sh` | Stage record helpers (`begin_stage`, `end_stage`, `skip_stage`) shared by main + full-mode helpers |
| `skills/eks-env/scripts/lib/migrate-full.sh` | Full-mode-only stages (1a volume audit, 1b backup, 4a manifest, 4b web-rename, 4c host-specific diff, 5a biweb rollout) |
| `skills/eks-env/scripts/test/fixtures/jlonq/{tanzu-source,eks-current}/configOverride.properties` | Sanitized real fixture from manual jlonq run |
| `skills/eks-env/scripts/test/fixtures/pkb3f/{tanzu-source,eks-current}/configOverride.properties` | Sanitized real fixture from manual pkb3f run |
| `skills/eks-env/scripts/test/migrate_config_merge_test.py` | Unit tests for the Python merge script |
| `skills/eks-env/scripts/test/migrate_discover_test.sh` | Unit tests for `migrate-discover.sh` |
| `skills/eks-env/scripts/test/migrate_progress_test.sh` | Unit tests for `migrate-progress.sh` |
| `skills/eks-env/scripts/test/migrate_from_tanzu_test.sh` | Subprocess integration test (dry-run, kubectl stubbed) |
| `skills/eks-env/references/migrate-from-tanzu.md` | Operator-facing reference doc |

### Modified files

| Path | Change |
|---|---|
| `skills/eks-env/SKILL.md` | Add reference table row; add `eks-migrate` shell alias |
| `skills/eks-env/references/scripts.md` | Add `migrate-from-tanzu.sh` section |

### Per-run output

Owned by the script (not committed):

```
output/eks-env/migration-tanzu-to-eks/<alias>/
  progress.md, migration.log, .stages.tsv
  tanzu-source/, eks-current/
  configOverride.properties.merged
  manifest.tsv, eks-backup-libweb-<ts>.tar.gz   # full-mode only
```

---

## Task list

### Task 1: `migration-config.json` (data file)

**Files:**
- Create: `skills/eks-env/scripts/migration-config.json`

- [ ] **Step 1: Write the file**

```json
{
  "jlonq": {
    "tanzu_context": "tkgs-cluster-b",
    "tanzu_namespace": "mstr-env-mci-jlonq-dev",
    "eks_kubeconfig": "/Users/xuyin/Documents/Repository/eks/env-o0glv9rywnajqv7i.kubeconfig",
    "eks_namespace": "env-o0glv9rywnajqv7i",
    "dns": "mci-jlonq-dev.hypernow.microstrategy.com"
  },
  "pkb3f": {
    "tanzu_context": "tkgs-cluster-c",
    "tanzu_namespace": "mstr-env-mci-pkb3f-dev",
    "eks_kubeconfig": "/Users/xuyin/Documents/Repository/eks/env-8s08da361qq2jqje.kubeconfig",
    "eks_namespace": "env-8s08da361qq2jqje",
    "dns": "mci-pkb3f-dev.hypernow.microstrategy.com"
  }
}
```

- [ ] **Step 2: Verify it parses cleanly**

Run: `jq '.jlonq.tanzu_context' skills/eks-env/scripts/migration-config.json`
Expected: `"tkgs-cluster-b"`

- [ ] **Step 3: Commit**

```bash
git add skills/eks-env/scripts/migration-config.json
git commit -m "feat(eks-env): add migration-config.json with jlonq + pkb3f coordinates"
```

---

### Task 2: Test fixtures from real manual runs

**Files:**
- Create: `skills/eks-env/scripts/test/fixtures/jlonq/tanzu-source/configOverride.properties`
- Create: `skills/eks-env/scripts/test/fixtures/jlonq/eks-current/configOverride.properties`
- Create: `skills/eks-env/scripts/test/fixtures/jlonq/expected/configOverride.properties.merged`
- Create: `skills/eks-env/scripts/test/fixtures/pkb3f/tanzu-source/configOverride.properties`
- Create: `skills/eks-env/scripts/test/fixtures/pkb3f/eks-current/configOverride.properties`
- Create: `skills/eks-env/scripts/test/fixtures/pkb3f/expected/configOverride.properties.merged`

- [ ] **Step 1: Copy and sanitize jlonq files**

Run:
```bash
mkdir -p skills/eks-env/scripts/test/fixtures/jlonq/{tanzu-source,eks-current,expected}
cp output/eks-env/migration-tanzu-to-eks/jlonq/tanzu-source/configOverride.properties \
   skills/eks-env/scripts/test/fixtures/jlonq/tanzu-source/configOverride.properties
cp output/eks-env/migration-tanzu-to-eks/jlonq/eks-current/configOverride.properties \
   skills/eks-env/scripts/test/fixtures/jlonq/eks-current/configOverride.properties
cp output/eks-env/migration-tanzu-to-eks/jlonq/configOverride.properties.merged \
   skills/eks-env/scripts/test/fixtures/jlonq/expected/configOverride.properties.merged
```

- [ ] **Step 2: Sanitize secrets in fixtures**

Replace real secret values with deterministic test values so fixtures are safe to commit. Edit the three jlonq files in place (use `Edit` tool, not `sed`):

In `tanzu-source/configOverride.properties` and `eks-current/configOverride.properties`, replace any `iserver.trustToken=Token...`, `identityToken.secretKey=...`, `trustStore.passphrase=...` with deterministic placeholders that follow the same shape:
- tanzu side: `iserver.trustToken=TokenAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA`, `identityToken.secretKey=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA`, `trustStore.passphrase=AAAAAAAAAAAAAAAAAAAA`
- eks-current side: `iserver.trustToken=TokenBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB`, `identityToken.secretKey=BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB`, `trustStore.passphrase=BBBBBBBBBBBBBBBBBBBB`

In `expected/configOverride.properties.merged`, replace the secrets with the **EKS** placeholder values (the merge preserves EKS secrets).

- [ ] **Step 3: Repeat sanitization for pkb3f**

```bash
mkdir -p skills/eks-env/scripts/test/fixtures/pkb3f/{tanzu-source,eks-current,expected}
cp output/eks-env/migration-tanzu-to-eks/pkb3f/tanzu-source/configOverride.properties \
   skills/eks-env/scripts/test/fixtures/pkb3f/tanzu-source/configOverride.properties
cp output/eks-env/migration-tanzu-to-eks/pkb3f/eks-current/configOverride.properties \
   skills/eks-env/scripts/test/fixtures/pkb3f/eks-current/configOverride.properties
cp output/eks-env/migration-tanzu-to-eks/pkb3f/configOverride.properties.merged \
   skills/eks-env/scripts/test/fixtures/pkb3f/expected/configOverride.properties.merged
```

Apply the same secret-sanitization to the pkb3f fixtures (same placeholder values — `Token...A` for tanzu, `Token...B` for eks).

- [ ] **Step 4: Verify fixtures look reasonable**

Run:
```bash
wc -l skills/eks-env/scripts/test/fixtures/{jlonq,pkb3f}/{tanzu-source,eks-current,expected}/configOverride.properties
grep -c "iserver.trustToken=Token" skills/eks-env/scripts/test/fixtures/jlonq/expected/configOverride.properties.merged
```
Expected: each file has reasonable line count (>30 lines for jlonq, >30 for pkb3f); the expected file has `Token...B` (the EKS-side placeholder).

- [ ] **Step 5: Commit**

```bash
git add skills/eks-env/scripts/test/fixtures/
git commit -m "test(eks-env): add sanitized configOverride fixtures from jlonq + pkb3f manual runs"
```

---

### Task 3: `migrate-config-merge.py` — failing test for basic substitution

**Files:**
- Create: `skills/eks-env/scripts/test/migrate_config_merge_test.py`

- [ ] **Step 1: Write the test file**

```python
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `python3 skills/eks-env/scripts/test/migrate_config_merge_test.py -v`
Expected: FAIL — script does not exist yet (FileNotFoundError or similar).

- [ ] **Step 3: Commit**

```bash
git add skills/eks-env/scripts/test/migrate_config_merge_test.py
git commit -m "test(eks-env): failing test for migrate-config-merge.py basic substitution"
```

---

### Task 4: `migrate-config-merge.py` — minimal implementation

**Files:**
- Create: `skills/eks-env/scripts/lib/migrate-config-merge.py`

- [ ] **Step 1: Implement the script**

```python
#!/usr/bin/env python3
"""Auto-merge tanzu configOverride.properties into the EKS shape.

Rules (in order):
  1. Start from tanzu source.
  2. Replace `mci-<alias>-dev-` -> `mstr-env-<eks-env-id>-`. Trailing `-`
     ensures public DNS (which uses `.`) is left alone.
  3. Force-overwrite EKS-side secrets from eks-current:
     iserver.trustToken, identityToken.secretKey, trustStore.passphrase.
     Missing on either side -> hard error.
  4. Size guard: merged < 0.5 * tanzu_size -> hard error.

Stdout: parseable summary used by the bash caller.
"""

from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

SECRET_KEYS = (
    "iserver.trustToken",
    "identityToken.secretKey",
    "trustStore.passphrase",
)


def parse_properties(text: str) -> dict[str, str]:
    """Parse a Java .properties-style file into a dict.

    Only used to extract specific keys (secrets). Preserves nothing else;
    the merge operates on the raw text so comments and ordering survive.
    """
    out: dict[str, str] = {}
    for line in text.splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("#"):
            continue
        if "=" not in line:
            continue
        key, _, value = line.partition("=")
        out[key.strip()] = value.rstrip()
    return out


def force_set_property(text: str, key: str, value: str) -> str:
    """Replace the first occurrence of `key=...` with `key=value`. Append if absent."""
    pattern = re.compile(rf"^{re.escape(key)}=.*$", re.MULTILINE)
    if pattern.search(text):
        return pattern.sub(f"{key}={value}", text, count=1)
    sep = "" if text.endswith("\n") else "\n"
    return f"{text}{sep}{key}={value}\n"


def merge(tanzu_text: str, eks_text: str, alias: str, eks_env_id: str) -> tuple[str, dict]:
    src_pattern = f"mci-{alias}-dev-"
    dst_pattern = f"mstr-env-{eks_env_id}-"
    substitutions = tanzu_text.count(src_pattern)
    merged = tanzu_text.replace(src_pattern, dst_pattern)

    eks_props = parse_properties(eks_text)
    secrets_preserved: list[str] = []
    for key in SECRET_KEYS:
        eks_value = eks_props.get(key)
        if eks_value is None:
            raise SystemExit(f"error: EKS-current is missing required secret '{key}'")
        merged = force_set_property(merged, key, eks_value)
        secrets_preserved.append(key)

    return merged, {"substitutions": substitutions, "secrets_preserved": secrets_preserved}


def detect_behavior_changes(eks_text: str, merged_text: str) -> list[str]:
    """Surface a small set of well-known sentinel keys whose values differ."""
    sentinels = (
        "cookie.att.sameSite",
        "oauth2.storage",
        "auth.modes.available",
        "allowAllOrigins",
        "oneTimeApiTokenAuthentication",
    )
    eks = parse_properties(eks_text)
    merged = parse_properties(merged_text)
    changes: list[str] = []
    for key in sentinels:
        if key in eks and key in merged and eks[key] != merged[key]:
            changes.append(f"{key}={eks[key]}->{merged[key]}")
    return changes


def main() -> int:
    p = argparse.ArgumentParser(description="Merge tanzu configOverride.properties into EKS shape.")
    p.add_argument("--tanzu-source", required=True, type=Path)
    p.add_argument("--eks-current", required=True, type=Path)
    p.add_argument("--alias", required=True)
    p.add_argument("--eks-env-id", required=True)
    p.add_argument("--out", required=True, type=Path)
    args = p.parse_args()

    tanzu_text = args.tanzu_source.read_text()
    eks_text = args.eks_current.read_text()
    tanzu_size = len(tanzu_text.encode())
    eks_size = len(eks_text.encode())

    merged_text, info = merge(tanzu_text, eks_text, args.alias, args.eks_env_id)
    merged_size = len(merged_text.encode())

    if merged_size < tanzu_size // 2:
        sys.stderr.write(
            f"error: merge produced suspiciously small file ({merged_size} B vs tanzu {tanzu_size} B)\n"
        )
        return 1

    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(merged_text)

    behavior_changes = detect_behavior_changes(eks_text, merged_text)

    print(f"substitutions: {info['substitutions']}")
    print(f"secrets_preserved: {','.join(info['secrets_preserved'])}")
    print(f"behavior_changes: {', '.join(behavior_changes) if behavior_changes else '(none)'}")
    print(f"tanzu_size: {tanzu_size}")
    print(f"merged_size: {merged_size}")
    print(f"eks_current_size: {eks_size}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
```

- [ ] **Step 2: Make it executable**

```bash
chmod +x skills/eks-env/scripts/lib/migrate-config-merge.py
```

- [ ] **Step 3: Run test to verify it passes**

Run: `python3 skills/eks-env/scripts/test/migrate_config_merge_test.py -v`
Expected: PASS — `test_replaces_internal_pod_hostname ... ok`.

- [ ] **Step 4: Commit**

```bash
git add skills/eks-env/scripts/lib/migrate-config-merge.py
git commit -m "feat(eks-env): migrate-config-merge.py — basic hostname substitution"
```

---

### Task 5: `migrate-config-merge.py` — remaining unit tests

**Files:**
- Modify: `skills/eks-env/scripts/test/migrate_config_merge_test.py` (add tests)

- [ ] **Step 1: Add the remaining tests**

Append to `migrate_config_merge_test.py` (before the `if __name__ == ...` block):

```python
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
```

- [ ] **Step 2: Run all tests**

Run: `python3 skills/eks-env/scripts/test/migrate_config_merge_test.py -v`
Expected: 5 tests run; 5 PASS.

- [ ] **Step 3: Commit**

```bash
git add skills/eks-env/scripts/test/migrate_config_merge_test.py
git commit -m "test(eks-env): add full coverage for migrate-config-merge.py"
```

---

### Task 6: Byte-identical parity test against jlonq + pkb3f manual runs

**Files:**
- Modify: `skills/eks-env/scripts/test/migrate_config_merge_test.py` (add parity test class)

- [ ] **Step 1: Add the parity test**

Append to `migrate_config_merge_test.py` (before `if __name__`):

```python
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
```

- [ ] **Step 2: Run the parity test**

Run: `python3 skills/eks-env/scripts/test/migrate_config_merge_test.py ParityWithManualRunTest -v`

Expected: BOTH PASS. If either fails, **do not** mutate the fixture; the merge logic has drifted from ground truth and must be fixed in `migrate-config-merge.py`.

If a fixture drifts because of secret-sanitization (e.g. the manual merged file still has the real EKS secret while the sanitized eks-current has the placeholder), regenerate `expected/configOverride.properties.merged` by running the merge script once with the sanitized inputs and inspecting the diff: it must differ from the manual file *only* in the three secret values. If anything else differs, that's a real regression.

- [ ] **Step 3: Commit**

```bash
git add skills/eks-env/scripts/test/migrate_config_merge_test.py
git commit -m "test(eks-env): byte-identical parity test for jlonq + pkb3f merges"
```

---

### Task 7: `migrate-discover.sh` — config resolver

**Files:**
- Create: `skills/eks-env/scripts/test/migrate_discover_test.sh`
- Create: `skills/eks-env/scripts/lib/migrate-discover.sh`

- [ ] **Step 1: Write the failing test**

Create `skills/eks-env/scripts/test/migrate_discover_test.sh`:

```bash
#!/usr/bin/env bash
# Unit tests for migrate-discover.sh.
# Tests the alias-config resolver in isolation. EKS env-id discovery (which
# requires kubectl) is tested via stubbing.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPTS="$(cd "$HERE/.." && pwd)"
LIB="$SCRIPTS/lib/migrate-discover.sh"
CONFIG="$SCRIPTS/migration-config.json"

pass=0
fail=0

assert_eq() {
  local got="$1" want="$2" name="$3"
  if [[ "$got" == "$want" ]]; then
    echo "PASS $name"
    pass=$((pass+1))
  else
    echo "FAIL $name: got='$got' want='$want'"
    fail=$((fail+1))
  fi
}

# 1. Known alias resolves to expected fields
out=$(MIGRATE_CONFIG_PATH="$CONFIG" bash "$LIB" config jlonq tanzu_context)
assert_eq "$out" "tkgs-cluster-b" "jlonq.tanzu_context"

out=$(MIGRATE_CONFIG_PATH="$CONFIG" bash "$LIB" config pkb3f tanzu_namespace)
assert_eq "$out" "mstr-env-mci-pkb3f-dev" "pkb3f.tanzu_namespace"

# 2. Unknown alias exits non-zero with a useful message
out=$(MIGRATE_CONFIG_PATH="$CONFIG" bash "$LIB" config nope tanzu_context 2>&1) && rc=0 || rc=$?
[[ $rc -ne 0 ]] && assert_eq "ok" "ok" "unknown alias exits non-zero" || assert_eq "ok" "fail" "unknown alias exits non-zero"
[[ "$out" == *"jlonq"* && "$out" == *"pkb3f"* ]] && assert_eq "ok" "ok" "unknown alias error lists valid aliases" || assert_eq "$out" "expected list" "unknown alias error lists valid aliases"

echo
echo "summary: $pass passed, $fail failed"
exit $fail
```

```bash
chmod +x skills/eks-env/scripts/test/migrate_discover_test.sh
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bash skills/eks-env/scripts/test/migrate_discover_test.sh`
Expected: FAIL — `migrate-discover.sh` does not exist.

- [ ] **Step 3: Implement migrate-discover.sh**

Create `skills/eks-env/scripts/lib/migrate-discover.sh`:

```bash
#!/usr/bin/env bash
# migrate-discover.sh — alias config lookup + runtime discovery helpers.
#
# Usage:
#   bash migrate-discover.sh config <alias> <field>
#       Print the value of <field> from migration-config.json for <alias>.
#       Fields: tanzu_context, tanzu_namespace, eks_kubeconfig, eks_namespace, dns
#
#   bash migrate-discover.sh eks_env_id <alias>
#       Print the EKS env-id (e.g. mstr-env-xyd9e) by listing pods in the
#       alias's EKS namespace and extracting the prefix of any pod whose
#       name matches `mstr-env-*-iserver-0`.
#
#   bash migrate-discover.sh tanzu_iserver_pod <alias>
#       Print the tanzu iserver pod name (e.g. mci-jlonq-dev-iserver-0).
#
#   bash migrate-discover.sh eks_iserver_pod <alias>
#       Print the EKS iserver pod name (e.g. mstr-env-xyd9e-iserver-0).
#
# Environment:
#   MIGRATE_CONFIG_PATH — overrides the default migration-config.json path
#                        (used by tests).

set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEFAULT_CONFIG="$(cd "$HERE/.." && pwd)/migration-config.json"
CONFIG_PATH="${MIGRATE_CONFIG_PATH:-$DEFAULT_CONFIG}"

die() { echo "error: $*" >&2; exit 1; }

list_aliases() {
  jq -r 'keys | join(", ")' "$CONFIG_PATH"
}

config_field() {
  local alias="$1" field="$2"
  if ! jq -e --arg a "$alias" 'has($a)' "$CONFIG_PATH" >/dev/null; then
    die "unknown alias '$alias'. Valid aliases: $(list_aliases)"
  fi
  local value
  value=$(jq -r --arg a "$alias" --arg f "$field" '.[$a][$f] // empty' "$CONFIG_PATH")
  if [[ -z "$value" ]]; then
    die "alias '$alias' has no field '$field' in $CONFIG_PATH"
  fi
  printf "%s" "$value"
}

discover_eks_env_id() {
  local alias="$1"
  local kcfg ns
  kcfg=$(config_field "$alias" eks_kubeconfig)
  ns=$(config_field "$alias" eks_namespace)
  local pod
  pod=$(kubectl --kubeconfig "$kcfg" -n "$ns" get pods -o name 2>/dev/null \
        | sed 's|^pod/||' \
        | grep -E '^mstr-env-[a-z0-9]+-iserver-0$' \
        | head -1)
  [[ -z "$pod" ]] && die "no mstr-env-*-iserver-0 pod found in EKS namespace $ns"
  printf "%s" "${pod%-iserver-0}"
}

tanzu_iserver_pod() {
  local alias="$1"
  printf "mci-%s-dev-iserver-0" "$alias"
}

eks_iserver_pod() {
  local alias="$1"
  local env_id
  env_id=$(discover_eks_env_id "$alias")
  printf "%s-iserver-0" "$env_id"
}

# Container names follow `<pod-name minus -0>` convention (jlonq+pkb3f confirmed).
tanzu_iserver_container() {
  local alias="$1"
  printf "mci-%s-dev-iserver" "$alias"
}

eks_iserver_container() {
  local alias="$1"
  local env_id
  env_id=$(discover_eks_env_id "$alias")
  printf "%s-iserver" "$env_id"
}

cmd="${1:-}"
case "$cmd" in
  config)               shift; config_field "$@" ;;
  eks_env_id)           shift; discover_eks_env_id "$@" ;;
  tanzu_iserver_pod)    shift; tanzu_iserver_pod "$@" ;;
  eks_iserver_pod)      shift; eks_iserver_pod "$@" ;;
  tanzu_iserver_container) shift; tanzu_iserver_container "$@" ;;
  eks_iserver_container)   shift; eks_iserver_container "$@" ;;
  list_aliases)         list_aliases ;;
  *) die "unknown command: $cmd" ;;
esac
```

- [ ] **Step 4: Run test to verify it passes**

Run: `bash skills/eks-env/scripts/test/migrate_discover_test.sh`
Expected: `summary: 4 passed, 0 failed`.

- [ ] **Step 5: Commit**

```bash
git add skills/eks-env/scripts/lib/migrate-discover.sh skills/eks-env/scripts/test/migrate_discover_test.sh
git commit -m "feat(eks-env): migrate-discover.sh — alias config + runtime discovery"
```

---

### Task 8: Stage record helpers (`migrate-stages.sh`)

**Files:**
- Create: `skills/eks-env/scripts/lib/migrate-stages.sh`

- [ ] **Step 1: Implement the helpers**

```bash
#!/usr/bin/env bash
# migrate-stages.sh — stage record helpers shared by the migration script.
#
# Usage: source this file. Sets $STAGES_TSV and exposes:
#   stages_init <output_dir>
#       Truncate $STAGES_TSV and write header.
#   begin_stage <phase_id> <name>
#       Record stage start. Returns the start timestamp on stdout.
#   end_stage <phase_id> <name> <start_ts> <status> <summary>
#       Append a completed row. <status> in {pass, fail, skipped}.
#   skip_stage <phase_id> <name> <reason>
#       Append a skipped row in one shot.

STAGES_TSV=""

stages_init() {
  local out_dir="$1"
  STAGES_TSV="$out_dir/.stages.tsv"
  mkdir -p "$out_dir"
  printf "phase_id\tname\tstatus\tstarted_at\tfinished_at\tduration_ms\tsummary\n" > "$STAGES_TSV"
}

_iso_now()    { date -u +"%Y-%m-%dT%H:%M:%SZ"; }
_epoch_ms()   { python3 -c 'import time; print(int(time.time()*1000))'; }

begin_stage() {
  local phase_id="$1" name="$2"
  echo "$(_iso_now) $(_epoch_ms)"
}

end_stage() {
  local phase_id="$1" name="$2" start_iso="$3" start_ms="$4" status="$5" summary="$6"
  local end_iso end_ms duration
  end_iso=$(_iso_now)
  end_ms=$(_epoch_ms)
  duration=$((end_ms - start_ms))
  # Strip tabs/newlines from summary so the TSV stays one row per stage.
  summary=$(printf "%s" "$summary" | tr '\t\n' '  ')
  printf "%s\t%s\t%s\t%s\t%s\t%d\t%s\n" \
    "$phase_id" "$name" "$status" "$start_iso" "$end_iso" "$duration" "$summary" \
    >> "$STAGES_TSV"
}

skip_stage() {
  local phase_id="$1" name="$2" reason="$3"
  local now
  now=$(_iso_now)
  reason=$(printf "%s" "$reason" | tr '\t\n' '  ')
  printf "%s\t%s\t%s\t%s\t%s\t%d\t%s\n" \
    "$phase_id" "$name" "skipped" "$now" "$now" 0 "$reason" \
    >> "$STAGES_TSV"
}
```

- [ ] **Step 2: Smoke-test the helper inline**

Run:
```bash
bash -c '
set -e
source skills/eks-env/scripts/lib/migrate-stages.sh
tmp=$(mktemp -d)
stages_init "$tmp"
read iso ms <<< "$(begin_stage 0 auth)"
sleep 0.05
end_stage 0 auth "$iso" "$ms" pass "ok"
skip_stage 6 smoke "DNS not cut over"
cat "$tmp/.stages.tsv"
'
```
Expected: 3 lines (header + 2 records). The `auth` row has `status=pass`, the `smoke` row has `status=skipped`.

- [ ] **Step 3: Commit**

```bash
git add skills/eks-env/scripts/lib/migrate-stages.sh
git commit -m "feat(eks-env): migrate-stages.sh stage record helpers"
```

---

### Task 9: `migrate-progress.sh` — render simplified `progress.md`

**Files:**
- Create: `skills/eks-env/scripts/test/migrate_progress_test.sh`
- Create: `skills/eks-env/scripts/lib/migrate-progress.sh`

- [ ] **Step 1: Write the failing test**

Create `skills/eks-env/scripts/test/migrate_progress_test.sh`:

```bash
#!/usr/bin/env bash
# Unit tests for migrate-progress.sh — renders progress.md from .stages.tsv.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPTS="$(cd "$HERE/.." && pwd)"
RENDERER="$SCRIPTS/lib/migrate-progress.sh"

pass=0
fail=0
assert_contains() {
  local file="$1" needle="$2" name="$3"
  if grep -qF "$needle" "$file"; then echo "PASS $name"; pass=$((pass+1));
  else echo "FAIL $name: '$needle' not in $file"; fail=$((fail+1)); fi
}

# 1. All-pass render
tmp=$(mktemp -d)
cat > "$tmp/.stages.tsv" <<'EOF'
phase_id	name	status	started_at	finished_at	duration_ms	summary
0	auth	pass	2026-04-27T13:42:01Z	2026-04-27T13:42:04Z	3000	tanzu reachable; EKS control plane verified
1	discovery	pass	2026-04-27T13:42:04Z	2026-04-27T13:42:09Z	5000	eks_env_id=mstr-env-xyd9e
2	pull-tanzu	pass	2026-04-27T13:42:09Z	2026-04-27T13:42:11Z	2000	configOverride.properties pulled (3437 B)
3	snapshot-eks	pass	2026-04-27T13:42:11Z	2026-04-27T13:42:13Z	2000	snapshot saved (2609 B)
4	merge	pass	2026-04-27T13:42:13Z	2026-04-27T13:42:14Z	1000	merged 3447 B; subs=3; secrets preserved
5	push-rollout	pass	2026-04-27T13:42:14Z	2026-04-27T13:43:16Z	62000	rollout completed
6	smoke	pass	2026-04-27T13:43:16Z	2026-04-27T13:43:25Z	9000	all 6 checks passed
EOF
cat > "$tmp/header.tsv" <<'EOF'
alias	mode	tanzu_context	tanzu_namespace	tanzu_iserver_pod	eks_namespace	eks_iserver_pod	dns	eks_env_id
jlonq	config-only	tkgs-cluster-b	mstr-env-mci-jlonq-dev	mci-jlonq-dev-iserver-0	env-o0glv9rywnajqv7i	mstr-env-xyd9e-iserver-0	mci-jlonq-dev.hypernow.microstrategy.com	mstr-env-xyd9e
EOF
bash "$RENDERER" "$tmp" > "$tmp/progress.md" 2>&1 || { echo "FAIL renderer crashed"; exit 1; }
assert_contains "$tmp/progress.md" "Result: ✅ PASS" "all-pass renders Result PASS"
assert_contains "$tmp/progress.md" "Phase 0 — auth" "all-pass includes phase 0"
assert_contains "$tmp/progress.md" "Phase 6 — smoke" "all-pass includes phase 6"
assert_contains "$tmp/progress.md" "mstr-env-xyd9e" "coordinates table populated"

# 2. Mid-fail render
tmp2=$(mktemp -d)
cat > "$tmp2/.stages.tsv" <<'EOF'
phase_id	name	status	started_at	finished_at	duration_ms	summary
0	auth	pass	2026-04-27T13:42:01Z	2026-04-27T13:42:04Z	3000	ok
1	discovery	pass	2026-04-27T13:42:04Z	2026-04-27T13:42:09Z	5000	ok
2	pull-tanzu	pass	2026-04-27T13:42:09Z	2026-04-27T13:42:11Z	2000	ok
3	snapshot-eks	pass	2026-04-27T13:42:11Z	2026-04-27T13:42:13Z	2000	ok
4	merge	pass	2026-04-27T13:42:13Z	2026-04-27T13:42:14Z	1000	ok
5	push-rollout	fail	2026-04-27T13:42:14Z	2026-04-27T13:43:16Z	62000	rollout timed out after 5m
EOF
cp "$tmp/header.tsv" "$tmp2/header.tsv"
bash "$RENDERER" "$tmp2" > "$tmp2/progress.md"
assert_contains "$tmp2/progress.md" "Result: ❌ FAIL @ Phase 5" "mid-fail header"
assert_contains "$tmp2/progress.md" "rollout timed out" "failure summary surfaced"
assert_contains "$tmp2/progress.md" "⏸ skipped (prior failure)" "phase 6 marked skipped"

echo
echo "summary: $pass passed, $fail failed"
exit $fail
```

```bash
chmod +x skills/eks-env/scripts/test/migrate_progress_test.sh
```

- [ ] **Step 2: Run test to verify it fails**

Run: `bash skills/eks-env/scripts/test/migrate_progress_test.sh`
Expected: FAIL — `migrate-progress.sh` not found.

- [ ] **Step 3: Implement the renderer**

Create `skills/eks-env/scripts/lib/migrate-progress.sh`:

```bash
#!/usr/bin/env bash
# migrate-progress.sh — render simplified progress.md from .stages.tsv.
#
# Usage: bash migrate-progress.sh <run_dir>
#   <run_dir> must contain .stages.tsv and header.tsv (single data row).
# Writes the rendered markdown to stdout.
set -uo pipefail

RUN_DIR="${1:?usage: migrate-progress.sh <run_dir>}"
STAGES="$RUN_DIR/.stages.tsv"
HEADER="$RUN_DIR/header.tsv"
[[ -f "$STAGES" ]] || { echo "no .stages.tsv at $STAGES" >&2; exit 1; }
[[ -f "$HEADER" ]] || { echo "no header.tsv at $HEADER" >&2; exit 1; }

# Read header row (single data line under the column-name line).
IFS=$'\t' read -r -a hcols < <(sed -n '1p' "$HEADER")
IFS=$'\t' read -r -a hvals < <(sed -n '2p' "$HEADER")
declare -A H
for ((i=0; i<${#hcols[@]}; i++)); do H[${hcols[$i]}]="${hvals[$i]}"; done

# Determine overall result: PASS if every row is pass; otherwise FAIL @ first failed phase.
overall="pass"
fail_phase=""
fail_summary=""
while IFS=$'\t' read -r phase_id name status started finished duration summary; do
  [[ "$phase_id" == "phase_id" ]] && continue
  if [[ "$status" == "fail" ]]; then
    overall="fail"
    fail_phase="$phase_id"
    fail_summary="$summary"
    break
  fi
done < "$STAGES"

# Find the first and last timestamps for the run window.
first_ts=$(awk -F'\t' 'NR==2 {print $4; exit}' "$STAGES")
last_ts=$(awk -F'\t' 'NR>1 {ts=$5} END {print ts}' "$STAGES")

# Header
alias_value="${H[alias]}"
mode_value="${H[mode]}"
echo "# Tanzu → EKS Migration · ${alias_value}"
echo
echo "Mode: ${mode_value} · Started: ${first_ts} · Finished: ${last_ts}"
if [[ "$overall" == "pass" ]]; then
  echo "Result: ✅ PASS"
else
  echo "Result: ❌ FAIL @ Phase ${fail_phase}"
fi
echo

# Coordinates
echo "## Coordinates"
echo
echo "| | Tanzu | EKS |"
echo "|---|---|---|"
echo "| Cluster   | ${H[tanzu_context]}                | https://10.16.34.50:6443 |"
echo "| Namespace | ${H[tanzu_namespace]}              | ${H[eks_namespace]}      |"
echo "| iServer   | ${H[tanzu_iserver_pod]}            | ${H[eks_iserver_pod]}    |"
echo "| DNS       | —                                  | ${H[dns]}                |"
echo

# Stages
echo "## Stages"
echo
seen_fail=0
while IFS=$'\t' read -r phase_id name status started finished duration summary; do
  [[ "$phase_id" == "phase_id" ]] && continue
  if [[ "$seen_fail" -eq 1 ]]; then continue; fi
  echo "### Phase ${phase_id} — ${name}"
  case "$status" in
    pass)    echo "✅ ${summary}" ;;
    fail)    echo "❌ ${summary}"; seen_fail=1 ;;
    skipped) echo "⏸ ${summary}" ;;
  esac
  echo
done < "$STAGES"

# If a failure happened, list remaining canonical phases as ⏸ skipped (prior failure).
if [[ "$overall" == "fail" ]]; then
  declare -a all_phases
  if [[ "$mode_value" == "full" ]]; then
    all_phases=(0 1 1a 1b 2 3 4 4a 4b 4c 5 5a 6)
  else
    all_phases=(0 1 2 3 4 5 6)
  fi
  declare -A done_set
  while IFS=$'\t' read -r phase_id _ _ _ _ _ _; do
    [[ "$phase_id" == "phase_id" ]] && continue
    done_set["$phase_id"]=1
  done < "$STAGES"
  for p in "${all_phases[@]}"; do
    if [[ -z "${done_set[$p]:-}" ]]; then
      echo "### Phase ${p}"
      echo "⏸ skipped (prior failure)"
      echo
    fi
  done
fi

# Artifacts
echo "## Artifacts"
echo
echo "- ${RUN_DIR}/migration.log"
echo "- ${RUN_DIR}/tanzu-source/configOverride.properties"
echo "- ${RUN_DIR}/eks-current/configOverride.properties"
echo "- ${RUN_DIR}/configOverride.properties.merged"
if [[ "$mode_value" == "full" ]]; then
  echo "- ${RUN_DIR}/manifest.tsv"
  echo "- ${RUN_DIR}/eks-backup-libweb-*.tar.gz"
fi
echo

# Rollback recipe
echo "## Rollback"
echo
cat <<EOF
\`\`\`bash
kubectl --kubeconfig "$(printf %s "${H[eks_namespace]}" | sed 's|.*|/Users/xuyin/Documents/Repository/eks/&.kubeconfig|')" \\
  -n "${H[eks_namespace]}" exec -i "${H[eks_iserver_pod]}" -c "${H[eks_iserver_pod]%-0}" -- \\
  sh -c 'base64 -d > /opt/mstr/ContainerState/library/webapps/library-wa-default/WEB-INF/classes/config/configOverride.properties' \\
  < ${RUN_DIR}/eks-current/configOverride.properties.b64
kubectl --kubeconfig "/Users/xuyin/Documents/Repository/eks/${H[eks_namespace]}.kubeconfig" \\
  -n "${H[eks_namespace]}" rollout restart deployment/${H[eks_env_id]}-library
\`\`\`
EOF
```

- [ ] **Step 4: Run test to verify it passes**

Run: `bash skills/eks-env/scripts/test/migrate_progress_test.sh`
Expected: `summary: 7 passed, 0 failed`.

- [ ] **Step 5: Commit**

```bash
git add skills/eks-env/scripts/lib/migrate-progress.sh skills/eks-env/scripts/test/migrate_progress_test.sh
git commit -m "feat(eks-env): migrate-progress.sh — render simplified progress.md"
```

---

### Task 10: `migrate-from-tanzu.sh` — skeleton, arg parsing, Phase 0 (auth)

**Files:**
- Create: `skills/eks-env/scripts/migrate-from-tanzu.sh`

- [ ] **Step 1: Implement the skeleton**

```bash
#!/usr/bin/env bash
# migrate-from-tanzu.sh — Tanzu TKGS -> EKS Anywhere migration for MstrEnvironment.
#
# Default mode: config-only — just configOverride.properties auto-merge,
# Library rollout restart, and smoke validation.
#
# Full mode: --mode full — config-only steps plus volumeMount audit, EKS
# backup, 22-entry manifest pull/push, web-rename, host-specific diff, and
# biweb rollout.
#
# Usage:
#   migrate-from-tanzu.sh <alias> [--mode config-only|full] [--yes] [--dry-run]
#                                 [--include-images-plugins]

set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LIB="$HERE/lib"
DISCOVER="$LIB/migrate-discover.sh"
MERGE="$LIB/migrate-config-merge.py"
PROGRESS="$LIB/migrate-progress.sh"
# shellcheck source=lib/migrate-stages.sh
source "$LIB/migrate-stages.sh"

# ---------- arg parsing ----------
ALIAS=""
MODE="config-only"
YES=0
DRY_RUN=0
INCLUDE_IMAGES_PLUGINS=0

usage() {
  cat <<'EOF'
migrate-from-tanzu.sh <alias> [options]

Options:
  --mode config-only|full        Migration scope (default: config-only)
  --yes                          Skip y/N prompts (still snapshots EKS-current)
  --dry-run                      Pull + merge to disk; do not push or restart
  --include-images-plugins       (full mode only) include images/plugins entries
  -h | --help                    Show this help
EOF
}

while (($#)); do
  case "$1" in
    --mode) MODE="${2:-}"; shift 2;;
    --yes) YES=1; shift;;
    --dry-run) DRY_RUN=1; shift;;
    --include-images-plugins) INCLUDE_IMAGES_PLUGINS=1; shift;;
    -h|--help) usage; exit 0;;
    --*) echo "unknown flag: $1" >&2; usage; exit 2;;
    *)
      if [[ -z "$ALIAS" ]]; then ALIAS="$1"; shift
      else echo "unexpected positional arg: $1" >&2; exit 2
      fi;;
  esac
done

[[ -n "$ALIAS" ]] || { usage; exit 2; }
[[ "$MODE" == "config-only" || "$MODE" == "full" ]] || { echo "invalid --mode: $MODE" >&2; exit 2; }

# ---------- output dir ----------
REPO_ROOT="$(git -C "$HERE" rev-parse --show-toplevel 2>/dev/null || cd "$HERE/../../.." && pwd)"
RUN_DIR="$REPO_ROOT/output/eks-env/migration-tanzu-to-eks/$ALIAS"
mkdir -p "$RUN_DIR/tanzu-source" "$RUN_DIR/eks-current"
LOG="$RUN_DIR/migration.log"
: > "$LOG"
stages_init "$RUN_DIR"

log() { echo "[$(date +%H:%M:%S)] $*" | tee -a "$LOG"; }
fail_run() {
  log "FATAL: $*"
  emit_progress
  exit 1
}

# Persist coordinates into header.tsv up-front; eks_env_id back-filled after Phase 1.
TANZU_CTX=$(bash "$DISCOVER" config "$ALIAS" tanzu_context) || fail_run "alias not found"
TANZU_NS=$(bash "$DISCOVER" config "$ALIAS" tanzu_namespace)
EKS_KCFG=$(bash "$DISCOVER" config "$ALIAS" eks_kubeconfig)
EKS_NS=$(bash "$DISCOVER" config "$ALIAS" eks_namespace)
DNS=$(bash "$DISCOVER" config "$ALIAS" dns)
TANZU_POD=$(bash "$DISCOVER" tanzu_iserver_pod "$ALIAS")
TANZU_CTR=$(bash "$DISCOVER" tanzu_iserver_container "$ALIAS")
EKS_ENV_ID=""   # filled in by Phase 1
EKS_POD=""
EKS_CTR=""

write_header() {
  cat > "$RUN_DIR/header.tsv" <<EOF
alias	mode	tanzu_context	tanzu_namespace	tanzu_iserver_pod	eks_namespace	eks_iserver_pod	dns	eks_env_id
$ALIAS	$MODE	$TANZU_CTX	$TANZU_NS	$TANZU_POD	$EKS_NS	$EKS_POD	$DNS	$EKS_ENV_ID
EOF
}
write_header

emit_progress() {
  write_header
  bash "$PROGRESS" "$RUN_DIR" > "$RUN_DIR/progress.md"
  log "wrote $RUN_DIR/progress.md"
}

# ---------- Phase 0 — auth & cluster sanity ----------
phase_0_auth() {
  read iso ms <<< "$(begin_stage 0 auth)"
  log "=== Phase 0 — auth & cluster sanity ==="
  if ! kubectl --context "$TANZU_CTX" get ns >/dev/null 2>&1; then
    end_stage 0 auth "$iso" "$ms" fail "tanzu context $TANZU_CTX not reachable"
    fail_run "tanzu context $TANZU_CTX not reachable — run 'login_auto' first?"
  fi
  local cluster
  cluster=$(kubectl --kubeconfig "$EKS_KCFG" cluster-info 2>&1 | head -1 || true)
  if [[ "$cluster" != *"10.16.34.50:6443"* ]]; then
    end_stage 0 auth "$iso" "$ms" fail "EKS control plane not 10.16.34.50:6443: $cluster"
    fail_run "EKS kubeconfig not pointing at 10.16.34.50:6443 — fix context"
  fi
  end_stage 0 auth "$iso" "$ms" pass "tanzu reachable; EKS control plane verified"
}

phase_0_auth
log "Phase 0 done; further phases not yet implemented in this scaffold"
emit_progress
```

```bash
chmod +x skills/eks-env/scripts/migrate-from-tanzu.sh
```

- [ ] **Step 2: Run --help to smoke the parser**

Run: `bash skills/eks-env/scripts/migrate-from-tanzu.sh --help`
Expected: usage block, exit 0.

- [ ] **Step 3: Run with unknown alias to confirm fail-fast**

Run: `bash skills/eks-env/scripts/migrate-from-tanzu.sh nope 2>&1 | head -5`
Expected: error mentions valid aliases (`jlonq`, `pkb3f`); exit non-zero.

- [ ] **Step 4: Commit**

```bash
git add skills/eks-env/scripts/migrate-from-tanzu.sh
git commit -m "feat(eks-env): migrate-from-tanzu.sh skeleton + Phase 0"
```

---

### Task 11: Phase 1 (discovery) wired into the main script

**Files:**
- Modify: `skills/eks-env/scripts/migrate-from-tanzu.sh`

- [ ] **Step 1: Add Phase 1 between Phase 0 and the final emit_progress**

Replace the trailing block (`phase_0_auth; log "...not yet implemented..."; emit_progress`) with:

```bash
# ---------- Phase 1 — discovery ----------
phase_1_discovery() {
  read iso ms <<< "$(begin_stage 1 discovery)"
  log "=== Phase 1 — discovery ==="
  if ! EKS_ENV_ID=$(bash "$DISCOVER" eks_env_id "$ALIAS" 2>>"$LOG"); then
    end_stage 1 discovery "$iso" "$ms" fail "could not derive EKS env-id"
    fail_run "Phase 1 failed — see $LOG"
  fi
  EKS_POD="${EKS_ENV_ID}-iserver-0"
  EKS_CTR="${EKS_ENV_ID}-iserver"
  log "tanzu iserver: $TANZU_POD / container $TANZU_CTR"
  log "eks   iserver: $EKS_POD / container $EKS_CTR"
  end_stage 1 discovery "$iso" "$ms" pass "eks_env_id=$EKS_ENV_ID; library_deployment=${EKS_ENV_ID}-library"
  write_header   # back-fill eks_iserver_pod + eks_env_id
}

phase_0_auth
phase_1_discovery
log "Phases 0–1 done; further phases not yet implemented in this scaffold"
emit_progress
```

- [ ] **Step 2: Smoke the change against jlonq (requires real cluster auth)**

If you have tanzu + EKS auth in your shell, run:
```bash
bash skills/eks-env/scripts/migrate-from-tanzu.sh jlonq
cat output/eks-env/migration-tanzu-to-eks/jlonq/progress.md
```
Expected: `Result: ❌ FAIL @ Phase 2` (because Phase 2 isn't wired yet, but Phases 0 and 1 should both show `✅`).

If you don't have cluster access, skip this manual smoke and move on — the integration test in Task 16 will exercise it via stubbed kubectl.

- [ ] **Step 3: Commit**

```bash
git add skills/eks-env/scripts/migrate-from-tanzu.sh
git commit -m "feat(eks-env): migrate-from-tanzu.sh — wire Phase 1 discovery"
```

---

### Task 12: Phases 2–4 (pull tanzu / snapshot EKS / merge with prompt)

**Files:**
- Modify: `skills/eks-env/scripts/migrate-from-tanzu.sh`

- [ ] **Step 1: Add the three phases**

Insert these functions before the runtime block (`phase_0_auth ...`):

```bash
TANZU_CONFIG_PATH="/opt/mstr/ContainerState/library/config/configOverride.properties"
EKS_CONFIG_PATH="/opt/mstr/ContainerState/library/webapps/library-wa-default/WEB-INF/classes/config/configOverride.properties"

tanzu_exec() { kubectl --context "$TANZU_CTX" -n "$TANZU_NS" exec "$TANZU_POD" -c "$TANZU_CTR" -- "$@"; }
eks_exec()   { kubectl --kubeconfig "$EKS_KCFG" -n "$EKS_NS" exec    "$EKS_POD"   -c "$EKS_CTR"   -- "$@"; }

# ---------- Phase 2 — pull tanzu source ----------
phase_2_pull_tanzu() {
  read iso ms <<< "$(begin_stage 2 pull-tanzu)"
  log "=== Phase 2 — pull tanzu configOverride.properties ==="
  if ! tanzu_exec cat "$TANZU_CONFIG_PATH" > "$RUN_DIR/tanzu-source/configOverride.properties" 2>>"$LOG"; then
    end_stage 2 pull-tanzu "$iso" "$ms" fail "tanzu cat failed"
    fail_run "could not pull tanzu configOverride"
  fi
  local sz
  sz=$(wc -c < "$RUN_DIR/tanzu-source/configOverride.properties")
  end_stage 2 pull-tanzu "$iso" "$ms" pass "configOverride.properties pulled (${sz} B)"
}

# ---------- Phase 3 — snapshot EKS-current ----------
phase_3_snapshot_eks() {
  read iso ms <<< "$(begin_stage 3 snapshot-eks)"
  log "=== Phase 3 — snapshot EKS-current configOverride.properties ==="
  if ! eks_exec cat "$EKS_CONFIG_PATH" > "$RUN_DIR/eks-current/configOverride.properties" 2>>"$LOG"; then
    end_stage 3 snapshot-eks "$iso" "$ms" fail "eks cat failed"
    fail_run "could not snapshot EKS configOverride"
  fi
  base64 < "$RUN_DIR/eks-current/configOverride.properties" > "$RUN_DIR/eks-current/configOverride.properties.b64"
  local sz
  sz=$(wc -c < "$RUN_DIR/eks-current/configOverride.properties")
  end_stage 3 snapshot-eks "$iso" "$ms" pass "snapshot saved (${sz} B); rollback ready"
}

# ---------- Phase 4 — auto-merge ----------
phase_4_merge() {
  read iso ms <<< "$(begin_stage 4 merge)"
  log "=== Phase 4 — auto-merge ==="
  local merged="$RUN_DIR/configOverride.properties.merged"
  local summary
  if ! summary=$(python3 "$MERGE" \
       --tanzu-source "$RUN_DIR/tanzu-source/configOverride.properties" \
       --eks-current "$RUN_DIR/eks-current/configOverride.properties" \
       --alias "$ALIAS" \
       --eks-env-id "$EKS_ENV_ID" \
       --out "$merged" 2>>"$LOG"); then
    end_stage 4 merge "$iso" "$ms" fail "merge script exited non-zero"
    fail_run "merge failed — see $LOG"
  fi
  echo "$summary" | tee -a "$LOG"

  local subs secrets behavior
  subs=$(echo "$summary" | sed -n 's/^substitutions: //p')
  secrets=$(echo "$summary" | sed -n 's/^secrets_preserved: //p')
  behavior=$(echo "$summary" | sed -n 's/^behavior_changes: //p')

  log "Unified diff (eks-current → merged):"
  diff -u "$RUN_DIR/eks-current/configOverride.properties" "$merged" | tee "$RUN_DIR/eks-current/diff.txt" | head -80 || true

  if [[ $DRY_RUN -eq 1 ]]; then
    end_stage 4 merge "$iso" "$ms" pass "DRY RUN — merged file written, no push"
    return
  fi

  if [[ $YES -eq 0 ]]; then
    read -r -p "Apply merged config to EKS Library? [y/N] " ans
    if [[ "$ans" != "y" && "$ans" != "Y" ]]; then
      end_stage 4 merge "$iso" "$ms" skipped "operator declined apply"
      fail_run "operator aborted at Phase 4"
    fi
    local approved="y"
  else
    local approved="auto (--yes)"
  fi

  end_stage 4 merge "$iso" "$ms" pass "subs=$subs; preserved=$secrets; behavior_changes=[$behavior]; approved=$approved"
}
```

Update the runtime block at the end:

```bash
phase_0_auth
phase_1_discovery
phase_2_pull_tanzu
phase_3_snapshot_eks
phase_4_merge
log "Phases 0–4 done; Phase 5 (push+rollout) and Phase 6 (smoke) not yet wired"
emit_progress
```

- [ ] **Step 2: Smoke with --dry-run if you have cluster auth**

Run:
```bash
bash skills/eks-env/scripts/migrate-from-tanzu.sh jlonq --dry-run
diff output/eks-env/migration-tanzu-to-eks/jlonq/configOverride.properties.merged \
     skills/eks-env/scripts/test/fixtures/jlonq/expected/configOverride.properties.merged
```
Expected: dry-run completes without prompts; merged output diffs only in the **un-sanitized** secret values (the live EKS will provide a real trustToken vs the fixture's `Token...B`). All non-secret content must match byte-for-byte.

If you don't have cluster access, skip the smoke — Task 16 covers a fully-stubbed integration test.

- [ ] **Step 3: Commit**

```bash
git add skills/eks-env/scripts/migrate-from-tanzu.sh
git commit -m "feat(eks-env): migrate-from-tanzu.sh — Phases 2-4 (pull/snapshot/merge)"
```

---

### Task 13: Phase 5 (push + rollout)

**Files:**
- Modify: `skills/eks-env/scripts/migrate-from-tanzu.sh`

- [ ] **Step 1: Add Phase 5**

Insert this function above the runtime block:

```bash
# ---------- Phase 5 — push merged file + rollout restart ----------
phase_5_push_rollout() {
  read iso ms <<< "$(begin_stage 5 push-rollout)"
  log "=== Phase 5 — push merged configOverride + rollout Library ==="
  local merged="$RUN_DIR/configOverride.properties.merged"
  local sz
  sz=$(wc -c < "$merged")

  # Push via base64-pipe (handles binary-safe encoding through kubectl exec)
  if ! base64 < "$merged" | kubectl --kubeconfig "$EKS_KCFG" -n "$EKS_NS" exec -i "$EKS_POD" -c "$EKS_CTR" -- \
       sh -c "base64 -d > '$EKS_CONFIG_PATH'" 2>>"$LOG"; then
    end_stage 5 push-rollout "$iso" "$ms" fail "push failed (base64 stdin)"
    fail_run "push failed — see $LOG"
  fi

  # Verify on-pod size matches what we sent
  local on_pod
  on_pod=$(eks_exec stat -c%s "$EKS_CONFIG_PATH" 2>>"$LOG" || echo "?")
  if [[ "$on_pod" != "$sz" ]]; then
    end_stage 5 push-rollout "$iso" "$ms" fail "post-push size mismatch (sent=$sz, on-pod=$on_pod)"
    fail_run "size mismatch after push — manual restore from eks-current/ may be needed"
  fi

  log "Triggering rollout restart deployment/${EKS_ENV_ID}-library"
  if ! kubectl --kubeconfig "$EKS_KCFG" -n "$EKS_NS" rollout restart "deployment/${EKS_ENV_ID}-library" >>"$LOG" 2>&1; then
    end_stage 5 push-rollout "$iso" "$ms" fail "rollout restart command failed"
    fail_run "rollout restart failed"
  fi
  if ! kubectl --kubeconfig "$EKS_KCFG" -n "$EKS_NS" rollout status "deployment/${EKS_ENV_ID}-library" --timeout=5m >>"$LOG" 2>&1; then
    end_stage 5 push-rollout "$iso" "$ms" fail "rollout did not reach Ready within 5m"
    fail_run "rollout status timed out"
  fi

  end_stage 5 push-rollout "$iso" "$ms" pass "pushed (${sz} B verified on-pod); rollout completed"
}
```

Update the runtime block:

```bash
phase_0_auth
phase_1_discovery
phase_2_pull_tanzu
phase_3_snapshot_eks
phase_4_merge
[[ $DRY_RUN -eq 0 ]] && phase_5_push_rollout
log "Phases 0–5 done; Phase 6 (smoke) not yet wired"
emit_progress
```

- [ ] **Step 2: Commit**

```bash
git add skills/eks-env/scripts/migrate-from-tanzu.sh
git commit -m "feat(eks-env): migrate-from-tanzu.sh — Phase 5 push + rollout"
```

---

### Task 14: Phase 6 (smoke)

**Files:**
- Modify: `skills/eks-env/scripts/migrate-from-tanzu.sh`

- [ ] **Step 1: Add Phase 6**

```bash
# ---------- Phase 6 — smoke validation ----------
phase_6_smoke() {
  read iso ms <<< "$(begin_stage 6 smoke)"
  log "=== Phase 6 — smoke validation ==="
  local fails=0 results=()

  # 1. DNS
  local dns_ip
  dns_ip=$(getent hosts "$DNS" 2>/dev/null | awk '{print $1; exit}')
  [[ -z "$dns_ip" ]] && dns_ip=$(dscacheutil -q host -a name "$DNS" 2>/dev/null | awk '/ip_address/ {print $2; exit}')
  if [[ "$dns_ip" =~ ^10\.16\.34\.(11|12|13|14|15)$ ]]; then
    results+=("DNS → $dns_ip ✅")
  else
    results+=("DNS → ${dns_ip:-unresolved} ❌"); fails=$((fails+1))
  fi

  # 2. GET /MicroStrategyLibrary/
  local lib_code
  lib_code=$(curl -s -o /dev/null -w "%{http_code}" "https://${DNS}/MicroStrategyLibrary/" -k --max-time 10 -L || echo "000")
  [[ "$lib_code" == "200" || "$lib_code" == "303" ]] \
      && results+=("GET /MicroStrategyLibrary/ → $lib_code ✅") \
      || { results+=("GET /MicroStrategyLibrary/ → $lib_code ❌"); fails=$((fails+1)); }

  # 3. GET /MicroStrategyLibrary/api/sessions  (expect 401)
  local api_code
  api_code=$(curl -s -o /dev/null -w "%{http_code}" "https://${DNS}/MicroStrategyLibrary/api/sessions" -k --max-time 10 || echo "000")
  [[ "$api_code" == "401" ]] \
      && results+=("GET /api/sessions → 401 ✅") \
      || { results+=("GET /api/sessions → $api_code ❌"); fails=$((fails+1)); }

  # 4. On-pod file + sentinel keys
  local on_pod_size sentinels=("iserver.default.hostname=${EKS_ENV_ID}-iserver-0" "auth.modes.available=" "cookie.att.sameSite=NONE")
  on_pod_size=$(eks_exec stat -c%s "$EKS_CONFIG_PATH" 2>>"$LOG" || echo "0")
  local missing=""
  for k in "${sentinels[@]}"; do
    eks_exec grep -qF "$k" "$EKS_CONFIG_PATH" 2>>"$LOG" || missing="$missing $k"
  done
  if [[ -z "$missing" && "$on_pod_size" -gt 100 ]]; then
    results+=("on-pod size $on_pod_size B + sentinel keys present ✅")
  else
    results+=("on-pod check FAIL (missing:$missing, size=$on_pod_size) ❌"); fails=$((fails+1))
  fi

  # 5. Library log scan
  local lib_pod
  lib_pod=$(kubectl --kubeconfig "$EKS_KCFG" -n "$EKS_NS" get pods -o name 2>>"$LOG" \
            | sed 's|^pod/||' | grep -E "^${EKS_ENV_ID}-library-" | head -1)
  if [[ -n "$lib_pod" ]]; then
    if kubectl --kubeconfig "$EKS_KCFG" -n "$EKS_NS" logs --tail=50 "$lib_pod" 2>>"$LOG" \
         | grep -E -i 'error|exception|fatal' > "$RUN_DIR/library-errors.txt"; then
      results+=("Library log scan ❌ (see library-errors.txt)"); fails=$((fails+1))
    else
      results+=("Library log scan ✅ (no errors in last 50 lines)")
      rm -f "$RUN_DIR/library-errors.txt"
    fi
  else
    results+=("Library log scan ❌ (no pod found)"); fails=$((fails+1))
  fi

  # 6. Set-Cookie SameSite=None
  if curl -s -I "https://${DNS}/MicroStrategyLibrary/" -k --max-time 10 -L 2>>"$LOG" \
       | grep -i 'Set-Cookie' | grep -qi 'SameSite=None'; then
    results+=("Set-Cookie SameSite=None ✅")
  else
    results+=("Set-Cookie SameSite=None ❌"); fails=$((fails+1))
  fi

  printf '%s\n' "${results[@]}" > "$RUN_DIR/smoke.txt"

  if [[ $fails -eq 0 ]]; then
    end_stage 6 smoke "$iso" "$ms" pass "all 6 checks passed"
  else
    end_stage 6 smoke "$iso" "$ms" fail "$fails of 6 smoke checks failed (see smoke.txt)"
    emit_progress
    exit 1
  fi
}
```

Update the runtime block to call `phase_6_smoke` after Phase 5:

```bash
phase_0_auth
phase_1_discovery
phase_2_pull_tanzu
phase_3_snapshot_eks
phase_4_merge
[[ $DRY_RUN -eq 0 ]] && phase_5_push_rollout
[[ $DRY_RUN -eq 0 ]] && phase_6_smoke
log "config-only run complete"
emit_progress
```

- [ ] **Step 2: Commit**

```bash
git add skills/eks-env/scripts/migrate-from-tanzu.sh
git commit -m "feat(eks-env): migrate-from-tanzu.sh — Phase 6 smoke validation"
```

---

### Task 15: Subprocess integration test (kubectl stubbed)

**Files:**
- Create: `skills/eks-env/scripts/test/migrate_from_tanzu_test.sh`

- [ ] **Step 1: Write the test**

```bash
#!/usr/bin/env bash
# Integration smoke test for migrate-from-tanzu.sh.
# Stubs kubectl so the test runs without real clusters and asserts:
#   1. --help works and exits 0
#   2. unknown alias errors out
#   3. --dry-run completes Phases 0..4 without invoking 'kubectl exec -i'
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPTS="$(cd "$HERE/.." && pwd)"
ENTRY="$SCRIPTS/migrate-from-tanzu.sh"
REPO_ROOT="$(cd "$HERE/../../../.." && pwd)"

pass=0
fail=0
note() { echo "$1"; if [[ "$1" == PASS* ]]; then pass=$((pass+1)); else fail=$((fail+1)); fi; }

# Test 1: --help exits 0
if "$ENTRY" --help >/dev/null 2>&1; then note "PASS --help exits 0"; else note "FAIL --help"; fi

# Test 2: unknown alias errors out
if "$ENTRY" nope >/dev/null 2>&1; then note "FAIL unknown alias should error"; else note "PASS unknown alias errors out"; fi

# Test 3: --dry-run with stubbed kubectl
STUB_DIR=$(mktemp -d)
LOG_FILE="$STUB_DIR/kubectl-calls.log"
cat > "$STUB_DIR/kubectl" <<EOF
#!/usr/bin/env bash
echo "\$@" >> "$LOG_FILE"
case "\$*" in
  *"cluster-info"*)               echo "Kubernetes control plane is running at https://10.16.34.50:6443"; exit 0;;
  *"--context"*"get ns"*)         echo "namespace1"; exit 0;;
  *"get pods -o name"*)           echo "pod/mstr-env-xyd9e-iserver-0"; echo "pod/mstr-env-xyd9e-library-12345-abc"; exit 0;;
  *"exec"*"cat"*"library/config/configOverride.properties")
                                  cat "$SCRIPTS/test/fixtures/jlonq/tanzu-source/configOverride.properties"; exit 0;;
  *"exec"*"cat"*"library-wa-default"*)
                                  cat "$SCRIPTS/test/fixtures/jlonq/eks-current/configOverride.properties"; exit 0;;
  *"exec -i"*)                    echo "STUB-FORBIDDEN: exec -i should not run in --dry-run" >&2; exit 99;;
  *)                              exit 0;;
esac
EOF
chmod +x "$STUB_DIR/kubectl"

PATH="$STUB_DIR:$PATH" "$ENTRY" jlonq --dry-run --yes >/dev/null 2>"$STUB_DIR/run.err" || {
  echo "--- run.err ---"; cat "$STUB_DIR/run.err"
  note "FAIL --dry-run exited non-zero"
  exit 1
}

# Assert Phases 0..4 all recorded as pass
TSV="$REPO_ROOT/output/eks-env/migration-tanzu-to-eks/jlonq/.stages.tsv"
for ph in 0 1 2 3 4; do
  status=$(awk -F'\t' -v p="$ph" '$1==p {print $3; exit}' "$TSV")
  if [[ "$status" == "pass" ]]; then note "PASS phase $ph recorded as pass"; else note "FAIL phase $ph status=$status"; fi
done

# Assert no `exec -i` was invoked
if grep -q "exec -i" "$LOG_FILE"; then
  echo "--- kubectl calls ---"; grep "exec -i" "$LOG_FILE"
  note "FAIL exec -i should be skipped in --dry-run"
else
  note "PASS no exec -i in --dry-run"
fi

# Assert merged file exists
if [[ -f "$REPO_ROOT/output/eks-env/migration-tanzu-to-eks/jlonq/configOverride.properties.merged" ]]; then
  note "PASS merged file written"
else
  note "FAIL merged file missing"
fi

# Cleanup
rm -rf "$STUB_DIR"
rm -rf "$REPO_ROOT/output/eks-env/migration-tanzu-to-eks/jlonq"

echo
echo "summary: $pass passed, $fail failed"
exit $fail
```

```bash
chmod +x skills/eks-env/scripts/test/migrate_from_tanzu_test.sh
```

- [ ] **Step 2: Run the test**

Run: `bash skills/eks-env/scripts/test/migrate_from_tanzu_test.sh`
Expected: all assertions PASS; `summary: 9 passed, 0 failed`.

- [ ] **Step 3: Commit**

```bash
git add skills/eks-env/scripts/test/migrate_from_tanzu_test.sh
git commit -m "test(eks-env): integration test for migrate-from-tanzu.sh dry-run"
```

---

### Task 16: `migrate-full.sh` — full-mode stages (1a, 1b, 4a, 4b, 4c, 5a)

**Files:**
- Create: `skills/eks-env/scripts/lib/migrate-full.sh`
- Create: `skills/eks-env/scripts/manifest-canonical.tsv` (canonical 22-entry list — manifest minus configOverride and the 4 large-skipped entries; sourced from `output/eks-env/migration-tanzu-to-eks/pkb3f/manifest.tsv`)
- Modify: `skills/eks-env/scripts/migrate-from-tanzu.sh`

- [ ] **Step 1: Create the canonical manifest**

```bash
mkdir -p skills/eks-env/scripts
# Strip configOverride and large-skip entries from pkb3f manifest.tsv.
{
  head -1 output/eks-env/migration-tanzu-to-eks/pkb3f/manifest.tsv
  tail -n +2 output/eks-env/migration-tanzu-to-eks/pkb3f/manifest.tsv \
    | grep -v 'configOverride.properties' \
    | grep -v 'images/library' \
    | grep -v 'images/web' \
    | grep -v 'plugins/library' \
    | grep -v 'plugins/web'
} > skills/eks-env/scripts/manifest-canonical.tsv
```

Verify:
```bash
wc -l skills/eks-env/scripts/manifest-canonical.tsv  # should be ~24 lines (1 header + ~23 entries)
```

- [ ] **Step 2: Implement `migrate-full.sh`**

```bash
#!/usr/bin/env bash
# migrate-full.sh — full-mode-only stages for migrate-from-tanzu.sh.
# Sourced by migrate-from-tanzu.sh; does not run standalone.
# Expects vars: TANZU_CTX, TANZU_NS, TANZU_POD, TANZU_CTR,
#               EKS_KCFG, EKS_NS, EKS_POD, EKS_CTR, EKS_ENV_ID,
#               RUN_DIR, LOG, ALIAS, INCLUDE_IMAGES_PLUGINS

PV_ROOT="/opt/mstr/ContainerState"
SCRATCH_REMOTE="/tmp/mig-${ALIAS}-$$"

# ---------- Phase 1a — volumeMount audit ----------
phase_1a_volume_audit() {
  read iso ms <<< "$(begin_stage 1a volume-audit)"
  log "=== Phase 1a — volumeMount audit ==="
  local lib_dep="${EKS_ENV_ID}-library"
  local biweb_dep="${EKS_ENV_ID}-biweb"
  kubectl --context "$TANZU_CTX" -n "$TANZU_NS" get deploy 2>>"$LOG" \
    | grep -E '(library|biweb)' >> "$RUN_DIR/volume-audit.txt" 2>&1 || true
  kubectl --kubeconfig "$EKS_KCFG" -n "$EKS_NS" get deploy "$lib_dep" "$biweb_dep" -o jsonpath='{.items[*].spec.template.spec.containers[*].volumeMounts}' >> "$RUN_DIR/volume-audit.txt" 2>&1 || true
  end_stage 1a volume-audit "$iso" "$ms" pass "audit recorded → volume-audit.txt"
}

# ---------- Phase 1b — EKS backup ----------
phase_1b_eks_backup() {
  read iso ms <<< "$(begin_stage 1b eks-backup)"
  log "=== Phase 1b — EKS backup ==="
  local ts; ts=$(date -u +%Y%m%d-%H%M%S)
  local tarball="$RUN_DIR/eks-backup-libweb-${ts}.tar.gz"
  if ! eks_exec sh -c "cd $PV_ROOT && tar --exclude='library/images' --exclude='library/plugins' --exclude='web/images' --exclude='web/plugins' --exclude='*/logs/*' -czf - library web" \
       > "$tarball" 2>>"$LOG"; then
    end_stage 1b eks-backup "$iso" "$ms" fail "tar pipe failed"
    fail_run "EKS backup failed"
  fi
  if ! tar -tzf "$tarball" >/dev/null 2>&1; then
    end_stage 1b eks-backup "$iso" "$ms" fail "tarball corrupt"
    fail_run "EKS backup tarball is corrupt — likely istio truncation"
  fi
  local sz; sz=$(wc -c < "$tarball")
  end_stage 1b eks-backup "$iso" "$ms" pass "backup ok ($(printf '%d B' $sz)) → $(basename "$tarball")"
}

# ---------- Phase 4a — manifest pull/push ----------
phase_4a_manifest() {
  read iso ms <<< "$(begin_stage 4a manifest)"
  log "=== Phase 4a — manifest pull/push ==="
  local manifest_src="$HERE/manifest-canonical.tsv"
  cp "$manifest_src" "$RUN_DIR/manifest.tsv"
  local scratch_local="$RUN_DIR/scratch"
  mkdir -p "$scratch_local"
  eks_exec sh -c "rm -rf '$SCRATCH_REMOTE' && mkdir -p '$SCRATCH_REMOTE'" >>"$LOG" 2>&1

  local ok=0 fail=0 skip=0
  while IFS=$'\t' read -r scope src dest notes; do
    [[ "$scope" == "scope" || -z "$scope" ]] && continue
    if [[ "$scope" == "web-rename" ]]; then continue; fi   # handled in 4b
    log "  -- $scope :: $src -> $dest"
    if ! tanzu_exec test -e "$PV_ROOT/$src"; then log "    SKIP source missing"; skip=$((skip+1)); continue; fi

    local local_tar="$scratch_local/$(echo "$src" | tr '/' '_').tgz"
    local src_dir; src_dir="$(dirname "$src")"
    local src_base; src_base="$(basename "$src")"
    local dest_dir; dest_dir="$(dirname "$dest")"
    local dest_full="$PV_ROOT/$dest"

    if ! kubectl --context "$TANZU_CTX" -n "$TANZU_NS" exec "$TANZU_POD" -c "$TANZU_CTR" -- \
          tar -C "$PV_ROOT/$src_dir" -czf - "$src_base" 2>/dev/null > "$local_tar"; then
      log "    FAIL pull"; fail=$((fail+1)); continue
    fi
    if ! tar -tzf "$local_tar" >/dev/null 2>&1; then
      log "    FAIL local tar corrupt (istio truncation?)"; fail=$((fail+1)); continue
    fi

    local push_script="set -e
rm -rf '$SCRATCH_REMOTE/cur' && mkdir -p '$SCRATCH_REMOTE/cur'
tar -xzf - -C '$SCRATCH_REMOTE/cur'
mkdir -p '$PV_ROOT/$dest_dir'
rm -rf '$dest_full'
mv '$SCRATCH_REMOTE/cur/$src_base' '$dest_full'
"
    if ! kubectl --kubeconfig "$EKS_KCFG" -n "$EKS_NS" exec -i "$EKS_POD" -c "$EKS_CTR" -- \
          sh -c "$push_script" < "$local_tar" 2>>"$LOG"; then
      log "    FAIL push"; fail=$((fail+1)); continue
    fi
    log "    OK"
    ok=$((ok+1))
  done < "$RUN_DIR/manifest.tsv"

  eks_exec sh -c "rm -rf '$SCRATCH_REMOTE'" >>"$LOG" 2>&1 || true
  if [[ $fail -gt 0 ]]; then
    end_stage 4a manifest "$iso" "$ms" fail "$ok OK / $fail FAIL / $skip SKIP"
    fail_run "manifest stage had $fail failures"
  else
    end_stage 4a manifest "$iso" "$ms" pass "$ok OK / $fail FAIL / $skip SKIP"
  fi
}

# ---------- Phase 4b — web-rename ----------
phase_4b_web_rename() {
  read iso ms <<< "$(begin_stage 4b web-rename)"
  log "=== Phase 4b — web persist file rename ==="
  local tanzu_iserver_upper eks_iserver_upper
  tanzu_iserver_upper=$(echo "MCI-${ALIAS}-DEV-ISERVER-0" | tr '[:lower:]' '[:upper:]')
  eks_iserver_upper=$(echo "$EKS_ENV_ID-ISERVER-0" | tr '[:lower:]' '[:upper:]')
  local persist_dir="$PV_ROOT/web/webapps/web-wa-default/persist"
  if eks_exec test -e "${persist_dir}/sys_defaults_${tanzu_iserver_upper}.properties" 2>>"$LOG"; then
    if eks_exec mv "${persist_dir}/sys_defaults_${tanzu_iserver_upper}.properties" \
                   "${persist_dir}/sys_defaults_${eks_iserver_upper}.properties" 2>>"$LOG"; then
      end_stage 4b web-rename "$iso" "$ms" pass "renamed sys_defaults_${tanzu_iserver_upper}.properties → ${eks_iserver_upper}"
      return
    fi
    end_stage 4b web-rename "$iso" "$ms" fail "mv command failed"
    fail_run "web-rename failed"
  fi
  end_stage 4b web-rename "$iso" "$ms" skipped "no tanzu-named persist file present (likely already renamed)"
}

# ---------- Phase 4c — host-specific diff (review only) ----------
phase_4c_host_specific_diff() {
  read iso ms <<< "$(begin_stage 4c host-specific-diff)"
  log "=== Phase 4c — host-specific file diff (review only) ==="
  local files=("AdminServers.xml" "i-server_nodes.properties" "OidcConfig.json")
  local container_paths=(
    "$PV_ROOT/web/webapps/web-wa-default/WEB-INF/xml/AdminServers.xml"
    "$PV_ROOT/web/webapps/web-wa-default/WEB-INF/xml/i-server_nodes.properties"
    "$PV_ROOT/web/webapps/web-wa-default/WEB-INF/classes/auth/Oidc/OidcConfig.json"
  )
  local tanzu_paths=(
    "$PV_ROOT/web/config/xml/AdminServers.xml"
    "$PV_ROOT/web/config/xml/i-server_nodes.properties"
    "$PV_ROOT/web/auth/Oidc/OidcConfig.json"
  )
  local notes=""
  for i in "${!files[@]}"; do
    local f="${files[$i]}"
    tanzu_exec cat "${tanzu_paths[$i]}" > "$RUN_DIR/tanzu-source/$f" 2>>"$LOG" || true
    eks_exec   cat "${container_paths[$i]}" > "$RUN_DIR/eks-current/$f" 2>>"$LOG" || true
    if ! diff -q "$RUN_DIR/tanzu-source/$f" "$RUN_DIR/eks-current/$f" >/dev/null 2>&1; then
      notes="$notes $f:differ(keep-EKS)"
    else
      notes="$notes $f:identical"
    fi
  done
  end_stage 4c host-specific-diff "$iso" "$ms" pass "review-only:${notes}"
}

# ---------- Phase 5a — biweb rollout ----------
phase_5a_biweb_rollout() {
  read iso ms <<< "$(begin_stage 5a biweb-rollout)"
  log "=== Phase 5a — biweb rollout restart ==="
  if ! kubectl --kubeconfig "$EKS_KCFG" -n "$EKS_NS" rollout restart "deployment/${EKS_ENV_ID}-biweb" >>"$LOG" 2>&1; then
    end_stage 5a biweb-rollout "$iso" "$ms" fail "restart command failed"
    fail_run "biweb rollout restart failed"
  fi
  if ! kubectl --kubeconfig "$EKS_KCFG" -n "$EKS_NS" rollout status "deployment/${EKS_ENV_ID}-biweb" --timeout=5m >>"$LOG" 2>&1; then
    end_stage 5a biweb-rollout "$iso" "$ms" fail "rollout did not reach Ready within 5m"
    fail_run "biweb rollout did not stabilize"
  fi
  end_stage 5a biweb-rollout "$iso" "$ms" pass "biweb rollout completed"
}
```

- [ ] **Step 3: Wire full-mode into the main script**

Modify `migrate-from-tanzu.sh` runtime block:

```bash
phase_0_auth
phase_1_discovery
if [[ "$MODE" == "full" ]]; then
  # shellcheck source=lib/migrate-full.sh
  source "$LIB/migrate-full.sh"
  phase_1a_volume_audit
  phase_1b_eks_backup
fi
phase_2_pull_tanzu
phase_3_snapshot_eks
phase_4_merge
if [[ "$MODE" == "full" && $DRY_RUN -eq 0 ]]; then
  phase_4a_manifest
  phase_4b_web_rename
  phase_4c_host_specific_diff
fi
[[ $DRY_RUN -eq 0 ]] && phase_5_push_rollout
[[ "$MODE" == "full" && $DRY_RUN -eq 0 ]] && phase_5a_biweb_rollout
[[ $DRY_RUN -eq 0 ]] && phase_6_smoke
log "$MODE run complete"
emit_progress
```

Also extend Phase 6 smoke checks (when `$MODE == "full"`) to include:
- `GET /MicroStrategy/` → 403
- biweb log scan (last 50 lines, no errors)

Add this block at the end of `phase_6_smoke()`, **before** the final `if [[ $fails -eq 0 ]]` line:

```bash
  if [[ "$MODE" == "full" ]]; then
    local web_code
    web_code=$(curl -s -o /dev/null -w "%{http_code}" "https://${DNS}/MicroStrategy/" -k --max-time 10 -L || echo "000")
    [[ "$web_code" == "403" ]] \
      && results+=("GET /MicroStrategy/ → 403 ✅") \
      || { results+=("GET /MicroStrategy/ → $web_code ❌"); fails=$((fails+1)); }

    local biweb_pod
    biweb_pod=$(kubectl --kubeconfig "$EKS_KCFG" -n "$EKS_NS" get pods -o name 2>>"$LOG" \
                | sed 's|^pod/||' | grep -E "^${EKS_ENV_ID}-biweb-" | head -1)
    if [[ -n "$biweb_pod" ]]; then
      if kubectl --kubeconfig "$EKS_KCFG" -n "$EKS_NS" logs --tail=50 "$biweb_pod" 2>>"$LOG" \
           | grep -E -i 'error|exception|fatal' > "$RUN_DIR/biweb-errors.txt"; then
        results+=("biweb log scan ❌"); fails=$((fails+1))
      else
        results+=("biweb log scan ✅")
        rm -f "$RUN_DIR/biweb-errors.txt"
      fi
    else
      results+=("biweb log scan ❌ (pod not found)"); fails=$((fails+1))
    fi
  fi
```

- [ ] **Step 4: Smoke test full-mode --help still parses**

Run: `bash skills/eks-env/scripts/migrate-from-tanzu.sh --help`
Expected: usage prints; exit 0.

- [ ] **Step 5: Commit**

```bash
git add skills/eks-env/scripts/lib/migrate-full.sh skills/eks-env/scripts/manifest-canonical.tsv skills/eks-env/scripts/migrate-from-tanzu.sh
git commit -m "feat(eks-env): full-mode stages (1a/1b/4a/4b/4c/5a) + extended smoke"
```

---

### Task 17: Operator reference doc

**Files:**
- Create: `skills/eks-env/references/migrate-from-tanzu.md`

- [ ] **Step 1: Write the reference doc**

```markdown
# migrate-from-tanzu.sh — Tanzu → EKS migration

Migrates a MicroStrategy environment from a Tanzu TKGS cluster to the on-prem
EKS Anywhere cluster. Default mode merges only `configOverride.properties`;
full mode covers the whole library + web persisted-files surface.

## Prerequisites

1. The EKS `MstrEnvironment` already exists and is at least `RUNNING` (or
   `SERVICE_DISRUPTION` for unrelated reasons — Library + biweb pods
   themselves must be `Running`).
2. You have authenticated to all relevant tanzu clusters via `login_auto`
   (in `~/.zshrc`) and the matching EKS kubeconfig is in
   `/Users/xuyin/Documents/Repository/eks/`.
3. The alias has an entry in `skills/eks-env/scripts/migration-config.json`.

## Quick start

```bash
# Default — only configOverride.properties; safe + fast
eks-migrate jlonq

# Preview without pushing
eks-migrate jlonq --dry-run

# Full migration
eks-migrate jlonq --mode full

# Unattended (no y/N prompt; still snapshots EKS-current first)
eks-migrate jlonq --yes
```

## What gets created

```
output/eks-env/migration-tanzu-to-eks/<alias>/
  progress.md                          # final stage-level report
  migration.log                        # full chatter
  .stages.tsv                          # ledger feeding progress.md
  tanzu-source/configOverride.properties
  eks-current/configOverride.properties
  eks-current/configOverride.properties.b64    # for one-line rollback
  configOverride.properties.merged
  manifest.tsv                         # full mode only
  eks-backup-libweb-<ts>.tar.gz        # full mode only
```

## Auto-merge rules (`configOverride.properties`)

1. Start from tanzu source.
2. Replace `mci-<alias>-dev-` → `mstr-env-<eks-env-id>-`. Public DNS
   (`mci-<alias>-dev.hypernow…`) is preserved because it uses `.`, not `-`.
3. Force-overwrite EKS-side secrets from `eks-current`:
   `iserver.trustToken`, `identityToken.secretKey`, `trustStore.passphrase`.
4. Abort if any of those secrets is missing on either side.
5. Abort if merged file size < 0.5 × tanzu source.

## Rollback

The footer of `progress.md` always contains a copy-pasteable rollback
command using the EKS-current snapshot. Run it and `kubectl rollout restart`
the Library deployment to revert.

## Adding a new alias

Append a block to `skills/eks-env/scripts/migration-config.json`:

```json
"newalias": {
  "tanzu_context": "tkgs-cluster-X",
  "tanzu_namespace": "mstr-env-mci-newalias-dev",
  "eks_kubeconfig": "/Users/xuyin/Documents/Repository/eks/env-XYZ.kubeconfig",
  "eks_namespace": "env-XYZ",
  "dns": "mci-newalias-dev.hypernow.microstrategy.com"
}
```

The EKS env-id is discovered at runtime — no entry needed.

## Known limits

- Static asset trees (`images/`, `plugins/`) are skipped by default in full
  mode because they exceed istio's ~67 MB stdout truncation. Enable via
  `--include-images-plugins` if you really need them.
- Host-specific files (`AdminServers.xml`, `i-server_nodes.properties`,
  `OidcConfig.json`) are pulled to `tanzu-source/` for human review but
  the EKS values are kept (decided per jlonq + pkb3f).
- Smoke test gates on DNS having cut over. If DNS hasn't, smoke check 1
  fails — re-run after DNS update.
```

- [ ] **Step 2: Commit**

```bash
git add skills/eks-env/references/migrate-from-tanzu.md
git commit -m "docs(eks-env): operator reference for migrate-from-tanzu.sh"
```

---

### Task 18: SKILL.md and scripts.md updates

**Files:**
- Modify: `skills/eks-env/SKILL.md`
- Modify: `skills/eks-env/references/scripts.md`

- [ ] **Step 1: Add reference table row in SKILL.md**

Find the Reference table (currently ending with the row for `nodeport.md`) and add a row immediately below it:

```markdown
| Tanzu → EKS migration (`migrate-from-tanzu.sh`) | [references/migrate-from-tanzu.md](references/migrate-from-tanzu.md) |
```

- [ ] **Step 2: Add the eks-migrate alias to the shell-setup snippet**

Find the `cat >> ~/.zshrc << 'EOF'` block in SKILL.md and add the new alias under `eks-update`:

```bash
eks-migrate() { bash $EKS_SCRIPTS/migrate-from-tanzu.sh "$@"; }
```

Also update the Daily-usage example below it to include one example invocation:

```bash
eks-migrate jlonq                 # config-only migration of jlonq from tanzu
eks-migrate jlonq --mode full     # full migration including biweb
```

- [ ] **Step 3: Add `migrate-from-tanzu.sh` section to `references/scripts.md`**

Append after the `resolve-ns.sh` section:

```markdown
---

## migrate-from-tanzu.sh — migrate an env from tanzu to EKS

```bash
# config-only (default)
bash skills/eks-env/scripts/migrate-from-tanzu.sh <alias>

# whole-environment migration
bash skills/eks-env/scripts/migrate-from-tanzu.sh <alias> --mode full

# preview only
bash skills/eks-env/scripts/migrate-from-tanzu.sh <alias> --dry-run

# unattended
bash skills/eks-env/scripts/migrate-from-tanzu.sh <alias> --yes
```

Reads `migration-config.json` to resolve tanzu and EKS coordinates by alias.
Writes a stage-level `progress.md` to
`output/eks-env/migration-tanzu-to-eks/<alias>/progress.md`. See
[migrate-from-tanzu.md](migrate-from-tanzu.md) for the full operator guide.
```

- [ ] **Step 4: Commit**

```bash
git add skills/eks-env/SKILL.md skills/eks-env/references/scripts.md
git commit -m "docs(eks-env): wire migrate-from-tanzu into SKILL.md + scripts.md"
```

---

### Task 19: Final regression sweep

**Files:** none modified — running tests only.

- [ ] **Step 1: Run all unit tests**

```bash
python3 skills/eks-env/scripts/test/migrate_config_merge_test.py -v
bash skills/eks-env/scripts/test/migrate_discover_test.sh
bash skills/eks-env/scripts/test/migrate_progress_test.sh
bash skills/eks-env/scripts/test/migrate_from_tanzu_test.sh
```

Expected: every test reports zero failures.

- [ ] **Step 2: Run a final --help sanity check**

```bash
bash skills/eks-env/scripts/migrate-from-tanzu.sh --help
```

Expected: usage block prints; exit 0; lists `--mode`, `--yes`, `--dry-run`, `--include-images-plugins`.

- [ ] **Step 3: Confirm git log shows a clean sequence of feature/test/docs commits**

```bash
git log --oneline main..HEAD
```

Expected: ~16-18 commits, all with conventional-commit prefixes (`feat(eks-env):`, `test(eks-env):`, `docs(eks-env):`).

- [ ] **Step 4: Optional — live byte-identical parity smoke against a real cluster**

If you have tanzu + EKS auth right now, run:

```bash
bash skills/eks-env/scripts/migrate-from-tanzu.sh jlonq --dry-run
diff <(grep -v '^iserver.trustToken=\|^identityToken.secretKey=\|^trustStore.passphrase=' \
        output/eks-env/migration-tanzu-to-eks/jlonq/configOverride.properties.merged) \
     <(grep -v '^iserver.trustToken=\|^identityToken.secretKey=\|^trustStore.passphrase=' \
        skills/eks-env/scripts/test/fixtures/jlonq/expected/configOverride.properties.merged)
```

Expected: empty diff. Repeat for `pkb3f` if you want belt-and-suspenders coverage.

If you don't have cluster auth, that's fine — Tasks 6 and 15 already cover the regression checks via fixtures + stubbed kubectl.

---

## Self-Review notes

The plan covers all spec sections:

- **CLI surface (spec §Operator interface):** Task 10.
- **`migration-config.json` (spec §JSON schema):** Task 1; resolver in Task 7.
- **Stage flow config-only (spec §Stage flow):** Tasks 10–14.
- **Stage flow full (spec §Stage flow `--mode=full`):** Task 16.
- **Auto-merge logic (spec §Auto-merge logic):** Tasks 3–6.
- **Safety: snapshot + diff prompt + size guard + rollback (spec §Safety posture):** size guard in Task 4; snapshot in Task 12 Phase 3; prompt in Task 12 Phase 4; rollback recipe in `progress.md` footer (Task 9).
- **`progress.md` template (spec §progress.md output):** Task 9.
- **Stage record `.stages.tsv` (spec §Stage record format):** Task 8.
- **Test plan (spec §Test plan):** Tasks 3, 5, 6, 7, 9, 15, 19.
- **Documentation (SKILL.md, scripts.md, references/migrate-from-tanzu.md):** Tasks 17, 18.

Type/method consistency cross-check: `begin_stage` returns `iso ms` on stdout
(Task 8); `end_stage` consumes both as positional args 3 and 4 (Task 8); all
phase functions in Tasks 10–14 and 16 call them with that signature. Stage
phase IDs are strings (`0`, `1`, `1a`, etc.) and `migrate-progress.sh`
(Task 9) treats them as strings — consistent. Renderer's full-mode phase
list (`0 1 1a 1b 2 3 4 4a 4b 4c 5 5a 6`) matches exactly what `migrate-full.sh`
(Task 16) emits.

No `TBD`/`TODO`/`fill in details` placeholders remain.
