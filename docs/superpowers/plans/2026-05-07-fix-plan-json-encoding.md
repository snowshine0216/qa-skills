# Fix-plan JSON encoding hardening — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a defensive validator that catches and re-encodes raw control bytes inside `fix_plan_raw.json` string fields, so `progress.json` always survives `jq -c | jq .` round-trips.

**Architecture:** New ESM helper `skills/fix-script-failure/scripts/lib/validate-plan.mjs` runs as a Node CLI from `phase2.sh --post`, between the existing `jq empty` parse check and the required-fields loop. It byte-scans the input with a small state machine, escapes raw `0x00`–`0x1F` inside JSON string literals (whitelisting `0x09` tab), then `JSON.parse` + `JSON.stringify` round-trips for a strict structural check and clean re-emit.

**Tech Stack:** Node 22+ (ESM), vitest, bash, jq. No external npm deps.

**Spec:** [docs/superpowers/specs/2026-05-07-fix-plan-json-encoding-design.md](../specs/2026-05-07-fix-plan-json-encoding-design.md) (commit `6b27a97`).

---

## File Structure

- **Create** `skills/fix-script-failure/scripts/lib/validate-plan.mjs` — pure helpers (`cleanControlChars`, `validateContract`) plus a CLI main guard. Single module owns the whole feature; no separate file for the CLI bin.
- **Create** `skills/fix-script-failure/scripts/test/validate-plan.test.mjs` — unit tests (pure-fn) + subprocess smoke test (CLI). Mirrors source path under `scripts/test/` per CLAUDE.md.
- **Modify** `skills/fix-script-failure/scripts/phase2.sh` — insert one `node` invocation between line 27 (`jq empty`) and line 33 (`required_fields=`); add a one-line cross-reference comment.
- **Modify** `skills/fix-script-failure/scripts/test/phase2.test.mjs` — add one new `it(...)` covering raw-`0x0A`-in-`fix_plan_raw.json` end-to-end through `phase2.sh --post`.

The validator owns parsing/cleaning. phase2.sh keeps doing what it already does (required-fields jq check, sentinel detection, jq merge into progress.json) — the validator just runs first.

---

## Task 1: Scaffold validate-plan.mjs with clean-input passthrough

**Files:**
- Create: `skills/fix-script-failure/scripts/lib/validate-plan.mjs`
- Create: `skills/fix-script-failure/scripts/test/validate-plan.test.mjs`

- [ ] **Step 1: Write the failing test**

Create `skills/fix-script-failure/scripts/test/validate-plan.test.mjs`:

```js
import { it, expect } from 'vitest'
import { cleanControlChars } from '../lib/validate-plan.mjs'

it('clean input: passes through unchanged', () => {
  const input = JSON.stringify({
    errorType: 'xpath_text_mismatch',
    locatorSnippet: "await $('//div').waitForDisplayed()",
    confidence: 0.9,
  }, null, 2)
  const { cleaned, count } = cleanControlChars(input)
  expect(cleaned).toBe(input)
  expect(count).toBe(0)
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd skills/fix-script-failure && npx vitest run scripts/test/validate-plan.test.mjs`
Expected: FAIL — module `../lib/validate-plan.mjs` does not exist.

- [ ] **Step 3: Write minimal implementation**

Create `skills/fix-script-failure/scripts/lib/validate-plan.mjs`:

```js
// Defensive JSON validator for fix_plan_raw.json.
// Re-encodes raw 0x00-0x1F bytes inside JSON string literals to their
// proper escape sequences so the output survives strict JSON re-parse
// (jq -c | jq .) downstream.

export function cleanControlChars(input) {
  return { cleaned: input, count: 0 }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd skills/fix-script-failure && npx vitest run scripts/test/validate-plan.test.mjs`
Expected: PASS (1 test).

- [ ] **Step 5: Commit**

```bash
git add skills/fix-script-failure/scripts/lib/validate-plan.mjs \
        skills/fix-script-failure/scripts/test/validate-plan.test.mjs
git commit -m "feat(fix-script-failure): scaffold validate-plan helper"
```

---

## Task 2: cleanControlChars — raw 0x0A and 0x0D escaping inside strings

