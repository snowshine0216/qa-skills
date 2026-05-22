# Strategy-Knowledge Post-Stage-A Polish Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Land the four verify-bullet polish fixes on PR #211 as a 4-commit stack — cross_functional count breakdown in reindex/list summaries, an ADR-0002 explanation in `--min-overlap` help text, a skill-wide `expectValue` argparse helper applied across 5 cmd files / 19 flags, and regression tests so the silent-fallthrough pattern cannot return.

**Architecture:** Single new pure helper `skills/strategy-knowledge/scripts/lib/expectValue.mjs` (~20 LOC) imported by all five `cmd-*.mjs` entry points. Every value-taking flag uses `const r = expectValue(args, i, '--foo'); foo = r.value; i = r.nextIndex` inside a try/catch that maps `RequiredValueError` → `process.exit(2)`. ADR-0005 (already drafted on disk) pins the skill-wide convention. Help-text changes are locked with `toMatch` assertions in matching subprocess tests, accepting the partial-red intermediate-commit window per the spec's Q7/B decision.

**Tech Stack:** Node 22 ESM, native `fetch` (unused here), vitest, `spawnSync` for CLI smoke, `mkdtempSync` for fs integration. No new dependencies. No mocking — all I/O at real boundaries per `CLAUDE.md`.

---

## Pre-flight Context

