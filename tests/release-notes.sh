#!/usr/bin/env bash
# tests/release-notes.sh — scripts/release-notes.sh extracts one CHANGELOG section.
# Run: bash tests/release-notes.sh
set -uo pipefail
PASS=0; FAIL=0
ok()  { echo "  [PASS] $1"; (( PASS++ )) || true; }
nok() { echo "  [FAIL] $1"; (( FAIL++ )) || true; }

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SCRIPT="$ROOT/scripts/release-notes.sh"
W="$(mktemp -d)"; trap 'rm -rf "$W"' EXIT
CL="$W/CHANGELOG.md"
cat > "$CL" <<'MD'
## Unreleased

- pending thing

## v2.0.0 — 2026-12-01

### Breaking
- two-oh

## v1.21.0 — 2026-11-04

- one-twenty-one

## v1.2.1 — 2026-01-01

- one-two-one

## [0.2.18] - 2026-03-29

- legacy bracket

## [0.2.1] - 2026-03-01

- legacy older
MD

notes() { bash "$SCRIPT" "$1" "$CL" 2>/dev/null; }

echo "=== ## vX.Y.Z headings ==="
out="$(notes 2.0.0)"
echo "$out" | grep -q "two-oh" && ok "2.0.0 section found" || nok "2.0.0 section found (got: $out)"
echo "$out" | grep -q "one-twenty-one" && nok "2.0.0 stops at the next heading" || ok "2.0.0 stops at the next heading"
echo "$out" | grep -q "^## v2.0.0" && nok "heading line itself excluded" || ok "heading line itself excluded"
[ "$(notes v2.0.0)" = "$out" ] && ok "a leading v on the argument is accepted" || nok "leading v"
notes 1.21.0 | grep -q "one-twenty-one" && ok "1.21.0 section found" || nok "1.21.0 section found"

echo "=== version is matched exactly, dots literal ==="
notes 1.2.1 | grep -q "one-two-one" && ok "1.2.1 found" || nok "1.2.1 found"
notes 1.2 | grep -q "^Version 1.2 — see" && ok "1.2 does not match 1.2.1 or 1.21.0 (placeholder)" || nok "1.2 matched another version"
notes 1x21x0 | grep -q "^Version 1x21x0 — see" && ok "dots are not regex wildcards (placeholder)" || nok "1x21x0 matched 1.21.0"

echo "=== legacy ## [X.Y.Z] headings still work ==="
out="$(notes 0.2.18)"
echo "$out" | grep -q "legacy bracket" && ok "0.2.18 bracket section found" || nok "0.2.18 bracket section"
echo "$out" | grep -q "legacy older" && nok "bracket section stops at next heading" || ok "bracket section stops at next heading"

echo "=== missing version ==="
out="$(bash "$SCRIPT" 9.9.9 "$CL" 2>/dev/null)"; rc=$?
[ "$rc" = "0" ] && echo "$out" | grep -q "Version 9.9.9 — see CHANGELOG.md" && ok "falls back to a placeholder, exit 0" || nok "fallback (rc=$rc out=$out)"
bash "$SCRIPT" 2>/dev/null; [ "$?" = "2" ] && ok "usage error exits 2" || nok "usage error exits 2"

echo "=== the real CHANGELOG ==="
[ "$(bash "$SCRIPT" 2.0.0 "$ROOT/CHANGELOG.md" | sed -n 1p)" = "### Breaking" ] && ok "real v2.0.0 section starts with Breaking" || nok "real v2.0.0"

echo "=== the workflow uses the script ==="
grep -q 'scripts/release-notes.sh' "$ROOT/.github/workflows/release.yml" && ok "release.yml calls scripts/release-notes.sh" || nok "release.yml calls the script"

echo ""; echo "Results: $PASS passed, $FAIL failed"; [ "$FAIL" -eq 0 ]