**Files:**
- Modify: `skills/fix-script-failure/scripts/lib/validate-plan.mjs`
- Modify: `skills/fix-script-failure/scripts/test/validate-plan.test.mjs`

- [ ] **Step 1: Write failing tests**

Append to `validate-plan.test.mjs`:

```js
it('raw 0x0A inside string: replaced with two-char \\n escape', () => {
  // Build invalid JSON by hand: literal 0x0A between two letters in a string value
  const input = '{"locatorSnippet": "foo\nbar"}'  // raw 0x0A
  const { cleaned, count } = cleanControlChars(input)
  expect(cleaned).toBe('{"locatorSnippet": "foo\\nbar"}')  // backslash + n
  expect(count).toBe(1)
})

it('raw 0x0D inside string: replaced with two-char \\r escape', () => {
  const input = '{"rationale": "a\rb"}'
  const { cleaned, count } = cleanControlChars(input)
  expect(cleaned).toBe('{"rationale": "a\\rb"}')
  expect(count).toBe(1)
})

it('multiple raw newlines in same string: all replaced, count is total', () => {
  const input = '{"locatorSnippet": "line1\nline2\nline3"}'
  const { cleaned, count } = cleanControlChars(input)
  expect(cleaned).toBe('{"locatorSnippet": "line1\\nline2\\nline3"}')
  expect(count).toBe(2)
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd skills/fix-script-failure && npx vitest run scripts/test/validate-plan.test.mjs`
Expected: 3 new tests FAIL — current stub returns input unchanged.

- [ ] **Step 3: Implement the state-machine cleaner**

Replace the body of `cleanControlChars` in `validate-plan.mjs`:

```js
export function cleanControlChars(input) {
  let out = ''
  let count = 0
  let inString = false
  let afterEscape = false

  for (let i = 0; i < input.length; i++) {
    const ch = input[i]
    const code = ch.charCodeAt(0)

    if (!inString) {
      out += ch
      if (ch === '"') inString = true
      continue
    }

    // inString === true
    if (afterEscape) {
      out += ch
      afterEscape = false
      continue
    }
    if (ch === '\\') {
      out += ch
      afterEscape = true
      continue
    }
    if (ch === '"') {
      out += ch
      inString = false
      continue
    }
    if (code === 0x0A) { out += '\\n'; count++; continue }
    if (code === 0x0D) { out += '\\r'; count++; continue }
    out += ch
  }

  return { cleaned: out, count }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd skills/fix-script-failure && npx vitest run scripts/test/validate-plan.test.mjs`
Expected: PASS (4 tests — clean passthrough still passes too).

- [ ] **Step 5: Commit**

```bash
git add skills/fix-script-failure/scripts/lib/validate-plan.mjs \
        skills/fix-script-failure/scripts/test/validate-plan.test.mjs
git commit -m "feat(fix-script-failure): escape raw 0x0A/0x0D inside JSON strings"
```

---

## Task 3: cleanControlChars — other control chars + tab whitelist + outside-string preservation

**Files:**
- Modify: `skills/fix-script-failure/scripts/lib/validate-plan.mjs`
- Modify: `skills/fix-script-failure/scripts/test/validate-plan.test.mjs`

- [ ] **Step 1: Write failing tests**

Append to `validate-plan.test.mjs`:

```js
it('raw 0x08 inside string: replaced with \\b', () => {
  const input = '{"x": "a\bb"}'
  const { cleaned, count } = cleanControlChars(input)
  expect(cleaned).toBe('{"x": "a\\bb"}')
  expect(count).toBe(1)
})

it('raw 0x0C inside string: replaced with \\f', () => {
  const input = '{"x": "a\fb"}'
  const { cleaned, count } = cleanControlChars(input)
  expect(cleaned).toBe('{"x": "a\\fb"}')
  expect(count).toBe(1)
})

it('raw 0x01 inside string: replaced with \\u0001', () => {
  const input = '{"x": "ab"}'
  const { cleaned, count } = cleanControlChars(input)
  expect(cleaned).toBe('{"x": "a\\u0001b"}')
  expect(count).toBe(1)
})

it('raw 0x09 (tab) inside string: passes through unchanged', () => {
  const input = '{"x": "a\tb"}'
  const { cleaned, count } = cleanControlChars(input)
  expect(cleaned).toBe(input)
  expect(count).toBe(0)
})

it('raw 0x0A outside any string (pretty-print whitespace): unchanged', () => {
  const input = '{\n  "x": "ok"\n}'  // legal whitespace between tokens
  const { cleaned, count } = cleanControlChars(input)
  expect(cleaned).toBe(input)
  expect(count).toBe(0)
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd skills/fix-script-failure && npx vitest run scripts/test/validate-plan.test.mjs`
Expected: 0x08, 0x0C, 0x01 tests FAIL (currently pass through unchanged because of the trailing `out += ch` in the cleaner). Tab and outside-string tests PASS already.