**Current branch:** `autodev/xf-augmentation-feature` (the PR #211 branch — push commits directly here; no new PR).

**Files already on disk but uncommitted (per git status):**

- `docs/adr/0005-cli-argparse-convention-for-strategy-knowledge.md` — fully drafted during grilling pass; reading confirmed it matches the spec exactly. **Do NOT rewrite.** Stage and commit as-is in Task 26.

**Files NOT on disk yet** (will be created by this plan):

- `skills/strategy-knowledge/scripts/lib/expectValue.mjs`
- All seven new test files in `skills/strategy-knowledge/scripts/test/`.

**Commit shape (per spec §8):**

| # | Commit message | Tasks |
| - | -------------- | ----- |
| 1 | `test(strategy-knowledge): red-phase tests for skill-wide argparse hardening` | T1–T8 |
| 2 | `feat(strategy-knowledge): expectValue helper + apply across 5 cmd files + exit-code unification` | T9–T16 |
| 3 | `feat(strategy-knowledge): cross_functional count breakdown in reindex/list summaries` | T17–T22 |
| 4 | `docs(strategy-knowledge): help-text updates + ADR-0005 argparse convention` | T23–T28 |

**Partial-red intermediate state is expected and accepted** (spec §6, Q7/B): commits 1 and 3 ship with help-text `toMatch` assertions still red; commit 4 closes them. Branch-level TDD, not commit-level.

**Test runner cwd:** `cd skills/strategy-knowledge`. Run `npm test` for the full suite. Run a single file via `npx vitest run scripts/test/<file>.test.mjs`. Test files in this skill use vitest's auto-discovery — no glob config needed.

---

## File Structure

**New files (8):**

| Path | Purpose | Created in commit |
| ---- | ------- | ----------------- |
| `skills/strategy-knowledge/scripts/lib/expectValue.mjs` | Pure helper. `expectValue(args, i, flag) → { value, nextIndex }` or throws `RequiredValueError` (exitCode 2). | 2 |
| `skills/strategy-knowledge/scripts/test/expectValue.test.mjs` | Unit tests: happy / end-of-args / next-arg-is-flag / err.exitCode + err.flag. | 1 |
| `skills/strategy-knowledge/scripts/test/cmd-retrieve.requiresValue.test.mjs` | Subprocess smoke for all 6 value-taking flags + `--help` ADR-0002 assertions. | 1 |
| `skills/strategy-knowledge/scripts/test/cmd-list.requiresValue.test.mjs` | Subprocess smoke for `--type`, `--tag`, `--status` missing-value cases. | 1 |
| `skills/strategy-knowledge/scripts/test/cmd-collect.requiresValue.test.mjs` | Subprocess smoke for `--source`, `--run` missing-value AND missing-flag-entirely (Q4 case, exit 2). | 1 |
| `skills/strategy-knowledge/scripts/test/cmd-fuse.requiresValue.test.mjs` | Subprocess smoke for `--source`, `--run`, `--fuse-output` missing-value + canary that existing `manifest missing → exit 1` downstream-IO still exits 1. | 1 |
| `skills/strategy-knowledge/scripts/test/cmd-reindex.crossFunctionalCount.test.mjs` | Integration: 1 domain + 1 operational + 2 cross_functional → assert `(1 domain, 1 operational, 2 cross_functional)` summary + header-comment `cross_functional/` assertion. | 3 |
| `skills/strategy-knowledge/scripts/test/cmd-list.crossFunctionalCount.test.mjs` | Integration: assert unfiltered breakdown shape; assert `--type cross_functional` produces the existing `(type: cross_functional)` shape (Q8/A asymmetry). Includes `toMatch(/cross_functional/)` against `--help`. | 3 |

**Modified files (7):**

| Path | Change | Modified in commit |
| ---- | ------ | ------------------ |
| `skills/strategy-knowledge/scripts/lib/cmd-reindex.mjs` | Add `xfCount` derivation; summary `console.log` to include `Z cross_functional`; header comment expanded. | 3 (summary) + 4 (header comment) |
| `skills/strategy-knowledge/scripts/lib/cmd-list.mjs` | Replace 3 inline argparse blocks with `expectValue()` in try/catch. Help text `--type` enum. Summary count breakdown when unfiltered. | 2 (argparse) + 3 (summary) + 4 (help text) |
| `skills/strategy-knowledge/scripts/lib/cmd-retrieve.mjs` | Replace 6 inline argparse blocks with `expectValue()` in try/catch. Add 2 help-text lines under `--min-overlap` explaining ADR-0002 atomic tokenization. | 2 (argparse) + 4 (help text) |
| `skills/strategy-knowledge/scripts/lib/cmd-compile.mjs` | Replace 5 inline argparse blocks with `expectValue()` in try/catch. Change lines 55-58 + 60-62 from `process.exit(1)` to `process.exit(2)`. | 2 |
| `skills/strategy-knowledge/scripts/lib/cmd-collect.mjs` | Replace 2 inline argparse blocks with `expectValue()` in try/catch. Change line 46 from `process.exit(1)` to `process.exit(2)`. | 2 |
| `skills/strategy-knowledge/scripts/lib/cmd-fuse.mjs` | Inline local `parseArgs()` (lines 28-34) to canonical `for (let i = 0; ...)` shape with `expectValue()`. Change line 37 `exit(1)` → `exit(2)`. | 2 |
| `skills/strategy-knowledge/scripts/test/cmd-compile.target.test.mjs` | Extend with 3 cases: `--target` at end-of-args (exit 2), `--target --source X` value-stolen (exit 2 + `(got '--source')`), missing `--source` entirely (exit 2 unified per Q4/A). | 1 |

**Already on disk (commit only):**

- `docs/adr/0005-cli-argparse-convention-for-strategy-knowledge.md` — staged and committed in Task 26.

---

# Commit 1: Red-phase tests for argparse hardening

Goal: every argparse test we will turn green in commit 2 is written and demonstrably failing first. Plus extend `cmd-compile.target.test.mjs` with three cases that demonstrate the silent-fallthrough today.

### Task 1: Write expectValue.test.mjs (red — helper does not exist yet)

**Files:**
- Create: `skills/strategy-knowledge/scripts/test/expectValue.test.mjs`

- [ ] **Step 1: Write the failing test file**

```js
// skills/strategy-knowledge/scripts/test/expectValue.test.mjs
import { describe, it, expect } from 'vitest'
import { expectValue, RequiredValueError } from '../lib/expectValue.mjs'

describe('expectValue helper (ADR-0005)', () => {
  it('returns { value, nextIndex } when the slot after the flag is a real value', () => {
    const r = expectValue(['--foo', 'bar'], 0, '--foo')
    expect(r).toEqual({ value: 'bar', nextIndex: 1 })
  })

  it('handles flag at non-zero index', () => {
    const r = expectValue(['kbpath', '--foo', 'bar'], 1, '--foo')
    expect(r).toEqual({ value: 'bar', nextIndex: 2 })
  })

  it('throws RequiredValueError when the flag is at end of args (no value slot)', () => {
    expect(() => expectValue(['--foo'], 0, '--foo')).toThrow(RequiredValueError)
    try { expectValue(['--foo'], 0, '--foo') } catch (err) {
      expect(err.message).toBe('Error: --foo requires a value')
      expect(err.flag).toBe('--foo')
      expect(err.exitCode).toBe(2)
    }
  })

  it('throws RequiredValueError when the next slot is another flag (value stolen)', () => {
    expect(() => expectValue(['--foo', '--bar'], 0, '--foo')).toThrow(RequiredValueError)
    try { expectValue(['--foo', '--bar'], 0, '--foo') } catch (err) {
      expect(err.message).toBe("Error: --foo requires a value (got '--bar')")
      expect(err.flag).toBe('--foo')
      expect(err.exitCode).toBe(2)
    }
  })

  it('treats values that merely contain "--" but do not start with it as valid', () => {
    const r = expectValue(['--foo', 'a--b'], 0, '--foo')
    expect(r).toEqual({ value: 'a--b', nextIndex: 1 })
  })

  it('treats single-dash values (negative numbers, -h-like) as valid values', () => {
    const r = expectValue(['--limit', '-5'], 0, '--limit')
    expect(r).toEqual({ value: '-5', nextIndex: 1 })
  })
})
```

- [ ] **Step 2: Run the test file to verify it fails**

Run: `cd skills/strategy-knowledge && npx vitest run scripts/test/expectValue.test.mjs`
Expected: FAIL with `Cannot find module '../lib/expectValue.mjs'` or similar import error.

### Task 2: Extend cmd-compile.target.test.mjs with 3 argparse cases (red)

**Files:**
- Modify: `skills/strategy-knowledge/scripts/test/cmd-compile.target.test.mjs`

- [ ] **Step 1: Append three new test cases to the existing `describe` block (just before the closing `})` on line 108)**

Insert this block after the existing AC-CC-6 `--help` test and before the closing `})`:

```js
  it('AC-EV-1: --target at end of args exits 2 with "--target requires a value"', () => {
    const { root, kb } = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb,
        '--source', 'qa-browser-test', '--run', 'BCIN-1',
        '--target',
      ], { env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' }, encoding: 'utf8', timeout: 15000 })
      expect(r.status).toBe(2)
      expect(r.stderr).toMatch(/--target requires a value/)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('AC-EV-2: --target followed by another flag exits 2 with "(got \'--source\')"', () => {
    const { root, kb } = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb,
        '--target', '--source', 'qa-browser-test', '--run', 'BCIN-1',
      ], { env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' }, encoding: 'utf8', timeout: 15000 })
      expect(r.status).toBe(2)
      expect(r.stderr).toMatch(/--target requires a value \(got '--source'\)/)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('AC-EU-1 (Q4 exit-code unification): missing --source / --run exits 2 (was 1)', () => {
    const { root, kb } = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb],
        { env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' }, encoding: 'utf8', timeout: 15000 })
      expect(r.status).toBe(2)
      expect(r.stderr).toMatch(/--source and --run are required/)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
```

- [ ] **Step 2: Run the file to verify the 3 new cases fail**

Run: `cd skills/strategy-knowledge && npx vitest run scripts/test/cmd-compile.target.test.mjs`
Expected: 3 new tests FAIL. AC-EV-1 fails because today `--target` at end-of-args silently falls through to the downstream `Error: --source and --run are required` (exit 1, not 2). AC-EV-2 fails for the same fall-through reason. AC-EU-1 fails because today the missing-flag-entirely case exits 1. The 6 pre-existing tests must still PASS.

### Task 3: Write cmd-retrieve.requiresValue.test.mjs (red)

**Files:**
- Create: `skills/strategy-knowledge/scripts/test/cmd-retrieve.requiresValue.test.mjs`

- [ ] **Step 1: Write the failing test file**

```js
// skills/strategy-knowledge/scripts/test/cmd-retrieve.requiresValue.test.mjs
import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const CMD = resolve(SCRIPT_DIR, '../lib/cmd-retrieve.mjs')
const NODE = process.execPath

function setupKb() {
  const kb = mkdtempSync(join(tmpdir(), 'cmd-retrieve-rv-'))
  mkdirSync(join(kb, 'domain'), { recursive: true })
  return kb
}

const FLAGS = ['--query', '--limit', '--type', '--exclude-type', '--keywords', '--min-overlap']

describe('cmd-retrieve argparse hardening (ADR-0005)', () => {
  for (const flag of FLAGS) {
    it(`${flag} at end of args exits 2 with "${flag} requires a value"`, () => {
      const kb = setupKb()
      try {
        const r = spawnSync(NODE, [CMD, kb, flag], { encoding: 'utf8', timeout: 15000 })
        expect(r.status).toBe(2)
        expect(r.stderr).toMatch(new RegExp(`${flag} requires a value`))
      } finally {
        rmSync(kb, { recursive: true, force: true })
      }
    })

    it(`${flag} followed by another flag exits 2 with "(got '<flag>')"`, () => {
      const kb = setupKb()
      try {
        const r = spawnSync(NODE, [CMD, kb, flag, '--json'],
          { encoding: 'utf8', timeout: 15000 })
        expect(r.status).toBe(2)
        expect(r.stderr).toMatch(new RegExp(`${flag} requires a value \\(got '--json'\\)`))
      } finally {
        rmSync(kb, { recursive: true, force: true })
      }
    })
  }

  it('--help text mentions ADR-0002 atomic tokenization', () => {
    const r = spawnSync(NODE, [CMD, '--help'], { encoding: 'utf8', timeout: 10000 })
    expect(r.status).toBe(0)
    expect(r.stdout).toMatch(/ADR-0002/)
    expect(r.stdout).toMatch(/personal-view/)
  })
})
```

- [ ] **Step 2: Run to verify failure**

Run: `cd skills/strategy-knowledge && npx vitest run scripts/test/cmd-retrieve.requiresValue.test.mjs`
Expected: All 13 cases FAIL — the 12 flag-permutation cases fail because today missing-value silently falls through (eventually exiting with the multi-input gate or enum check), and the help-text case fails because ADR-0002 / personal-view aren't in `--help` yet.

### Task 4: Write cmd-list.requiresValue.test.mjs (red)

**Files:**
- Create: `skills/strategy-knowledge/scripts/test/cmd-list.requiresValue.test.mjs`

- [ ] **Step 1: Write the failing test file**

```js
// skills/strategy-knowledge/scripts/test/cmd-list.requiresValue.test.mjs
import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const CMD = resolve(SCRIPT_DIR, '../lib/cmd-list.mjs')
const NODE = process.execPath

function setupKb() {
  const kb = mkdtempSync(join(tmpdir(), 'cmd-list-rv-'))
  writeFileSync(join(kb, '_catalog.json'),
    JSON.stringify({ schema_version: 1, content_hash: 'x', entries: [] }))
  return kb
}

const FLAGS = ['--type', '--tag', '--status']

describe('cmd-list argparse hardening (ADR-0005)', () => {
  for (const flag of FLAGS) {
    it(`${flag} at end of args exits 2 with "${flag} requires a value"`, () => {
      const kb = setupKb()
      try {
        const r = spawnSync(NODE, [CMD, kb, flag], { encoding: 'utf8', timeout: 15000 })
        expect(r.status).toBe(2)
        expect(r.stderr).toMatch(new RegExp(`${flag} requires a value`))
      } finally {
        rmSync(kb, { recursive: true, force: true })
      }
    })

    it(`${flag} followed by another flag exits 2`, () => {
      // Pick a foreign flag that isn't this one, to demonstrate "stolen by flag".
      const other = flag === '--type' ? '--tag' : '--type'
      const kb = setupKb()
      try {
        const r = spawnSync(NODE, [CMD, kb, flag, other, 'x'],
          { encoding: 'utf8', timeout: 15000 })
        expect(r.status).toBe(2)
        expect(r.stderr).toMatch(new RegExp(`${flag} requires a value \\(got '${other}'\\)`))
      } finally {
        rmSync(kb, { recursive: true, force: true })
      }
    })
  }
})
```

- [ ] **Step 2: Run to verify failure**

Run: `cd skills/strategy-knowledge && npx vitest run scripts/test/cmd-list.requiresValue.test.mjs`
Expected: All 6 cases FAIL — today `cmd-list.mjs` silently swallows `--type` at end of args and proceeds with `typeFilter = null`.

### Task 5: Write cmd-collect.requiresValue.test.mjs (red, includes Q4 missing-flag-entirely case)

**Files:**
- Create: `skills/strategy-knowledge/scripts/test/cmd-collect.requiresValue.test.mjs`

- [ ] **Step 1: Write the failing test file**

```js
// skills/strategy-knowledge/scripts/test/cmd-collect.requiresValue.test.mjs
import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const CMD = resolve(SCRIPT_DIR, '../lib/cmd-collect.mjs')
const NODE = process.execPath

function setupKb() {
  const kb = mkdtempSync(join(tmpdir(), 'cmd-collect-rv-'))
  return kb
}

describe('cmd-collect argparse hardening (ADR-0005)', () => {
  for (const flag of ['--source', '--run']) {
    it(`${flag} at end of args exits 2 with "${flag} requires a value"`, () => {
      const kb = setupKb()
      try {
        const r = spawnSync(NODE, [CMD, kb, flag], { encoding: 'utf8', timeout: 15000 })
        expect(r.status).toBe(2)
        expect(r.stderr).toMatch(new RegExp(`${flag} requires a value`))
      } finally {
        rmSync(kb, { recursive: true, force: true })
      }
    })

    it(`${flag} followed by another flag exits 2`, () => {
      const other = flag === '--source' ? '--run' : '--source'
      const kb = setupKb()
      try {
        const r = spawnSync(NODE, [CMD, kb, flag, other, 'x'],
          { encoding: 'utf8', timeout: 15000 })
        expect(r.status).toBe(2)
        expect(r.stderr).toMatch(new RegExp(`${flag} requires a value \\(got '${other}'\\)`))
      } finally {
        rmSync(kb, { recursive: true, force: true })
      }
    })
  }

  it('AC-EU-1 (Q4 unification): missing --source / --run entirely exits 2 (was 1)', () => {
    const kb = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb], { encoding: 'utf8', timeout: 15000 })
      expect(r.status).toBe(2)
      expect(r.stderr).toMatch(/--source and --run are required/)
    } finally {
      rmSync(kb, { recursive: true, force: true })
    }
  })
})
```

- [ ] **Step 2: Run to verify failure**

Run: `cd skills/strategy-knowledge && npx vitest run scripts/test/cmd-collect.requiresValue.test.mjs`
Expected: All 5 cases FAIL (4 flag-permutation + the Q4 unification case). Today these exit 1 (downstream "--source and --run are required" fallthrough).

### Task 6: Write cmd-fuse.requiresValue.test.mjs (red — includes downstream-IO canary)

**Files:**
- Create: `skills/strategy-knowledge/scripts/test/cmd-fuse.requiresValue.test.mjs`

- [ ] **Step 1: Write the failing test file**

```js
// skills/strategy-knowledge/scripts/test/cmd-fuse.requiresValue.test.mjs
import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const CMD = resolve(SCRIPT_DIR, '../lib/cmd-fuse.mjs')
const NODE = process.execPath

function setupKb() {
  const kb = mkdtempSync(join(tmpdir(), 'cmd-fuse-rv-'))
  writeFileSync(join(kb, '_catalog.json'),
    JSON.stringify({ schema_version: 1, content_hash: 'x', entries: [] }))
  return kb
}

const FLAGS = ['--source', '--run', '--fuse-output']

describe('cmd-fuse argparse hardening (ADR-0005)', () => {
  for (const flag of FLAGS) {
    it(`${flag} at end of args exits 2 with "${flag} requires a value"`, () => {
      const kb = setupKb()
      try {
        const r = spawnSync(NODE, [CMD, kb, flag],
          { env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' }, encoding: 'utf8', timeout: 15000 })
        expect(r.status).toBe(2)
        expect(r.stderr).toMatch(new RegExp(`${flag} requires a value`))
      } finally {
        rmSync(kb, { recursive: true, force: true })
      }
    })
  }

  it('AC-EU-1 (Q4 unification): missing --source / --run entirely exits 2 (was 1)', () => {
    const kb = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb],
        { env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' }, encoding: 'utf8', timeout: 15000 })
      expect(r.status).toBe(2)
      expect(r.stderr).toMatch(/--source and --run/)
    } finally {
      rmSync(kb, { recursive: true, force: true })
    }
  })

  it('canary: downstream IO failure ("missing manifest") still exits 1, not 2', () => {
    // Replicates the existing cmd-fuse.test.mjs case but as an explicit assertion
    // that the argparse/runtime split holds after refactor.
    const kb = mkdtempSync(join(tmpdir(), 'cmd-fuse-canary-'))
    writeFileSync(join(kb, '_catalog.json'),
      JSON.stringify({ schema_version: 1, content_hash: 'x', entries: [] }))
    const rawDir = join(kb, 'raw', 'qa-browser-test', 'BCIN-2681')
    mkdirSync(rawDir, { recursive: true })
    const fuseOutFile = join(rawDir, 'llm_fuse_output.md')
    writeFileSync(fuseOutFile, 'content')
    try {
      const r = spawnSync(NODE, [CMD, kb,
        '--source', 'qa-browser-test', '--run', 'BCIN-2681',
        '--fuse-output', fuseOutFile,
      ], { env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' }, encoding: 'utf8', timeout: 15000 })
      expect(r.status).toBe(1)
      expect(r.stderr).toMatch(/missing manifest/i)
    } finally {
      rmSync(kb, { recursive: true, force: true })
    }
  })
})
```

- [ ] **Step 2: Run to verify failure**

Run: `cd skills/strategy-knowledge && npx vitest run scripts/test/cmd-fuse.requiresValue.test.mjs`
Expected: The 3 flag cases + the AC-EU-1 case FAIL (exit 1 today, want 2). The canary case PASSES today and must continue to pass after commit 2 (proves argparse/runtime split holds).

### Task 7: Run the full suite — confirm only the new red tests fail

- [ ] **Step 1: Run vitest in the skill**

Run: `cd skills/strategy-knowledge && npm test 2>&1 | tail -40`

Expected: Pre-existing tests pass. New red tests fail with the messages described above. Specifically:
- `expectValue.test.mjs` — all 6 cases fail at import (module not found).
- `cmd-compile.target.test.mjs` — 3 new cases fail; 6 pre-existing cases pass.
- `cmd-retrieve.requiresValue.test.mjs` — all 13 cases fail.
- `cmd-list.requiresValue.test.mjs` — all 6 cases fail.
- `cmd-collect.requiresValue.test.mjs` — all 5 cases fail.
- `cmd-fuse.requiresValue.test.mjs` — 4 cases fail, 1 canary passes.

If anything else is red, investigate before committing.

### Task 8: Commit commit-1

- [ ] **Step 1: Stage and commit**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills
git add skills/strategy-knowledge/scripts/test/expectValue.test.mjs \
        skills/strategy-knowledge/scripts/test/cmd-retrieve.requiresValue.test.mjs \
        skills/strategy-knowledge/scripts/test/cmd-list.requiresValue.test.mjs \
        skills/strategy-knowledge/scripts/test/cmd-collect.requiresValue.test.mjs \
        skills/strategy-knowledge/scripts/test/cmd-fuse.requiresValue.test.mjs \
        skills/strategy-knowledge/scripts/test/cmd-compile.target.test.mjs
git commit -m "$(cat <<'EOF'
test(strategy-knowledge): red-phase tests for skill-wide argparse hardening

Adds the failing tests that pin the ADR-0005 convention: every value-taking
flag across cmd-{compile,retrieve,list,collect,fuse}.mjs must exit 2 with a
"--flag requires a value" message on missing-value or value-stolen-by-next-flag.
Also extends cmd-compile.target.test.mjs with the Q4 exit-code unification case
(missing --source/--run flag entirely exits 2, was 1).

These tests are intentionally red on this commit; the helper and apply pass
land in commit 2.
EOF
)"
```

---

# Commit 2: expectValue helper + apply across 5 cmd files + exit-code unification

Goal: turn every test from commit 1 green (except help-text assertions tied to commit 4).

### Task 9: Create expectValue.mjs (turns Task 1 green)

**Files:**
- Create: `skills/strategy-knowledge/scripts/lib/expectValue.mjs`

- [ ] **Step 1: Write the helper**

```js
// skills/strategy-knowledge/scripts/lib/expectValue.mjs
//
// Pure helper: validate that the slot after a CLI flag holds a real value, not
// the next flag. Skill-wide convention per ADR-0005.
//
// Why not node:util.parseArgs (Node 22 stdlib)? Operator-facing error-message
// consistency — see docs/adr/0005-cli-argparse-convention-for-strategy-knowledge.md.
//
// Edge case: a value that starts with "--" is rejected (treated as a stolen
// next-flag). No flag in this skill legitimately accepts such a value.

