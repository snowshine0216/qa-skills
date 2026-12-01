#!/usr/bin/env bash
# tests/qa-skills-upgrade-flow.sh — End-to-end integration for qa-skills update.
# Run: bash tests/qa-skills-upgrade-flow.sh
set -uo pipefail

PASS=0; FAIL=0
ok()  { echo "  [PASS] $1"; (( PASS++ )) || true; }
nok() { echo "  [FAIL] $1"; (( FAIL++ )) || true; }

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
QA_BIN="$ROOT/bin/qa-skills"

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

UPSTREAM="$WORK/upstream"
HOME_CLONE="$WORK/home"

# ── Build upstream ────────────────────────────────────────────────────────────
git init -q -b main "$UPSTREAM"
echo '0.1.0' > "$UPSTREAM/VERSION"
mkdir -p "$UPSTREAM/knowledge/domain" "$UPSTREAM/knowledge/operational"
cat > "$UPSTREAM/knowledge/domain/seed.md" <<'MD'
---
title: Seed
type: domain
tags: [seed]
source: "upstream/seed"
status: reviewed
created_at: "2026-04-19T00:00:00Z"
updated_at: "2026-04-19T00:00:00Z"
---

# Seed
MD
echo '#!/usr/bin/env bash' > "$UPSTREAM/setup"
chmod +x "$UPSTREAM/setup"
git -C "$UPSTREAM" -c user.name=t -c user.email=t@t add -A
git -C "$UPSTREAM" -c user.name=t -c user.email=t@t commit -q -m seed

git clone -q "$UPSTREAM" "$HOME_CLONE"
mkdir -p "$HOME_CLONE/bin"
cp "$QA_BIN" "$HOME_CLONE/bin/qa-skills"
cp "$ROOT/bin/qa-skills-knowledge-check" "$HOME_CLONE/bin/"
mkdir -p "$HOME_CLONE/lib"
cp -R "$ROOT/lib/run-trace" "$ROOT/lib/bash" "$HOME_CLONE/lib/"
chmod +x "$HOME_CLONE/bin/qa-skills" "$HOME_CLONE/bin/qa-skills-knowledge-check"
# Keep the copied tooling out of `git status`, so only knowledge/ edits count.
printf 'bin/\nlib/\n' >> "$HOME_CLONE/.git/info/exclude"

# ── Scenario 1: clean tree, no upstream changes ───────────────────────────────
echo ""
echo "=== 1. clean tree, no upstream changes ==="
OUT=$(cd "$HOME_CLONE" && CI=true bash "$HOME_CLONE/bin/qa-skills" update 2>&1)
echo "$OUT" | grep -q "Already up to date" && ok "prints 'Already up to date'" \
  || nok "expected 'Already up to date', got: $OUT"

# ── Scenario 2: dirty tree, upstream unrelated advance ────────────────────────
echo ""
echo "=== 2. dirty tree, upstream unrelated advance ==="
cat > "$UPSTREAM/knowledge/domain/new.md" <<'MD'
---
title: New
type: domain
tags: [new]
source: "upstream/new"
status: reviewed
created_at: "2026-04-19T00:00:00Z"
updated_at: "2026-04-19T00:00:00Z"
---

# New
MD
git -C "$UPSTREAM" -c user.name=t -c user.email=t@t add -A
git -C "$UPSTREAM" -c user.name=t -c user.email=t@t commit -q -m "add new"
echo "Local edit." >> "$HOME_CLONE/knowledge/domain/seed.md"

OUT=$(cd "$HOME_CLONE" && CI=true bash "$HOME_CLONE/bin/qa-skills" update 2>&1)
EC=$?
[ "$EC" = "0" ] && ok "update exits 0" || nok "update exited $EC"
grep -q 'Local edit.' "$HOME_CLONE/knowledge/domain/seed.md" \
  && ok "local edit preserved" \
  || nok "local edit lost"
[ -f "$HOME_CLONE/knowledge/domain/new.md" ] \
  && ok "upstream article pulled in" \
  || nok "upstream article missing"
echo "$OUT" | grep -q 'unshared knowledge file' \
  && ok "update mentions unshared knowledge before pulling" \
  || nok "update did not mention unshared knowledge (got: $OUT)"
echo "$OUT" | grep -q 'strategy-knowledge/scripts/run.sh" contribute' \
  && ok "update names the contribute command" \
  || nok "update did not name the contribute command"

# ── Summary ───────────────────────────────────────────────────────────────────
echo ""
echo "Passed: $PASS / $((PASS + FAIL))"
[ "$FAIL" = "0" ]