- [ ] **Step 3: Extend the state machine**

In `validate-plan.mjs`, replace the in-string trailing branch (lines that handle 0x0A/0x0D plus the fallthrough `out += ch`) with the full table:

```js
    if (code === 0x09) { out += ch; continue }   // tab whitelist
    if (code === 0x0A) { out += '\\n'; count++; continue }
    if (code === 0x0D) { out += '\\r'; count++; continue }
    if (code === 0x08) { out += '\\b'; count++; continue }
    if (code === 0x0C) { out += '\\f'; count++; continue }
    if (code < 0x20) {
      out += '\\u' + code.toString(16).padStart(4, '0')
      count++
      continue
    }
    out += ch
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd skills/fix-script-failure && npx vitest run scripts/test/validate-plan.test.mjs`
Expected: PASS (9 tests).

- [ ] **Step 5: Commit**

```bash
git add skills/fix-script-failure/scripts/lib/validate-plan.mjs \
        skills/fix-script-failure/scripts/test/validate-plan.test.mjs
git commit -m "feat(fix-script-failure): cover all control chars + tab whitelist"
```

---

## Task 4: cleanControlChars — escape-sequence state correctness

Verify the state machine handles `\"` (escaped quote inside a string) correctly — the escaped quote must NOT close the string.

**Files:**
- Modify: `skills/fix-script-failure/scripts/test/validate-plan.test.mjs`

- [ ] **Step 1: Write failing tests**

Append to `validate-plan.test.mjs`:

```js
it('escaped quote inside string does not close the string', () => {
  // Input: {"x": "a\"b\nc"}  — the \" is an escape, the raw \n after it must be cleaned
  const input = '{"x": "a\\"b\nc"}'  // JS source: \\" then literal 0x0A
  const { cleaned, count } = cleanControlChars(input)
  expect(cleaned).toBe('{"x": "a\\"b\\nc"}')
  expect(count).toBe(1)
})

it('two consecutive backslashes inside string: escape state cancels', () => {
  // Input: {"x": "a\\\nb"}  — \\ is one escape pair, then raw 0x0A is in-string
  const input = '{"x": "a\\\\\nb"}'  // JS: backslash backslash then 0x0A
  const { cleaned, count } = cleanControlChars(input)
  expect(cleaned).toBe('{"x": "a\\\\\\nb"}')
  expect(count).toBe(1)
})

it('raw 0x0A is escaped only inside the string, not after it closes', () => {
  // First string has raw 0x0A; whitespace 0x0A between key/value is not in any string.
  const input = '{"a": "x\ny",\n"b": "z"}'
  const { cleaned, count } = cleanControlChars(input)
  expect(cleaned).toBe('{"a": "x\\ny",\n"b": "z"}')
  expect(count).toBe(1)
})
```

- [ ] **Step 2: Run tests to verify status**

Run: `cd skills/fix-script-failure && npx vitest run scripts/test/validate-plan.test.mjs`
Expected: tests should already PASS — the state machine in Task 2 was written to handle this. If any fail, the bug is in escape-state tracking; investigate before proceeding.

- [ ] **Step 3: Commit (test-only commit if tests passed without code change)**

```bash
git add skills/fix-script-failure/scripts/test/validate-plan.test.mjs
git commit -m "test(fix-script-failure): cover escape-state edge cases in cleaner"
```

