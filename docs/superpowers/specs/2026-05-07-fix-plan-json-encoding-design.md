# Fix-plan JSON encoding hardening (S1)

- **Date:** 2026-05-07
- **Author:** brainstorming session
- **Origin:** `output/ci-batch-report/11.6.0500.0153-20260507T030714/fix-batch-problems-and-suggestions.md` — cross-cutting issue S1
- **Scope:** qa-skills only — single PR

## Problem

`progress.json` files produced by the fix-script-failure pipeline have, on at
least one occasion, contained literal control bytes (raw `0x0A`) inside string
values of `failures[].fix_plan.locatorSnippet`. The result is that
`jq -c '.failures' progress.json | jq .` rejects the round-trip with
`Invalid string: control characters from U+0000 through U+001F must be escaped`,
even though `jq` reading the file once succeeds.

This breaks any consumer that materialises a single failure entry as a JSON
string and re-parses it — exactly the pattern documented in
[skills/fix-batch/SKILL.md](../../../skills/fix-batch/SKILL.md) where
`ENTRY=$(jq -c ...)` is then piped through `jq -r` for env-var extraction. A
multi-line `justification` would silently truncate or break the same way.

## Goal

Guarantee that every string field embedded into `progress.json` by the
fix-script-failure pipeline is valid JSON: every control character below
`U+0020` (other than `\t`) is escaped, and the file survives any number of
`jq -c | jq .` round-trips.

## Non-goals

- No change to the planner agent's prompt or output contract.
- No change to the human-readable shape of `progress.json` (still
  pretty-printed, still `schema_version: 2`).
- Not addressing fix-plan content quality (S2/S3 from the same problems log).
- No backfill of existing `progress.json` files.

## Producer chain (current state)

1. `wdio-fix-planner` agent → writes `context/fix_plan_raw.json`.
2. [skills/fix-script-failure/scripts/phase2.sh](../../../skills/fix-script-failure/scripts/phase2.sh)
   `--post` validates required fields, then `jq` copies the raw file into
   `context/fix_plan.json` (with a `requiresBrowserVerification` field appended).
3. phase2.sh `--post` calls
   [update_progress.sh](../../../skills/fix-script-failure/scripts/update_progress.sh),
   which uses `jq --argjson` to merge the compacted plan into
   `progress.json`.

The `jq --argjson` path is JSON-safe by construction. The exposed risk is in
**step 1**: if the planner emits raw control bytes inside a string value, `jq`
parses them silently (jq is permissive about input), preserves them through
the copy in step 2, and `--argjson` re-injects the same bad bytes into
`progress.json`. So the right place to catch and clean is between steps 1 and
2 — at the top of `phase2.sh --post`.

## Section A — Reproduction checklist

Run this checklist on a fresh fix-batch output directory before applying the
fix, then again after, to confirm the bug is or isn't live:

```bash
RUN_DIR="output/ci-batch-report/<run-key>"
PROGRESS="$RUN_DIR/progress.json"

# 1. Round-trip check — fails today with raw 0x0A
jq -c '.failures' "$PROGRESS" | jq . >/dev/null

# 2. Cross-check: Python's json module is stricter; will also fail
python3 -c "import json; json.load(open('$PROGRESS'))"

# 3. Locate the offending bytes
xxd "$PROGRESS" | grep -nE 'locatorSnippet' | head -n5
# pick a hit, dump ±200 bytes around it, look for raw 0a between quotes

# 4. Cross-reference with the fix-script-failure run dir
ls -lt output/fix-script-failure/<tc>/context/fix_plan_raw.json \
       output/fix-script-failure/<tc>/context/fix_plan.json
# whichever is most recent and contains raw 0x0a is the producer

# 5. Confirm it propagates: re-run update_progress.sh against a tmp progress.json
#    using the bad fix_plan.json — verify the bad bytes appear in output
```

If step 1 succeeds, the bug is not currently live. The remaining sections
still apply as defensive hardening: they prevent the bug from recurring if a
future planner change emits raw control bytes again.

## Section B — Defensive validator (the fix)

### B.1 New module

Create `skills/fix-script-failure/scripts/lib/validate-plan.mjs`:

- ESM, no external deps. Pure I/O at the edges, pure logic in the middle.
- Single CLI entry point: `node validate-plan.mjs <path-to-fix_plan_raw.json>`.
- Behaviour:
  1. Read the file as UTF-8 string.
  2. **Pre-pass: byte-scan-and-escape inside JSON strings.** Strict
     `JSON.parse` rejects raw `0x00`–`0x1F` inside string literals, so we
     have to clean before parsing. Walk the input one character at a time
     with a small state machine that tracks (a) whether we are inside a
     JSON string literal and (b) whether the previous char was an
     unescaped backslash. For each character read while inside a string
     and not after an escape:
     - `0x09` (`\t`) → leave as-is (whitelisted — valid in either form,
       and re-escaping it would change byte count of clean inputs).
     - `0x0A` → replace with the two-char sequence `\n`.
     - `0x0D` → replace with the two-char sequence `\r`.
     - `0x08` → replace with `\b`. `0x0C` → replace with `\f`.
     - Other `0x00`–`0x1F` → replace with `\u00XX`.
     - Everything else → pass through.
     Track per-field replacement counts by remembering the most recent JSON
     object key encountered while in object context. (Simpler alternative:
     count total replacements only; field attribution is best-effort for
     the warning message.)
  3. `JSON.parse` the cleaned string. On failure → exit 1 with the JSON
     parse error to stderr (input has structural issues beyond control
     chars; e.g. trailing comma, missing quote).
  4. Verify every field in the contract list (B.2) is present and of type
     `string`. On failure → exit 1. (This is light overlap with the
     existing `required_fields` loop in phase2.sh, but having it inside
     the validator means the unit tests cover the contract end-to-end.)
  5. Re-emit with `JSON.stringify(obj, null, 2) + '\n'` and overwrite the
     input file atomically (write to `${path}.tmp`, then `rename`).
  6. If any control chars were replaced in the pre-pass, emit one warning
     line to stderr: `[validate-plan] re-encoded N control chars (raw -> escape)`.
- Exit 0 on success (whether or not cleaning happened).
- Invalid UTF-8 in the input file (rare but possible) surfaces as a Node
  decoder error during the initial read; let it propagate as a non-zero
  exit with the default Node stack trace.

### B.2 Fields the type-check enforces

The byte-scan-and-clean pre-pass operates universally on every string
literal in the JSON. The contract type-check in step 4 of B.1 covers only
the existing `required_fields` from
[phase2.sh:33](../../../skills/fix-script-failure/scripts/phase2.sh):

- `errorType`, `strategy`, `targetFile`, `locatorSnippet`,
  `oldValue`, `newValue`, `rationale` — must be present and of type
  `string`.
- `confidence` — must be present and of type `number` (range not
  enforced; phase2.sh today does no range check either).

A future planner field will be cleaned automatically by the byte-scan
without any code change. If that field becomes required, add it to both
the validator's contract list and `required_fields` in phase2.sh.

### B.3 phase2.sh wiring

In [skills/fix-script-failure/scripts/phase2.sh](../../../skills/fix-script-failure/scripts/phase2.sh)
post-mode, between the `jq empty` parseability check (line 27) and the
required-fields loop (line 33), insert:

```bash
# Re-encode any raw control bytes inside string fields to JSON escapes.
# Defensive against a planner that emits literal newlines mid-string.
node "$SCRIPT_DIR/lib/validate-plan.mjs" "$RAW_PLAN"
```

If the validator exits non-zero, phase2.sh aborts the iteration (the existing
`set -euo pipefail` handles that). The fix-script-failure SKILL.md flow
already covers planner-output failures upstream, so no new error path is
needed.

### B.4 Why a Node helper, not inline jq

The whole point of this fix is that `jq` is too lenient: `jq empty` returns
0 on a file with raw `0x0A` inside a string, and `jq -c` re-emits the same
bad bytes. To actually catch the bug we need a strict reader. Two choices:

- **Node's `JSON.parse` (chosen).** Strict by spec — rejects raw control
  chars in strings. Combined with the pre-pass byte-scan (B.1 step 2), we
  get auto-fix for the common case (raw newlines from a sloppy producer)
  and hard-fail for genuinely malformed input (truncated JSON, missing
  quote). Node is already a build dep of this repo (CLAUDE.md mandates
  Node 22+), so adding one more `node` invocation is free.
- **Python's `json.loads` (rejected).** Equally strict, but Python is not a
  declared dep of fix-script-failure. Avoid introducing a new toolchain
  requirement for a single helper.

Round-trip semantics worth nothing:

- A field whose JSON source is `"foo\nbar"` (eight bytes incl. quotes) parses
  to a JS string `foo<0x0A>bar` (seven bytes). `JSON.stringify` re-emits it
  as `"foo\nbar"` (eight bytes). Idempotent on clean inputs.