export class RequiredValueError extends Error {
  constructor(flag, got) {
    super(got === undefined
      ? `Error: ${flag} requires a value`
      : `Error: ${flag} requires a value (got '${got}')`)
    this.flag = flag
    this.exitCode = 2
  }
}

export function expectValue(args, i, flag) {
  const next = args[i + 1]
  if (next === undefined) throw new RequiredValueError(flag, undefined)
  if (next.startsWith('--')) throw new RequiredValueError(flag, next)
  return { value: next, nextIndex: i + 1 }
}
```

- [ ] **Step 2: Run helper unit tests — must pass**

Run: `cd skills/strategy-knowledge && npx vitest run scripts/test/expectValue.test.mjs`
Expected: All 6 cases PASS.

### Task 10: Apply expectValue + try/catch to cmd-compile.mjs + exit-code unification

**Files:**
- Modify: `skills/strategy-knowledge/scripts/lib/cmd-compile.mjs` (lines 45-63)

- [ ] **Step 1: Add the import next to the other imports near the top**

Find this block at line 12-20:
```js
import { join, dirname, resolve } from 'node:path'
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { compile, compileFromLlmOutput, truncateRawContent, readRawFiles, loadCatalogSlugs, loadCatalogEntries, writeFusedArticle } from './articleCompiler.mjs'
import { ARTICLE_TYPES, isValidArticleType } from './articleFrontmatter.mjs'
import { buildCompilePrompt } from './compilePromptBuilder.mjs'
import { buildCompileManifest } from './compileManifestBuilder.mjs'
import { buildFuseManifest } from './fuseManifestBuilder.mjs'
import { buildFuseCompilePrompt } from './fusePromptBuilder.mjs'
```

Add one line at the bottom of the import block:
```js
import { expectValue, RequiredValueError } from './expectValue.mjs'
```

- [ ] **Step 2: Replace the argparse loop + the two `process.exit(1)` argparse branches**

Find lines 45-63:
```js
const args = process.argv.slice(3)
let source = null, runKey = null, llmOutputFile = null, fuseOutputFile = null, target = null
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--source' && args[i + 1]) source = args[++i]
  else if (args[i] === '--run' && args[i + 1]) runKey = args[++i]
  else if (args[i] === '--llm-output' && args[i + 1]) llmOutputFile = args[++i]
  else if (args[i] === '--fuse-output' && args[i + 1]) fuseOutputFile = args[++i]
  else if (args[i] === '--target' && args[i + 1]) target = args[++i]
}