If you had to modify `validate-plan.mjs` to make tests pass, include it in `git add`.

---

## Task 5: validateContract — required fields and types

**Files:**
- Modify: `skills/fix-script-failure/scripts/lib/validate-plan.mjs`
- Modify: `skills/fix-script-failure/scripts/test/validate-plan.test.mjs`

- [ ] **Step 1: Write failing tests**

Append to `validate-plan.test.mjs`:

```js
import { validateContract } from '../lib/validate-plan.mjs'

const VALID = {
  errorType: 'x', strategy: 'y', targetFile: 'z',
  locatorSnippet: 'a', oldValue: 'b', newValue: 'c', rationale: 'd',
  confidence: 0.5,
}

it('validateContract: valid plan returns ok=true', () => {
  expect(validateContract(VALID)).toEqual({ ok: true })
})

it('validateContract: missing required field returns error', () => {
  const { errorType, ...rest } = VALID
  const r = validateContract(rest)
  expect(r.ok).toBe(false)
  expect(r.error).toContain('errorType')
})

it('validateContract: non-string string-field returns error', () => {
  const r = validateContract({ ...VALID, locatorSnippet: 42 })
  expect(r.ok).toBe(false)
  expect(r.error).toContain('locatorSnippet')
})

it('validateContract: non-number confidence returns error', () => {
  const r = validateContract({ ...VALID, confidence: '0.5' })
  expect(r.ok).toBe(false)
  expect(r.error).toContain('confidence')
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd skills/fix-script-failure && npx vitest run scripts/test/validate-plan.test.mjs`
Expected: 4 new tests FAIL — `validateContract` is not exported.

- [ ] **Step 3: Implement validateContract**

Append to `validate-plan.mjs`:

```js
const STRING_FIELDS = [
  'errorType', 'strategy', 'targetFile', 'locatorSnippet',
  'oldValue', 'newValue', 'rationale',
]

export function validateContract(plan) {
  for (const f of STRING_FIELDS) {
    if (!(f in plan)) return { ok: false, error: `missing required field: ${f}` }
    if (typeof plan[f] !== 'string') return { ok: false, error: `field ${f} must be string, got ${typeof plan[f]}` }
  }
  if (!('confidence' in plan)) return { ok: false, error: 'missing required field: confidence' }
  if (typeof plan.confidence !== 'number') return { ok: false, error: `field confidence must be number, got ${typeof plan.confidence}` }
  return { ok: true }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd skills/fix-script-failure && npx vitest run scripts/test/validate-plan.test.mjs`
Expected: PASS (16 tests total).

- [ ] **Step 5: Commit**

```bash
git add skills/fix-script-failure/scripts/lib/validate-plan.mjs \
        skills/fix-script-failure/scripts/test/validate-plan.test.mjs
git commit -m "feat(fix-script-failure): validateContract checks required fields and types"
```

---

## Task 6: CLI entry — read, clean, parse, validate, atomic write

**Files:**
- Modify: `skills/fix-script-failure/scripts/lib/validate-plan.mjs`

- [ ] **Step 1: Implement the CLI main guard**

Append to `validate-plan.mjs` (after the helpers):

```js
import { readFileSync, writeFileSync, renameSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

function main(argv) {
  const path = argv[2]
  if (!path) {
    process.stderr.write('Usage: validate-plan.mjs <fix_plan_raw.json>\n')
    process.exit(2)
  }

  const raw = readFileSync(path, 'utf8')
  const { cleaned, count } = cleanControlChars(raw)

  let parsed
  try {
    parsed = JSON.parse(cleaned)
  } catch (err) {
    process.stderr.write(`[validate-plan] JSON parse error after clean: ${err.message}\n`)
    process.exit(1)
  }

  const contract = validateContract(parsed)
  if (!contract.ok) {
    process.stderr.write(`[validate-plan] contract violation: ${contract.error}\n`)
    process.exit(1)
  }

  const reEmitted = JSON.stringify(parsed, null, 2) + '\n'
  const tmp = `${path}.tmp`
  writeFileSync(tmp, reEmitted, 'utf8')
  renameSync(tmp, path)

  if (count > 0) {
    process.stderr.write(`[validate-plan] re-encoded ${count} control char(s) inside string fields\n`)
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main(process.argv)
}
```