- A field whose JSON source is `"foo<raw 0x0a>bar"` (the bug case) is
  invalid JSON. The pre-pass converts it to `"foo\nbar"` (escape sequence),
  which `JSON.parse` then accepts. The post-parse JS string is identical
  to the clean case, so the re-emitted output is byte-identical to a
  correctly-encoded producer's output — semantic preservation.

## Section C — Tests

### C.1 Unit tests — `skills/fix-script-failure/scripts/test/validate-plan.test.mjs`

Use real temp dirs (`mkdtempSync`), no mocks. One test per behaviour:

- **clean input passes through unchanged** — output bytes equal input bytes
  (modulo trailing newline normalisation).
- **raw 0x0A in `locatorSnippet`** — input has literal 0x0A inside the
  string value; after the validator runs, `jq -c . file | jq .` succeeds
  and the parsed `locatorSnippet` value (a JS string post-parse) equals
  the original parsed value byte-for-byte. Stderr contains
  `[validate-plan] re-encoded`.
- **raw 0x0D in `rationale`** — same expectation as 0x0A, escapes to `\r`.
- **raw 0x09 (tab) inside a string** — passes through unchanged; not
  re-escaped. (Tab is legal inside JSON string literals when written as a
  raw byte, even though strict producers should escape it. Re-escaping
  would change the byte count of clean inputs unnecessarily.)
- **raw 0x0A outside a string (e.g. between fields, as pretty-print
  whitespace)** — passes through; the state machine only escapes inside
  string literals.
- **escape-sequence backslash before quote** (`"a\"b\nc"`) — the state
  machine correctly tracks escapes; the `\"` does not close the string,
  the trailing `\n` is left as a two-char escape (untouched), and no
  cleaning is reported.
- **structurally-malformed JSON (trailing comma, unclosed string) →
  exit 1** — diagnostic on stderr includes the JSON parse error.
- **missing required field → exit 1** — covers the contract check in B.1
  step 4.

### C.2 Integration test — extend `skills/fix-script-failure/scripts/test/phase2.test.mjs`

One new test:

- Write a `fix_plan_raw.json` whose `locatorSnippet` contains a literal
  0x0A. Run `bash phase2.sh "$RUN_DIR" --post`. Assert:
  1. Exit code 0.
  2. `fix_plan.json` exists.
  3. `jq -c . fix_plan.json | jq .` succeeds (round-trip clean).
  4. The parsed `locatorSnippet` content is byte-equal to the original
    (semantic preservation).

### C.3 Subprocess smoke — `skills/fix-script-failure/scripts/test/validate-plan.test.mjs`

Following the pattern documented in CLAUDE.md "Mocking" section: a `spawnSync`
test that runs `node scripts/lib/validate-plan.mjs <fixture>` and asserts
exit code + stderr message. Confirms the main guard fires and the CLI is
wired correctly.

## Section D — Rollout

- One PR against `main` in qa-skills.
- No coordination with web-dossier needed.
- No backfill: existing broken `progress.json` files stay broken until the
  affected TC is re-run through fix-batch (which rewrites that entry under
  the new validator).
- No env-var or config flag — the validator runs unconditionally on every
  `phase2.sh --post`. The cost is one Node process spawn per fix iteration,
  ~50ms; negligible against the wdio verify cycle.

## Risks and trade-offs

- **Silent fixing vs hard fail.** This design silently re-encodes raw control
  bytes (with a stderr warning). Alternative: hard-fail and force the
  planner agent to re-emit. We chose silent-fix because (a) the warning is
  visible in CI logs, (b) hard-fail would block the iteration on a
  recoverable producer issue, and (c) the round-trip is semantically
  lossless. If S1 recurs frequently in the wild, revisit and tighten to a
  hard-fail in a follow-up.
- **Type-check / required-field duplication.** The contract list in B.2 and
  the `required_fields` array in phase2.sh both enumerate the same seven
  string fields. A new planner field that becomes required must be added to
  both. Mitigation: a one-line comment in phase2.sh near `required_fields`
  pointing at validate-plan.mjs (and vice versa). Cleaning itself is
  universal so this is a soft duplication, not a correctness risk.
- **Node dependency.** phase2.sh already shells to `node` indirectly through
  the wdio toolchain, but does not yet directly invoke Node. The repo
  already mandates Node 22+ in CLAUDE.md, so this is a no-op constraint.