if (!source || !runKey) {
  console.error('Error: --source and --run are required')
  usage()
  process.exit(1)
}
if (!JIRA_KEY_REGEX.test(runKey)) {
  console.error(`Error: invalid run key '${runKey}'. Expected Jira key format.`)
  process.exit(1)
}
```

Replace with:
```js
const args = process.argv.slice(3)
let source = null, runKey = null, llmOutputFile = null, fuseOutputFile = null, target = null
try {
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--source') { const r = expectValue(args, i, '--source'); source = r.value; i = r.nextIndex }
    else if (args[i] === '--run') { const r = expectValue(args, i, '--run'); runKey = r.value; i = r.nextIndex }
    else if (args[i] === '--llm-output') { const r = expectValue(args, i, '--llm-output'); llmOutputFile = r.value; i = r.nextIndex }
    else if (args[i] === '--fuse-output') { const r = expectValue(args, i, '--fuse-output'); fuseOutputFile = r.value; i = r.nextIndex }
    else if (args[i] === '--target') { const r = expectValue(args, i, '--target'); target = r.value; i = r.nextIndex }
  }
} catch (err) {
  if (err instanceof RequiredValueError) {
    console.error(err.message)
    process.exit(err.exitCode)
  }
  throw err
}

if (!source || !runKey) {
  console.error('Error: --source and --run are required')
  usage()
  process.exit(2)
}
if (!JIRA_KEY_REGEX.test(runKey)) {
  console.error(`Error: invalid run key '${runKey}'. Expected Jira key format.`)
  process.exit(2)
}
```

- [ ] **Step 3: Verify cmd-compile target tests pass**

Run: `cd skills/strategy-knowledge && npx vitest run scripts/test/cmd-compile.target.test.mjs`
Expected: All 9 cases PASS (6 pre-existing + 3 new from Task 2).

### Task 11: Apply expectValue + try/catch to cmd-retrieve.mjs

**Files:**
- Modify: `skills/strategy-knowledge/scripts/lib/cmd-retrieve.mjs` (imports + lines 50-59)

- [ ] **Step 1: Add the import below line 6**

Find:
```js
import { retrieve } from './wikiRetrieval.mjs'
import { ARTICLE_TYPES, isValidArticleType } from './articleFrontmatter.mjs'
```

Add after:
```js
import { expectValue, RequiredValueError } from './expectValue.mjs'
```

- [ ] **Step 2: Replace the argparse loop**

Find lines 50-59:
```js
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--query' && args[i + 1]) { query = args[++i] }
  else if (args[i] === '--limit' && args[i + 1]) { limit = parseInt(args[++i], 10) || 5 }
  else if (args[i] === '--type' && args[i + 1]) { type = args[++i] }
  else if (args[i] === '--exclude-type' && args[i + 1]) { excludeType = args[++i] }
  else if (args[i] === '--keywords' && args[i + 1]) { keywords = args[++i] }
  else if (args[i] === '--min-overlap' && args[i + 1]) { minOverlapRaw = args[++i] }
  else if (args[i] === '--include-universal') { includeUniversal = true }
  else if (args[i] === '--json') { jsonOutput = true }
}
```

Replace with:
```js
try {
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--query') { const r = expectValue(args, i, '--query'); query = r.value; i = r.nextIndex }
    else if (args[i] === '--limit') { const r = expectValue(args, i, '--limit'); limit = parseInt(r.value, 10) || 5; i = r.nextIndex }
    else if (args[i] === '--type') { const r = expectValue(args, i, '--type'); type = r.value; i = r.nextIndex }
    else if (args[i] === '--exclude-type') { const r = expectValue(args, i, '--exclude-type'); excludeType = r.value; i = r.nextIndex }
    else if (args[i] === '--keywords') { const r = expectValue(args, i, '--keywords'); keywords = r.value; i = r.nextIndex }
    else if (args[i] === '--min-overlap') { const r = expectValue(args, i, '--min-overlap'); minOverlapRaw = r.value; i = r.nextIndex }
    else if (args[i] === '--include-universal') { includeUniversal = true }
    else if (args[i] === '--json') { jsonOutput = true }
  }
} catch (err) {
  if (err instanceof RequiredValueError) {
    console.error(err.message)
    process.exit(err.exitCode)
  }
  throw err
}
```

- [ ] **Step 3: Verify the argparse cases pass (help-text cases still red, expected)**

Run: `cd skills/strategy-knowledge && npx vitest run scripts/test/cmd-retrieve.requiresValue.test.mjs`
Expected: 12 flag-permutation cases PASS. 1 help-text case FAILS (ADR-0002 not in --help yet — turns green in commit 4).

### Task 12: Apply expectValue + try/catch to cmd-list.mjs

**Files:**
- Modify: `skills/strategy-knowledge/scripts/lib/cmd-list.mjs` (imports + lines 30-34)

- [ ] **Step 1: Add import after line 7**

Find:
```js
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
```

Add after:
```js
import { expectValue, RequiredValueError } from './expectValue.mjs'
```

- [ ] **Step 2: Replace the argparse loop**

Find lines 30-34:
```js
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--type' && args[i + 1]) { typeFilter = args[++i] }
  else if (args[i] === '--tag' && args[i + 1]) { tagFilter = args[++i] }
  else if (args[i] === '--status' && args[i + 1]) { statusFilter = args[++i] }
}
```

Replace with:
```js
try {
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--type') { const r = expectValue(args, i, '--type'); typeFilter = r.value; i = r.nextIndex }
    else if (args[i] === '--tag') { const r = expectValue(args, i, '--tag'); tagFilter = r.value; i = r.nextIndex }
    else if (args[i] === '--status') { const r = expectValue(args, i, '--status'); statusFilter = r.value; i = r.nextIndex }
  }
} catch (err) {
  if (err instanceof RequiredValueError) {
    console.error(err.message)
    process.exit(err.exitCode)
  }
  throw err
}
```

- [ ] **Step 3: Verify**

Run: `cd skills/strategy-knowledge && npx vitest run scripts/test/cmd-list.requiresValue.test.mjs`
Expected: All 6 cases PASS.

### Task 13: Apply expectValue + try/catch to cmd-collect.mjs + exit-code unification

**Files:**
- Modify: `skills/strategy-knowledge/scripts/lib/cmd-collect.mjs` (lines 5 area imports + 35-45)

- [ ] **Step 1: Add the import after line 7**

Find:
```js
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { collect } from './rawCollector.mjs'
```

Add after:
```js
import { expectValue, RequiredValueError } from './expectValue.mjs'
```

- [ ] **Step 2: Replace argparse loop + change exit(1) → exit(2)**

Find lines 35-45:
```js
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--source' && args[i + 1]) { source = args[++i] }
  else if (args[i] === '--run' && args[i + 1]) { runKey = args[++i] }
}