- [ ] **Step 2: Run existing tests to confirm no regression**

Run: `cd skills/fix-script-failure && npx vitest run scripts/test/validate-plan.test.mjs`
Expected: PASS (16 tests — pure-fn tests still green; CLI is not yet tested).

- [ ] **Step 3: Commit**

```bash
git add skills/fix-script-failure/scripts/lib/validate-plan.mjs
git commit -m "feat(fix-script-failure): validate-plan CLI entry with atomic write"
```

---

## Task 7: CLI subprocess smoke test

**Files:**
- Modify: `skills/fix-script-failure/scripts/test/validate-plan.test.mjs`

- [ ] **Step 1: Write failing tests**

In `validate-plan.test.mjs`, add the new imports to the existing import block at the top of the file (do NOT scatter `import` statements at the bottom):

```js
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
```

Then append the helper and test bodies at the bottom of the file:

```js
const CLI = fileURLToPath(new URL('../lib/validate-plan.mjs', import.meta.url))

function runCli(filePath) {
  return spawnSync(process.execPath, [CLI, filePath], { encoding: 'utf8' })
}

it('CLI: clean input → exit 0, file unchanged in semantics', () => {
  const dir = mkdtempSync(join(tmpdir(), 'vp-'))
  const file = join(dir, 'fix_plan_raw.json')
  const obj = {
    errorType: 'x', strategy: 'y', targetFile: 'z',
    locatorSnippet: 'snippet', oldValue: 'a', newValue: 'b', rationale: 'r',
    confidence: 0.7,
  }
  writeFileSync(file, JSON.stringify(obj, null, 2) + '\n')

  const r = runCli(file)
  expect(r.status).toBe(0)
  expect(r.stderr).toBe('')

  const reparsed = JSON.parse(readFileSync(file, 'utf8'))
  expect(reparsed).toEqual(obj)
  rmSync(dir, { recursive: true, force: true })
})

it('CLI: raw 0x0A in locatorSnippet → exit 0, output round-trips, stderr warns', () => {
  const dir = mkdtempSync(join(tmpdir(), 'vp-'))
  const file = join(dir, 'fix_plan_raw.json')
  // Hand-build invalid JSON with a raw 0x0A inside the locatorSnippet string
  const bad = '{"errorType":"x","strategy":"y","targetFile":"z",' +
              '"locatorSnippet":"line1\nline2",' +  // raw 0x0A here
              '"oldValue":"a","newValue":"b","rationale":"r","confidence":0.5}'
  writeFileSync(file, bad)

  const r = runCli(file)
  expect(r.status).toBe(0)
  expect(r.stderr).toContain('re-encoded 1 control char')

  // File now parseable, locatorSnippet string content equals the original
  const reparsed = JSON.parse(readFileSync(file, 'utf8'))
  expect(reparsed.locatorSnippet).toBe('line1\nline2')  // JS string with one 0x0A
  rmSync(dir, { recursive: true, force: true })
})

it('CLI: missing required field → exit 1, stderr explains', () => {
  const dir = mkdtempSync(join(tmpdir(), 'vp-'))
  const file = join(dir, 'fix_plan_raw.json')
  writeFileSync(file, JSON.stringify({ errorType: 'x' }))

  const r = runCli(file)
  expect(r.status).toBe(1)
  expect(r.stderr).toContain('contract violation')
  rmSync(dir, { recursive: true, force: true })
})

it('CLI: structurally malformed JSON → exit 1', () => {
  const dir = mkdtempSync(join(tmpdir(), 'vp-'))
  const file = join(dir, 'fix_plan_raw.json')
  writeFileSync(file, '{"a": 1,}')  // trailing comma

  const r = runCli(file)
  expect(r.status).toBe(1)
  expect(r.stderr).toContain('JSON parse error')
  rmSync(dir, { recursive: true, force: true })
})
```

- [ ] **Step 2: Run tests to verify they pass**

Run: `cd skills/fix-script-failure && npx vitest run scripts/test/validate-plan.test.mjs`
Expected: PASS (20 tests — CLI guard from Task 6 makes all four pass).