if (!source || !runKey) {
  console.error('Error: --source and --run are required')
  console.error('')
  usage()
  process.exit(1)
}
```

Replace with:
```js
try {
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--source') { const r = expectValue(args, i, '--source'); source = r.value; i = r.nextIndex }
    else if (args[i] === '--run') { const r = expectValue(args, i, '--run'); runKey = r.value; i = r.nextIndex }
  }
} catch (err) {
  if (err instanceof RequiredValueError) {
    console.error(err.message)
    process.exit(err.exitCode)
  }
  throw err
}

if (!source || !runKey) {
  console.error('Error: --source and --run are required')
  console.error('')
  usage()
  process.exit(2)
}
```

- [ ] **Step 3: Verify**

Run: `cd skills/strategy-knowledge && npx vitest run scripts/test/cmd-collect.requiresValue.test.mjs`
Expected: All 5 cases PASS.

### Task 14: Inline parseArgs + apply expectValue + exit-code unification in cmd-fuse.mjs

**Files:**
- Modify: `skills/strategy-knowledge/scripts/lib/cmd-fuse.mjs` (imports + lines 28-37)

- [ ] **Step 1: Add the import after line 16**

Find:
```js
import { buildFuseManifest } from './fuseManifestBuilder.mjs'
import { buildFuseCompilePrompt } from './fusePromptBuilder.mjs'
import { writeFusedArticle, loadCatalogEntries } from './articleCompiler.mjs'
```

Add after:
```js
import { expectValue, RequiredValueError } from './expectValue.mjs'
```

- [ ] **Step 2: Inline the local `parseArgs` helper to the canonical for-loop shape**

Find lines 28-37:
```js
function parseArgs(argv) {
  const get = flag => {
    const i = argv.indexOf(flag)
    return i !== -1 && argv[i + 1] ? argv[i + 1] : null
  }
  return { source: get('--source'), runKey: get('--run'), fuseOutputFile: get('--fuse-output') }
}
const { source, runKey, fuseOutputFile } = parseArgs(process.argv.slice(3))
if (!source || !runKey) { console.error('Error: --source and --run required'); usage(); process.exit(1) }
```

Replace with:
```js
const args = process.argv.slice(3)
let source = null, runKey = null, fuseOutputFile = null
try {
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--source') { const r = expectValue(args, i, '--source'); source = r.value; i = r.nextIndex }
    else if (args[i] === '--run') { const r = expectValue(args, i, '--run'); runKey = r.value; i = r.nextIndex }
    else if (args[i] === '--fuse-output') { const r = expectValue(args, i, '--fuse-output'); fuseOutputFile = r.value; i = r.nextIndex }
  }
} catch (err) {
  if (err instanceof RequiredValueError) {
    console.error(err.message)
    process.exit(err.exitCode)
  }
  throw err
}
if (!source || !runKey) { console.error('Error: --source and --run required'); usage(); process.exit(2) }
```

- [ ] **Step 3: Verify cmd-fuse argparse tests pass AND existing cmd-fuse.test.mjs canary still passes**

Run: `cd skills/strategy-knowledge && npx vitest run scripts/test/cmd-fuse.requiresValue.test.mjs scripts/test/cmd-fuse.test.mjs`
Expected: All cases PASS — including the canary that `--fuse-output <path>` with missing manifest still exits 1 (downstream IO error, not argparse).

### Task 15: Run the full skill suite — only help-text assertions in commit-1's tests should be red now

- [ ] **Step 1: Run vitest**

Run: `cd skills/strategy-knowledge && npm test 2>&1 | tail -50`

Expected:
- All commit-1 argparse tests PASS.
- The single help-text assertion in `cmd-retrieve.requiresValue.test.mjs` (`expect(r.stdout).toMatch(/ADR-0002/)`) FAILS — closes in commit 4.
- Everything else PASSES (pre-existing 193+ tests).

If anything other than the documented help-text failure is red, do NOT commit — investigate.

### Task 16: Commit commit-2

- [ ] **Step 1: Stage and commit**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills
git add skills/strategy-knowledge/scripts/lib/expectValue.mjs \
        skills/strategy-knowledge/scripts/lib/cmd-compile.mjs \
        skills/strategy-knowledge/scripts/lib/cmd-retrieve.mjs \
        skills/strategy-knowledge/scripts/lib/cmd-list.mjs \
        skills/strategy-knowledge/scripts/lib/cmd-collect.mjs \
        skills/strategy-knowledge/scripts/lib/cmd-fuse.mjs
git commit -m "$(cat <<'EOF'
feat(strategy-knowledge): expectValue helper + apply across 5 cmd files + exit-code unification

Introduces lib/expectValue.mjs (15 LOC, pure, throws RequiredValueError with
exitCode 2) and applies it to every value-taking flag in cmd-compile/retrieve/
list/collect/fuse — 19 flags across 5 files. Inlines cmd-fuse's local parseArgs
helper to the canonical for-loop shape so all five files share one argparse
style.

Exit-code unification per ADR-0005: argparse failures (missing value,
value-stolen-by-next-flag, missing required flag, invalid enum) now exit 2;
runtime/IO failures (file not found, parse error, downstream LLM error)
continue to exit 1. The cmd-fuse "missing manifest -> exit 1" case is the
canary that proves the split holds.

The ADR-0002 help-text assertion in cmd-retrieve.requiresValue.test.mjs
remains red until commit 4.
EOF
)"
```

---

# Commit 3: cross_functional count breakdown in reindex/list summaries (self-contained red→green)

Goal: ship the count-breakdown feature as a single commit that contains both the new red tests and the green implementation.

### Task 17: Write cmd-reindex.crossFunctionalCount.test.mjs (red)

**Files:**
- Create: `skills/strategy-knowledge/scripts/test/cmd-reindex.crossFunctionalCount.test.mjs`

- [ ] **Step 1: Write the failing integration test**

```js
// skills/strategy-knowledge/scripts/test/cmd-reindex.crossFunctionalCount.test.mjs
import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const CMD = resolve(SCRIPT_DIR, '../lib/cmd-reindex.mjs')
const NODE = process.execPath

function writeArticle(path, type, slug, title) {
  writeFileSync(path,
    `---\ntitle: ${title}\ntype: ${type}\nstatus: published\ntags: [t]\nslug: ${slug}\n---\nbody`)
}

describe('cmd-reindex summary includes cross_functional count (Fix 1)', () => {
  it('summary reports (X domain, Y operational, Z cross_functional) — non-zero XF', () => {
    const kb = mkdtempSync(join(tmpdir(), 'cmd-reindex-xf-'))
    try {
      mkdirSync(join(kb, 'domain'), { recursive: true })
      mkdirSync(join(kb, 'operational'), { recursive: true })
      mkdirSync(join(kb, 'cross_functional'), { recursive: true })
      writeArticle(join(kb, 'domain', 'd1.md'), 'domain', 'd1', 'D1')
      writeArticle(join(kb, 'operational', 'o1.md'), 'operational', 'o1', 'O1')
      writeArticle(join(kb, 'cross_functional', 'x1.md'), 'cross_functional', 'x1', 'X1')
      writeArticle(join(kb, 'cross_functional', 'x2.md'), 'cross_functional', 'x2', 'X2')
      const r = spawnSync(NODE, [CMD, kb], { encoding: 'utf8', timeout: 15000 })
      expect(r.status).toBe(0)
      expect(r.stdout).toMatch(/Indexed 4 articles \(1 domain, 1 operational, 2 cross_functional\)\./)
    } finally {
      rmSync(kb, { recursive: true, force: true })
    }
  })

  it('summary reports cross_functional count even when zero XF articles exist', () => {
    const kb = mkdtempSync(join(tmpdir(), 'cmd-reindex-noxf-'))
    try {
      mkdirSync(join(kb, 'domain'), { recursive: true })
      mkdirSync(join(kb, 'operational'), { recursive: true })
      writeArticle(join(kb, 'domain', 'd1.md'), 'domain', 'd1', 'D1')
      writeArticle(join(kb, 'operational', 'o1.md'), 'operational', 'o1', 'O1')
      const r = spawnSync(NODE, [CMD, kb], { encoding: 'utf8', timeout: 15000 })
      expect(r.status).toBe(0)
      expect(r.stdout).toMatch(/Indexed 2 articles \(1 domain, 1 operational, 0 cross_functional\)\./)
    } finally {
      rmSync(kb, { recursive: true, force: true })
    }
  })

  it('header comment in cmd-reindex.mjs references cross_functional/ (locked by Q6)', () => {
    const src = readFileSync(CMD, 'utf8')
    expect(src).toMatch(/cross_functional/)
  })
})
```

- [ ] **Step 2: Run to verify failure**

Run: `cd skills/strategy-knowledge && npx vitest run scripts/test/cmd-reindex.crossFunctionalCount.test.mjs`
Expected: The two summary cases FAIL (current output omits `cross_functional`). The header-comment case also FAILS (`cross_functional` not in comment yet — turns green in commit 4).

### Task 18: Update cmd-reindex.mjs summary to include cross_functional count

**Files:**
- Modify: `skills/strategy-knowledge/scripts/lib/cmd-reindex.mjs` (lines 25-29)

- [ ] **Step 1: Add `xfCount` derivation and update the summary line**

Find lines 25-29:
```js
const domainCount = catalog.entries.filter(e => e.type === 'domain').length
const opCount = catalog.entries.filter(e => e.type === 'operational').length
const total = catalog.entries.length

console.log(`Indexed ${total} articles (${domainCount} domain, ${opCount} operational).${warnings.length > 0 ? ` ${warnings.length} warnings.` : ''}`)
```

Replace with:
```js
const domainCount = catalog.entries.filter(e => e.type === 'domain').length
const opCount = catalog.entries.filter(e => e.type === 'operational').length
const xfCount = catalog.entries.filter(e => e.type === 'cross_functional').length
const total = catalog.entries.length

console.log(`Indexed ${total} articles (${domainCount} domain, ${opCount} operational, ${xfCount} cross_functional).${warnings.length > 0 ? ` ${warnings.length} warnings.` : ''}`)
```

- [ ] **Step 2: Verify the two summary cases pass (header-comment case still red, expected)**

Run: `cd skills/strategy-knowledge && npx vitest run scripts/test/cmd-reindex.crossFunctionalCount.test.mjs`
Expected: The two summary cases PASS. The header-comment case still FAILS (closes in commit 4).

### Task 19: Write cmd-list.crossFunctionalCount.test.mjs (red)

**Files:**
- Create: `skills/strategy-knowledge/scripts/test/cmd-list.crossFunctionalCount.test.mjs`

- [ ] **Step 1: Write the failing integration test**