- [ ] **Step 3: Commit**

```bash
git add skills/fix-script-failure/scripts/test/validate-plan.test.mjs
git commit -m "test(fix-script-failure): subprocess smoke tests for validate-plan CLI"
```

---

## Task 8: Wire validate-plan into phase2.sh + integration test

**Files:**
- Modify: `skills/fix-script-failure/scripts/phase2.sh`
- Modify: `skills/fix-script-failure/scripts/test/phase2.test.mjs`

- [ ] **Step 1: Write the failing integration test**

Append to `skills/fix-script-failure/scripts/test/phase2.test.mjs`:

```js
// --- --post: raw 0x0A in fix_plan_raw.json is re-encoded by validate-plan ---
it('--post: raw 0x0A in locatorSnippet is cleaned, fix_plan.json round-trips', async () => {
  const runDir = await makeRunDir(0)
  // Hand-build invalid JSON: raw 0x0A inside locatorSnippet
  const bad = '{"errorType":"xpath_text_mismatch","strategy":"update_label",' +
              '"targetFile":"regression/login.spec.js",' +
              '"locatorSnippet":"await $(\'//div\').click()\nawait $(\'//btn\').click()",' +
              '"oldValue":"Login","newValue":"Sign In",' +
              '"rationale":"renamed","confidence":0.9}'
  await writeFile(join(runDir, 'context', 'fix_plan_raw.json'), bad)

  const result = spawnSync('bash', [SCRIPT, runDir, '--post'], {
    encoding: 'utf8',
    env: { ...process.env, SKILL_ROOT },
  })

  expect(result.status).toBe(0)
  expect(result.stdout).toContain('PHASE2_POST_DONE')

  // fix_plan.json must round-trip through strict JSON parsing
  const fixPlanRaw = await readFile(join(runDir, 'context', 'fix_plan.json'), 'utf8')
  const parsed = JSON.parse(fixPlanRaw)
  expect(parsed.locatorSnippet).toContain('\n')        // post-parse JS string has 0x0A
  expect(parsed.locatorSnippet).toContain('//div')
  expect(parsed.locatorSnippet).toContain('//btn')

  await rm(runDir, { recursive: true, force: true })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd skills/fix-script-failure && npx vitest run scripts/test/phase2.test.mjs`
Expected: the new test FAILs — `bash phase2.sh --post` errors at the `jq` required-fields loop because `jq -r` on the raw input still parses (jq is permissive) but downstream `jq '. + {...}'` may emit raw bytes verbatim into `fix_plan.json`. Either way, the round-trip assertion fails because validate-plan isn't wired in yet.

- [ ] **Step 3: Wire validate-plan into phase2.sh**

In `skills/fix-script-failure/scripts/phase2.sh`, between the existing `jq empty` check (line 27) and the `required_fields=` line (line 33), insert:

```bash
  # Defensively re-encode raw control chars inside JSON string literals.
  # See scripts/lib/validate-plan.mjs and docs/superpowers/specs/2026-05-07-fix-plan-json-encoding-design.md
  node "$SCRIPT_DIR/lib/validate-plan.mjs" "$RAW_PLAN"
```

The `set -euo pipefail` at the top of the script will abort the run if validate-plan exits non-zero, propagating any structural-JSON or contract failure to the caller.

- [ ] **Step 4: Run test to verify it passes**

Run: `cd skills/fix-script-failure && npx vitest run scripts/test/phase2.test.mjs`
Expected: PASS (all phase2 tests, including the new round-trip test).

- [ ] **Step 5: Run the whole test suite to catch regressions**

Run: `npm test` (from repo root, falling back to `cd skills/fix-script-failure && npx vitest run` if root npm test does not target this skill).
Expected: PASS — no regressions in adjacent tests.

- [ ] **Step 6: Commit**

```bash
git add skills/fix-script-failure/scripts/phase2.sh \
        skills/fix-script-failure/scripts/test/phase2.test.mjs
git commit -m "feat(fix-script-failure): run validate-plan in phase2.sh post-mode"
```

---