```js
// skills/strategy-knowledge/scripts/test/cmd-list.crossFunctionalCount.test.mjs
import { describe, it, expect } from 'vitest'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const CMD = resolve(SCRIPT_DIR, '../lib/cmd-list.mjs')
const NODE = process.execPath

function setupKb() {
  const kb = mkdtempSync(join(tmpdir(), 'cmd-list-xf-'))
  writeFileSync(join(kb, '_catalog.json'), JSON.stringify({
    schema_version: 1, content_hash: 'x',
    entries: [
      { slug: 'd1', title: 'D1', type: 'domain', status: 'published', tags: [] },
      { slug: 'o1', title: 'O1', type: 'operational', status: 'published', tags: [] },
      { slug: 'o2', title: 'O2', type: 'operational', status: 'published', tags: [] },
      { slug: 'x1', title: 'X1', type: 'cross_functional', status: 'published', tags: [] },
      { slug: 'x2', title: 'X2', type: 'cross_functional', status: 'published', tags: [] },
      { slug: 'x3', title: 'X3', type: 'cross_functional', status: 'published', tags: [] },
    ],
  }))
  return kb
}

describe('cmd-list summary includes cross_functional breakdown when unfiltered (Q8/A)', () => {
  it('unfiltered call shows (X domain, Y operational, Z cross_functional) breakdown', () => {
    const kb = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb], { encoding: 'utf8', timeout: 15000 })
      expect(r.status).toBe(0)
      expect(r.stdout).toMatch(/6 articles \(1 domain, 2 operational, 3 cross_functional\)/)
    } finally {
      rmSync(kb, { recursive: true, force: true })
    }
  })

  it('--type cross_functional preserves existing (type: cross_functional) shape (Q8/A asymmetry)', () => {
    const kb = setupKb()
    try {
      const r = spawnSync(NODE, [CMD, kb, '--type', 'cross_functional'],
        { encoding: 'utf8', timeout: 15000 })
      expect(r.status).toBe(0)
      // Asymmetric: breakdown only when unfiltered; filtered call keeps existing shape.
      expect(r.stdout).toMatch(/3 articles \(type: cross_functional\)/)
      expect(r.stdout).not.toMatch(/1 domain, 2 operational/)
    } finally {
      rmSync(kb, { recursive: true, force: true })
    }
  })

  it('--help advertises --type cross_functional (locked by Q6)', () => {
    const r = spawnSync(NODE, [CMD, '--help'], { encoding: 'utf8', timeout: 10000 })
    expect(r.status).toBe(0)
    expect(r.stdout).toMatch(/cross_functional/)
  })
})
```

- [ ] **Step 2: Run to verify failure**

Run: `cd skills/strategy-knowledge && npx vitest run scripts/test/cmd-list.crossFunctionalCount.test.mjs`
Expected: Unfiltered-breakdown case FAILS (today outputs `6 articles`). The filtered case PASSES today (existing shape is unchanged). The `--help` case FAILS (cross_functional not in help yet — turns green in commit 4).

### Task 20: Update cmd-list.mjs summary to add unfiltered breakdown

**Files:**
- Modify: `skills/strategy-knowledge/scripts/lib/cmd-list.mjs` (lines around 51-63 — adapt to current line numbers after commit 2 changes)

- [ ] **Step 1: Replace the existing summary-line logic**

Find this block (the precise line numbers shifted slightly after Task 12; locate by content):

```js
let entries = catalog.entries || []

if (typeFilter) {
  entries = entries.filter(e => e.type === typeFilter)
}
if (tagFilter) {
  entries = entries.filter(e => Array.isArray(e.tags) && e.tags.includes(tagFilter))
}
if (statusFilter) {
  entries = entries.filter(e => e.status === statusFilter)
}

console.log(`${entries.length} articles${typeFilter ? ` (type: ${typeFilter})` : ''}${tagFilter ? ` (tag: ${tagFilter})` : ''}`)
```

Replace the `console.log` summary line with a conditional breakdown:

```js
let entries = catalog.entries || []

if (typeFilter) {
  entries = entries.filter(e => e.type === typeFilter)
}
if (tagFilter) {
  entries = entries.filter(e => Array.isArray(e.tags) && e.tags.includes(tagFilter))
}
if (statusFilter) {
  entries = entries.filter(e => e.status === statusFilter)
}

if (!typeFilter && !tagFilter && !statusFilter) {
  const domainCount = entries.filter(e => e.type === 'domain').length
  const opCount = entries.filter(e => e.type === 'operational').length
  const xfCount = entries.filter(e => e.type === 'cross_functional').length
  console.log(`${entries.length} articles (${domainCount} domain, ${opCount} operational, ${xfCount} cross_functional)`)
} else {
  console.log(`${entries.length} articles${typeFilter ? ` (type: ${typeFilter})` : ''}${tagFilter ? ` (tag: ${tagFilter})` : ''}`)
}
```

Note: `statusFilter` is not surfaced in the legacy summary (its absence is pre-existing); we preserve that. The breakdown only fires when no filter is active.

- [ ] **Step 2: Verify count tests pass**

Run: `cd skills/strategy-knowledge && npx vitest run scripts/test/cmd-list.crossFunctionalCount.test.mjs`
Expected: Unfiltered-breakdown and `--type` asymmetric cases PASS. `--help` case still FAILS (closes in commit 4).

### Task 21: Run the full suite — only commit-1 + commit-3 help-text assertions remain red

- [ ] **Step 1: Run vitest**

Run: `cd skills/strategy-knowledge && npm test 2>&1 | tail -50`

Expected:
- All argparse + count tests PASS.
- Three help-text assertions FAIL: `cmd-retrieve.requiresValue.test.mjs` (ADR-0002 line), `cmd-list.crossFunctionalCount.test.mjs` (`--help` cross_functional), `cmd-reindex.crossFunctionalCount.test.mjs` (header comment).
- Everything else passes.

If any other test is red, investigate before committing.

### Task 22: Commit commit-3

- [ ] **Step 1: Stage and commit**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills
git add skills/strategy-knowledge/scripts/lib/cmd-reindex.mjs \
        skills/strategy-knowledge/scripts/lib/cmd-list.mjs \
        skills/strategy-knowledge/scripts/test/cmd-reindex.crossFunctionalCount.test.mjs \
        skills/strategy-knowledge/scripts/test/cmd-list.crossFunctionalCount.test.mjs
git commit -m "$(cat <<'EOF'
feat(strategy-knowledge): cross_functional count breakdown in reindex/list summaries

cmd-reindex.mjs summary now reports (X domain, Y operational, Z cross_functional),
including a zero count when no XF articles are indexed — fixes the verify-bullet
"Indexed 27 articles (15 domain, 9 operational)" omission.

cmd-list.mjs adds the same breakdown to the unfiltered call. Filtered calls
(--type, --tag, --status) preserve the existing (type: X) / (tag: Y) shape —
an asymmetric choice locked in Q8/A.

Header-comment and --help text updates for cross_functional land in commit 4
(this commit's header-comment + --help assertions remain red until then).
EOF
)"
```

---

# Commit 4: Help-text updates + ADR-0005

Goal: close the help-text assertions and commit ADR-0005.

### Task 23: Update cmd-retrieve.mjs --min-overlap help text

**Files:**
- Modify: `skills/strategy-knowledge/scripts/lib/cmd-retrieve.mjs` (lines 19-20)

- [ ] **Step 1: Add two help-text lines after the `--min-overlap` lines**

Find:
```js
  console.log('  --min-overlap <N>         Token-bag overlap floor (non-negative integer; default 1).')
  console.log('                            Per-article minimum_keyword_overlap is a stricter floor when set.')
```

Replace with:
```js
  console.log('  --min-overlap <N>         Token-bag overlap floor (non-negative integer; default 1).')
  console.log('                            Per-article minimum_keyword_overlap is a stricter floor when set.')
  console.log('                            Tokens are atomic (split on non-alphanumeric per ADR-0002),')
  console.log('                            so "personal-view" counts as 2 tokens (personal, view), not 1.')
```

- [ ] **Step 2: Verify the help-text assertion turns green**

Run: `cd skills/strategy-knowledge && npx vitest run scripts/test/cmd-retrieve.requiresValue.test.mjs`
Expected: All 14 cases PASS.

### Task 24: Update cmd-list.mjs --type help text

**Files:**
- Modify: `skills/strategy-knowledge/scripts/lib/cmd-list.mjs` (line 13)

- [ ] **Step 1: Expand the `--type` enum in the help text**

Find:
```js
  console.log('  --type domain|operational   Filter by article type')
```

Replace with:
```js
  console.log('  --type domain|operational|cross_functional   Filter by article type')
```

- [ ] **Step 2: Verify the --help case in cmd-list.crossFunctionalCount.test.mjs is green**

Run: `cd skills/strategy-knowledge && npx vitest run scripts/test/cmd-list.crossFunctionalCount.test.mjs`
Expected: All 3 cases PASS.

### Task 25: Update cmd-reindex.mjs header comment

**Files:**
- Modify: `skills/strategy-knowledge/scripts/lib/cmd-reindex.mjs` (line 3)

- [ ] **Step 1: Expand the header comment**

Find:
```js
// Rebuilds _catalog.json and _index.md from articles in knowledge/domain/ and knowledge/operational/.
```

Replace with:
```js
// Rebuilds _catalog.json and _index.md from articles in knowledge/{domain,operational,cross_functional}/.
```

- [ ] **Step 2: Verify the header-comment assertion turns green**

Run: `cd skills/strategy-knowledge && npx vitest run scripts/test/cmd-reindex.crossFunctionalCount.test.mjs`
Expected: All 3 cases PASS.

### Task 26: Stage the ADR-0005 file (already on disk)

The ADR file at `docs/adr/0005-cli-argparse-convention-for-strategy-knowledge.md` is already fully drafted on disk (created during the grilling pass). Confirmed by reading: title + "Why not node:util.parseArgs" + "Consequences" sections present and matching the spec.

- [ ] **Step 1: Confirm the ADR file content is still as expected**

Run: `head -3 docs/adr/0005-cli-argparse-convention-for-strategy-knowledge.md`
Expected: First line is `# CLI argparse convention for strategy-knowledge`.

If the file has been mutated since this plan was authored, re-read it and consult the spec §4.1 + §10 for the canonical content before committing.

### Task 27: Run the full skill suite — everything must be green

- [ ] **Step 1: Run vitest**

Run: `cd skills/strategy-knowledge && npm test 2>&1 | tail -50`

Expected: All tests PASS — no remaining red. Total ~193 pre-existing + ~25 new = ~218 green.

If anything is red, investigate before committing.

### Task 28: Commit commit-4

- [ ] **Step 1: Stage and commit**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills
git add skills/strategy-knowledge/scripts/lib/cmd-retrieve.mjs \
        skills/strategy-knowledge/scripts/lib/cmd-list.mjs \
        skills/strategy-knowledge/scripts/lib/cmd-reindex.mjs \
        docs/adr/0005-cli-argparse-convention-for-strategy-knowledge.md
git commit -m "$(cat <<'EOF'
docs(strategy-knowledge): help-text updates + ADR-0005 argparse convention

cmd-retrieve.mjs --min-overlap help text now explains that ADR-0002
tokenization is atomic ("personal-view" = 2 tokens, not 1). Closes the verify
bullet about --min-overlap silently expecting tokenized inputs.

cmd-list.mjs --type help text advertises cross_functional alongside domain
and operational.

cmd-reindex.mjs header comment now references knowledge/{domain,operational,
cross_functional}/.

ADR-0005 records the skill-wide argparse convention: every --foo <value> in
this skill uses expectValue (rejects node:util.parseArgs for operator-message
consistency); argparse failures exit 2, runtime/IO failures exit 1.

Closes the partial-red intermediate window from commits 1 and 3.
EOF
)"
```

- [ ] **Step 2: Push to update PR #211**

```bash
git push origin autodev/xf-augmentation-feature
```

Expected: The four new commits land on the existing PR #211 branch. CI runs at PR head; the partial-red intermediate-commit window is invisible to the green PR-head check.

---

## Final verification

After commit 4 pushes:

- [ ] **Step 1: Re-run the full skill suite once more from a clean state**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills/skills/strategy-knowledge
npm test 2>&1 | tail -50
```

Expected: All tests PASS, including all 25 new cases from this stack.

- [ ] **Step 2: Spot-check the operator-visible behavior change**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills
node skills/strategy-knowledge/scripts/lib/cmd-compile.mjs nonexistent-kb --source qa-browser-test --run; echo "exit=$?"
```

Expected output:
```
Error: invalid run key ''. Expected Jira key format.
exit=2
```

(Previously this exited 1 — the Q4/A exit-code unification is operator-visible.)

- [ ] **Step 3: Update PR #211 body**

Add a "Post-verify polish — skill-wide argparse hardening" section to the PR body describing:
- The 4 commits and their roles.
- The 5-file / 19-flag scope.
- The exit-code 1→2 unification contract (the only operator-visible behavior shift).
- The new ADR-0005 link.
- The help-text → test-assertion coupling (reviewers should expect help-text changes to touch tests).

- [ ] **Step 4: Add a CHANGELOG entry**

If the repo has a `CHANGELOG.md` under an Unreleased section, add a single line:

```markdown
- **strategy-knowledge:** argparse failures across cmd-{compile,retrieve,list,collect,fuse} now exit 2 (was 1 in some paths). Helper `expectValue` enforces the convention; see ADR-0005.
```

If the project doesn't have a top-level changelog, skip this step.

---

## Self-review notes

**Spec coverage:** Every numbered finding (1–4) and locked decision (Q1–Q11) in the spec maps to a task:
- Fix 1 (cross_functional summary): Tasks 17–18 (reindex), 19–20 (list), 25 (header comment), 24 (list --help).
- Fix 2 (min-overlap help text): Task 23.
- Fix 3 (argparse expectValue): Tasks 9–14 (impl), 1, 3–6, 10's step-2 changes for `cmd-compile.target.test.mjs` (tests).
- Fix 4 (regression tests): Tasks 1–6.
- Q1 (no node:util.parseArgs): Encoded in expectValue.mjs docstring (Task 9) + ADR-0005 (Task 26).
- Q2 (cmd-list scope drift): Tasks 12, 19–20, 24.
- Q3 (--fuse-output in compile): Task 10 covers `--fuse-output` as one of the 5 compile flags.
- Q4 (exit-code unification 1→2): Tasks 10 step 2, 13 step 2, 14 step 2, plus tests AC-EU-1 in Tasks 2, 5, 6.
- Q5 (5-file scope, inline cmd-fuse parseArgs): Tasks 10–14.
- Q6 (help-text lock with toMatch): Tasks 3 (ADR-0002 + personal-view), 17 (header), 19 (--help cross_functional).
- Q7 (4-commit shape, partial-red OK): Tasks 8, 16, 22, 28.
- Q8 (list breakdown only when unfiltered): Task 20 — `if (!typeFilter && !tagFilter && !statusFilter)` guard.
- Q9 (cmd-fuse parseArgs inlining safe): Task 14 + Task 14 step 3 canary.
- Q10 (no cmd-collect help-text fix): Verified by absence — Task 13 only touches argparse + exit code.
- Q11 (ADR-0005 created): Task 26 commits the existing file.

**Placeholder scan:** No TBDs, no "add appropriate error handling", no "similar to Task N" — every step shows the full code.

**Type consistency:** `RequiredValueError` (class), `expectValue` (function), `{ value, nextIndex }` (return shape), `exitCode` (property), `flag` (property) — used identically across Tasks 1, 9, 10, 11, 12, 13, 14.

**One known risk:** Task 20 modifies `cmd-list.mjs` after Task 12 has already restructured it. The "find this block" content in Task 20 reflects post-Task-12 state (try/catch wrapping the loop, but the summary-line code after the filter chain is unchanged). The edit is on the lines below the argparse loop, so it's mechanically independent.

---

## Execution Handoff

Plan complete and saved to `docs/superpowers/plans/2026-05-22-strategy-knowledge-post-stage-a-polish.md`. Two execution options:

1. **Subagent-Driven (recommended)** — I dispatch a fresh subagent per task, review between tasks, fast iteration. Best for this plan because the 28 tasks are mechanically small and benefit from independent verification.

2. **Inline Execution** — Execute tasks in this session using executing-plans, batch execution with checkpoints. Faster end-to-end but more context pressure.

Which approach?