## Task 9: Cross-reference comment near required_fields

**Files:**
- Modify: `skills/fix-script-failure/scripts/phase2.sh`

- [ ] **Step 1: Add the cross-ref comment**

In `phase2.sh`, immediately above the `required_fields=(...)` line (currently line 33, now shifted by Task 8's insertion), add:

```bash
  # NOTE: keep this list in sync with STRING_FIELDS in scripts/lib/validate-plan.mjs.
  # Required-field presence is checked by both layers; types are checked only by the validator.
```

- [ ] **Step 2: Sanity-run phase2 tests**

Run: `cd skills/fix-script-failure && npx vitest run scripts/test/phase2.test.mjs`
Expected: PASS — comment-only change.

- [ ] **Step 3: Commit**

```bash
git add skills/fix-script-failure/scripts/phase2.sh
git commit -m "docs(fix-script-failure): cross-ref validate-plan from phase2.sh"
```

---

## Task 10: Final verification

- [ ] **Step 1: Run the full repo test suite**

Run: `npm test`
Expected: all tests pass (vitest + bash). If any non-related test fails, investigate before declaring done.

- [ ] **Step 2: Manual smoke test against the original repro**

```bash
# Build a fix_plan_raw.json with a literal 0x0A and run phase2 against it.
RUN_DIR=$(mktemp -d)
mkdir -p "$RUN_DIR/context"
cat > "$RUN_DIR/context/init.json" <<'EOF'
{"tcId":"TC-X","safeTc":"TC-X","specFile":"r/x.spec.js","errorMsg":"e","baseUrl":"https://e","branch":"b","specRepo":"/tmp/x"}
EOF
cat > "$RUN_DIR/context/iteration.json" <<'EOF'
{"current":0,"max":3,"history":[]}
EOF
printf '{"errorType":"x","strategy":"y","targetFile":"z","locatorSnippet":"a\nb","oldValue":"o","newValue":"n","rationale":"r","confidence":0.5}' \
  > "$RUN_DIR/context/fix_plan_raw.json"

bash skills/fix-script-failure/scripts/phase2.sh "$RUN_DIR" --post

# Round-trip check on the cleaned output:
jq -c . "$RUN_DIR/context/fix_plan.json" | jq . >/dev/null && echo "ROUND-TRIP OK"

rm -rf "$RUN_DIR"
```

Expected output:

```
[validate-plan] re-encoded 1 control char(s) inside string fields
PHASE2_POST_DONE
ROUND-TRIP OK
```

- [ ] **Step 3: Push and open PR**

```bash
git push -u origin fix/fix-batch-worktree-and-spec-path
gh pr create --base main --title "feat(fix-script-failure): defensive validate-plan for raw control chars" \
  --body "$(cat <<'EOF'
## Summary
- New `scripts/lib/validate-plan.mjs` re-encodes raw 0x00-0x1F bytes inside JSON string literals before phase2 stores `fix_plan.json`.
- Wired into `phase2.sh --post` between the `jq empty` parseability check and the required-fields loop.
- `progress.json` entries embedding `fix_plan` now always survive `jq -c | jq .` round-trips.

## Spec
- `docs/superpowers/specs/2026-05-07-fix-plan-json-encoding-design.md` (commit `6b27a97`)

## Test plan
- [ ] `npm test` from repo root — vitest + bash suites green
- [ ] Manual repro: write a `fix_plan_raw.json` with a literal 0x0A, run `phase2.sh --post`, confirm `jq -c | jq .` succeeds on the resulting `fix_plan.json`
EOF
)"
```

> Note: the current branch in this worktree is `fix/fix-batch-worktree-and-spec-path`. If the merge target should be a different base than `main`, adjust `--base`.

---

## Summary checklist

- [ ] validate-plan.mjs created with `cleanControlChars` + `validateContract` + CLI main
- [ ] All 20 unit + smoke tests pass
- [ ] phase2.sh invokes validate-plan between `jq empty` and `required_fields`
- [ ] phase2.test.mjs has new end-to-end test for raw-0x0A handling
- [ ] Cross-reference comment in phase2.sh
- [ ] Manual repro round-trips clean
- [ ] PR opened
