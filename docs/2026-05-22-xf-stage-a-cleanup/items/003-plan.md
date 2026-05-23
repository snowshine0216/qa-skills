# Reservoir failure surfacing in Phase 4.5 — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stop `safeReservoirRetrieve` from collapsing network timeouts, malformed wiki articles, missing knowledge dirs, and programming bugs into the same opaque `status: 'unavailable'` path. Categorize failures, surface them to stderr, and emit a `reservoir_status` + optional `reservoir_failure` block into `xf_audit.json` — with an opt-in `FQPO_XF_RESERVOIR_OPTIONAL=1` env var to restore pre-fix silent-degrade.

**Architecture:** Extract a new pure module `xfReservoirCategorize.mjs` (RD-20) exporting `categorizeReservoirFailure(err)` → `{ category, message }` with closed enum (`TIMEOUT | PARSE_ERROR | MISSING | PROGRAMMING_ERROR`). Rewire `safeReservoirRetrieve` to call the categorizer on catch, lift the facade's `status: 'unavailable'` into `'failed'` with category `MISSING` (source `retrieval_returned_unavailable`), and gate a single-line stderr warning on a new `isReservoirOptional` predicate in `xfAuditEnv.mjs`. Update `emitEmptyReservoir` to always emit `reservoir_status` (`'ok' | 'empty' | 'failed'`) and to attach `reservoir_failure` only when `'failed'`. Per ADR-0006: `schema_version` stays at 1 (strictly additive + value rename with zero in-repo consumers).

**Tech Stack:** Node 22 (ESM), vitest 4.x, `node:fs/promises`, no new packages. Existing patterns: `vi.mock` for boundary modules, `vi.spyOn(process.stderr, 'write')` for stderr capture, `mkdtempSync` + `rmSync` for test isolation.

---

## File Structure

**Files created:**
- `skills/qa-plan-orchestrator/scripts/lib/xfReservoirCategorize.mjs` — pure categorizer. ~40 LOC. Exports `categorizeReservoirFailure(err)`. No I/O, no env reads.
- `skills/qa-plan-orchestrator/scripts/test/xfReservoirCategorize.test.mjs` — 15 pure-function unit tests for AC-CAT-1..8.
- `skills/qa-plan-orchestrator/scripts/test/runPhase4_5.reservoirFailure.test.mjs` — 7 integration tests for AC-SRR-1..5, AC-EMIT-1..4, AC-T-2..5, AC-T-7a, AC-T-8.
- `skills/qa-plan-orchestrator/scripts/test/xfAuditEnv.test.mjs` — 8 pure-function unit tests for `isReservoirOptional` (AC-ENV-3, AC-T-6, AC-T-6a) plus 2 sanity tests for the existing helpers.

**Files modified:**
- `skills/qa-plan-orchestrator/scripts/lib/xfAuditEnv.mjs` — add `isReservoirOptional(env = process.env)` helper.
- `skills/qa-plan-orchestrator/scripts/lib/runPhase4_5.mjs` — import categorizer + new env helper; rewrite `safeReservoirRetrieve` catch block (line ~181-183) and the facade-status-lift; rewrite `emitEmptyReservoir` (line ~140-168) to emit `reservoir_status` and conditional `reservoir_failure`. Replace consumer check `reservoirStatus === 'unavailable'` with `reservoirStatus === 'failed'`. Add JSON-Schema comment above `emitEmptyReservoir` documenting the new shape.
- `skills/qa-plan-orchestrator/scripts/test/runPhase4_5.empty.test.mjs` — single additive assertion: `expect(audit.reservoir_status).toBe('empty')` on the empty-but-ok happy path (per AC-T-7a).

**Files NOT touched (explicit non-goals per AC-X-3/4 and OQ-20):**
- `lib/wiki-retrieval.mjs` — facade's in-memory `status: 'unavailable'` return shape stays.
- `skills/qa-plan-orchestrator/scripts/lib/xfAuditTransformer.mjs` — `validateAuditShape` does not read `reservoir_status` or `reservoir_failure`.
- `skills/qa-plan-orchestrator/scripts/lib/renderXfAuditTable.mjs` — rendered markdown unchanged.
- `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs:1063-1067` — outer Phase 5b catch is orthogonal (RD-10 / OQ-20).
- `skills/qa-plan-orchestrator/scripts/run.sh` — no CLI flag added (AC-ENV-4).
- `xf_audit_summary.json` schema — untouched (AC-EMIT-4).

---

## Task 1: Add `isReservoirOptional` helper to `xfAuditEnv.mjs`

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/test/xfAuditEnv.test.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/lib/xfAuditEnv.mjs`

This covers **AC-ENV-3**, **AC-T-6**, **AC-T-6a**, **AC-T-8** (env restore discipline).

- [ ] **Step 1: Write the failing unit tests**

Create `skills/qa-plan-orchestrator/scripts/test/xfAuditEnv.test.mjs` with this content:

```javascript
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { isReservoirOptional, isXfAuditEnabled, isXfAuditDisabledByCli } from '../lib/xfAuditEnv.mjs'

describe('xfAuditEnv — isReservoirOptional (AC-ENV-3, AC-T-6, AC-T-6a)', () => {
  let savedEnv
  beforeEach(() => { savedEnv = { ...process.env } })
  afterEach(() => { process.env = savedEnv })

  it('returns false when env is undefined', () => {
    expect(isReservoirOptional({})).toBe(false)
  })

  it('returns false for empty string', () => {
    expect(isReservoirOptional({ FQPO_XF_RESERVOIR_OPTIONAL: '' })).toBe(false)
  })

  it("returns true for '1'", () => {
    expect(isReservoirOptional({ FQPO_XF_RESERVOIR_OPTIONAL: '1' })).toBe(true)
  })

  it("returns true for 'TRUE' (case-insensitive)", () => {
    expect(isReservoirOptional({ FQPO_XF_RESERVOIR_OPTIONAL: 'TRUE' })).toBe(true)
  })

  it("returns false for 'yes' (degenerate synonym, AC-T-6a)", () => {
    expect(isReservoirOptional({ FQPO_XF_RESERVOIR_OPTIONAL: 'yes' })).toBe(false)
  })

  it("returns false for 'on' (degenerate synonym, AC-T-6a)", () => {
    expect(isReservoirOptional({ FQPO_XF_RESERVOIR_OPTIONAL: 'on' })).toBe(false)
  })

  it("returns false for '0' (degenerate synonym, AC-T-6a)", () => {
    expect(isReservoirOptional({ FQPO_XF_RESERVOIR_OPTIONAL: '0' })).toBe(false)
  })

  it("returns false for 'false' (degenerate synonym, AC-T-6a)", () => {
    expect(isReservoirOptional({ FQPO_XF_RESERVOIR_OPTIONAL: 'false' })).toBe(false)
  })
})

describe('xfAuditEnv — existing helpers (sanity)', () => {
  it('isXfAuditEnabled returns true for "true"', () => {
    expect(isXfAuditEnabled({ FQPO_XF_AUDIT_ENABLED: 'true' })).toBe(true)
  })

  it('isXfAuditDisabledByCli returns false when unset', () => {
    expect(isXfAuditDisabledByCli({})).toBe(false)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills/skills/qa-plan-orchestrator && npx vitest run scripts/test/xfAuditEnv.test.mjs
```
Expected: FAIL — `isReservoirOptional is not exported by lib/xfAuditEnv.mjs`.

- [ ] **Step 3: Implement `isReservoirOptional`**

Edit `skills/qa-plan-orchestrator/scripts/lib/xfAuditEnv.mjs`. Append after `isXfAuditDisabledByCli` (after line 31):

```javascript

/**
 * AC-ENV-3 / AC-T-6: Is the cross-functional reservoir's failure path opted-in
 * to silent-degrade? When true, retrieval failures emit `reservoir_status: 'empty'`
 * (NOT `'failed'`), suppress the stderr warning, and omit `reservoir_failure`.
 * Restores pre-item-003 behavior for environments (CI bootstrap, fresh-clone)
 * that intentionally run without a populated knowledge dir.
 *
 * Strict membership in `TRUTHY_VALUES` — degenerate synonyms ('yes', 'on', '0',
 * 'false', '') all evaluate to false (fail-loud). Matches the existing
 * `isXfAuditEnabled` convention.
 *
 * @param {Record<string, string | undefined>} env  — defaults to process.env
 * @returns {boolean}
 */
export function isReservoirOptional(env = process.env) {
  const raw = env.FQPO_XF_RESERVOIR_OPTIONAL
  if (raw == null) return false
  return TRUTHY_VALUES.has(String(raw).toLowerCase())
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills/skills/qa-plan-orchestrator && npx vitest run scripts/test/xfAuditEnv.test.mjs
```
Expected: PASS — 10 tests passed.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/xfAuditEnv.mjs skills/qa-plan-orchestrator/scripts/test/xfAuditEnv.test.mjs
git commit -m "feat(qpo-003): add isReservoirOptional env helper"
```

---

## Task 2: Create pure categorizer `xfReservoirCategorize.mjs`

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/xfReservoirCategorize.mjs`
- Create: `skills/qa-plan-orchestrator/scripts/test/xfReservoirCategorize.test.mjs`

This covers **AC-CAT-1..8**, **AC-T-1**, **RD-20** (extraction).

- [ ] **Step 1: Write the failing unit tests**

Create `skills/qa-plan-orchestrator/scripts/test/xfReservoirCategorize.test.mjs`:

```javascript
import { describe, it, expect } from 'vitest'
import { categorizeReservoirFailure } from '../lib/xfReservoirCategorize.mjs'

describe('categorizeReservoirFailure — TIMEOUT (AC-CAT-2)', () => {
  it('classifies ETIMEDOUT', () => {
    const err = Object.assign(new Error('connection timed out'), { code: 'ETIMEDOUT' })
    expect(categorizeReservoirFailure(err)).toEqual({ category: 'TIMEOUT', message: 'connection timed out' })
  })

  it('classifies ECONNRESET as TIMEOUT', () => {
    const err = Object.assign(new Error('peer reset'), { code: 'ECONNRESET' })
    expect(categorizeReservoirFailure(err).category).toBe('TIMEOUT')
  })

  it('classifies ECONNABORTED as TIMEOUT', () => {
    const err = Object.assign(new Error('aborted'), { code: 'ECONNABORTED' })
    expect(categorizeReservoirFailure(err).category).toBe('TIMEOUT')
  })

  it('classifies AbortError by name', () => {
    const err = new Error('user abort')
    err.name = 'AbortError'
    expect(categorizeReservoirFailure(err).category).toBe('TIMEOUT')
  })

  it('classifies message-contains-"timeout" (case-insensitive)', () => {
    const err = new Error('request Timeout exceeded')
    expect(categorizeReservoirFailure(err).category).toBe('TIMEOUT')
  })
})

describe('categorizeReservoirFailure — PARSE_ERROR (AC-CAT-3)', () => {
  it('classifies SyntaxError instances', () => {
    const err = new SyntaxError('Unexpected end of JSON input')
    expect(categorizeReservoirFailure(err).category).toBe('PARSE_ERROR')
  })

  it('classifies plain Error with JSON.parse-style message', () => {
    let caught
    try { JSON.parse('not-json') } catch (e) { caught = e }
    expect(categorizeReservoirFailure(caught).category).toBe('PARSE_ERROR')
  })

  it('classifies plain Error whose message starts with "malformed"', () => {
    const err = new Error('malformed frontmatter at line 3')
    expect(categorizeReservoirFailure(err).category).toBe('PARSE_ERROR')
  })
})

describe('categorizeReservoirFailure — MISSING (AC-CAT-4)', () => {
  it('classifies ENOENT', () => {
    const err = Object.assign(new Error('ENOENT: no such file'), { code: 'ENOENT' })
    expect(categorizeReservoirFailure(err).category).toBe('MISSING')
  })
})

describe('categorizeReservoirFailure — PROGRAMMING_ERROR (AC-CAT-5, AC-CAT-6)', () => {
  it('classifies TypeError', () => {
    expect(categorizeReservoirFailure(new TypeError('x is not a function')).category).toBe('PROGRAMMING_ERROR')
  })

  it('classifies ReferenceError', () => {
    expect(categorizeReservoirFailure(new ReferenceError('foo is not defined')).category).toBe('PROGRAMMING_ERROR')
  })

  it('classifies RangeError', () => {
    expect(categorizeReservoirFailure(new RangeError('out of range')).category).toBe('PROGRAMMING_ERROR')
  })

  it('falls back to PROGRAMMING_ERROR for unclassifiable Error (AC-CAT-6)', () => {
    const err = new Error('something weird')
    expect(categorizeReservoirFailure(err).category).toBe('PROGRAMMING_ERROR')
  })
})

describe('categorizeReservoirFailure — message preservation (AC-CAT-7)', () => {
  it('preserves normal message', () => {
    expect(categorizeReservoirFailure(new Error('boom')).message).toBe('boom')
  })

  it('falls through to String(err) when message is empty', () => {
    const err = new Error('')
    expect(categorizeReservoirFailure(err).message).toBe(String(err))
  })

  it('returns "<no message>" for null', () => {
    expect(categorizeReservoirFailure(null)).toEqual({ category: 'PROGRAMMING_ERROR', message: '<no message>' })
  })
})

describe('categorizeReservoirFailure — no stack leak (AC-CAT-8)', () => {
  it('returns exactly { category, message } keys', () => {
    const err = new Error('boom')
    const result = categorizeReservoirFailure(err)
    expect(Object.keys(result).sort()).toEqual(['category', 'message'])
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills/skills/qa-plan-orchestrator && npx vitest run scripts/test/xfReservoirCategorize.test.mjs
```
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the categorizer**

Create `skills/qa-plan-orchestrator/scripts/lib/xfReservoirCategorize.mjs`:

```javascript
// Pure categorizer for QPO Phase 4.5 reservoir-retrieval failures.
// No I/O. No env reads. No fs. Deterministic input -> output.
//
// Maps an Error (or unknown thrown value) into one of four closed categories:
//   TIMEOUT          — transport/network/abort failures
//   PARSE_ERROR      — malformed wiki article on disk, JSON.parse, frontmatter
//   MISSING          — ENOENT bubbling up from inside retrieve()
//   PROGRAMMING_ERROR — TypeError/ReferenceError/RangeError + catch-all
//
// The message is preserved verbatim from `err.message` (with String(err) and
// '<no message>' fallbacks for empty / null inputs). The stack trace is NOT
// returned — it would leak host paths into a committable artifact (AC-CAT-8).
//
// See docs/2026-05-22-xf-stage-a-cleanup/items/003-spec.md for the full ACs.

const TIMEOUT_CODES = new Set(['ETIMEDOUT', 'ECONNRESET', 'ECONNABORTED'])
const PARSE_MESSAGE_REGEX = /JSON\.parse|Unexpected token|malformed|invalid YAML|invalid frontmatter/i
const TIMEOUT_MESSAGE_REGEX = /timeout/i

/**
 * Categorize a thrown value from `loadRelevantKnowledge` / `retrieve`.
 *
 * @param {Error | unknown} err
 * @returns {{ category: 'TIMEOUT' | 'PARSE_ERROR' | 'MISSING' | 'PROGRAMMING_ERROR', message: string }}
 */
export function categorizeReservoirFailure(err) {
  const message = extractMessage(err)
  const category = detectCategory(err, message)
  return { category, message }
}

function extractMessage(err) {
  if (err == null) return '<no message>'
  const raw = err && err.message
  if (typeof raw === 'string' && raw.length > 0) return raw
  const stringified = String(err)
  return stringified.length > 0 ? stringified : '<no message>'
}

function detectCategory(err, message) {
  if (err == null) return 'PROGRAMMING_ERROR'
  if (isTimeout(err, message)) return 'TIMEOUT'
  if (isParseError(err, message)) return 'PARSE_ERROR'
  if (err.code === 'ENOENT') return 'MISSING'
  return 'PROGRAMMING_ERROR'
}

function isTimeout(err, message) {
  if (err && TIMEOUT_CODES.has(err.code)) return true
  if (err && err.name === 'AbortError') return true
  return TIMEOUT_MESSAGE_REGEX.test(message)
}

function isParseError(err, message) {
  if (err instanceof SyntaxError) return true
  return PARSE_MESSAGE_REGEX.test(message)
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills/skills/qa-plan-orchestrator && npx vitest run scripts/test/xfReservoirCategorize.test.mjs
```
Expected: PASS — 16 tests passed.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/xfReservoirCategorize.mjs skills/qa-plan-orchestrator/scripts/test/xfReservoirCategorize.test.mjs
git commit -m "feat(qpo-003): add categorizeReservoirFailure pure function"
```

---

## Task 3: Rewire `safeReservoirRetrieve` to categorize and lift failures

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/test/runPhase4_5.reservoirFailure.test.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/lib/runPhase4_5.mjs`

This covers **AC-SRR-1..5**, **AC-EMIT-1..4**, **AC-SCH-1..4**, **AC-ENV-1..2**, **AC-T-2..5**, **AC-T-8**.

- [ ] **Step 1: Write the failing integration tests**

Create `skills/qa-plan-orchestrator/scripts/test/runPhase4_5.reservoirFailure.test.mjs`:

```javascript
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

vi.mock('../../../../lib/wiki-retrieval.mjs', () => ({
  loadRelevantKnowledge: vi.fn(),
}))

vi.mock('../lib/spawnAgents.mjs', async () => {
  const actual = await vi.importActual('../lib/spawnAgents.mjs')
  return {
    ...actual,
    runSingleAgent: vi.fn(() => { throw new Error('LLM dispatch must not occur on failed reservoir') }),
  }
})

import { runPhase4_5 } from '../lib/runPhase4_5.mjs'
import { loadRelevantKnowledge } from '../../../../lib/wiki-retrieval.mjs'

function seedRunDir() {
  const dir = mkdtempSync(join(tmpdir(), 'qpo-4_5-failure-'))
  mkdirSync(join(dir, 'drafts'), { recursive: true })
  writeFileSync(join(dir, 'drafts', 'qa_plan_phase4b_r1.md'), '# Plan\n\n## EndToEnd\n- E\n')
  writeFileSync(join(dir, 'task.json'), JSON.stringify({
    feature_id: 'BCDA-2', current_phase: 'phase_4b_top_category_draft', phase4b_round: 1,
    jira_labels: ['x'], jira_components: ['y'],
  }, null, 2))
  return dir
}

describe('runPhase4_5 — reservoir failure surfacing (AC-SRR, AC-EMIT, AC-T-2..5)', () => {
  let runDir, savedEnv, stderrSpy

  beforeEach(() => {
    runDir = seedRunDir()
    savedEnv = { ...process.env }
    process.env.FQPO_XF_AUDIT_ENABLED = 'true'
    delete process.env.FQPO_XF_AUDIT_DISABLED_BY_CLI
    delete process.env.FQPO_XF_RESERVOIR_OPTIONAL
    delete process.env.DEBUG
    stderrSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
  })

  afterEach(() => {
    process.env = savedEnv
    stderrSpy.mockRestore()
    loadRelevantKnowledge.mockReset()
    rmSync(runDir, { recursive: true, force: true })
  })

  it('TIMEOUT thrower → reservoir_status=failed, category=TIMEOUT, source=retrieve_threw (AC-SRR-1, AC-EMIT-2, AC-T-2)', async () => {
    const err = Object.assign(new Error('connection timed out'), { code: 'ETIMEDOUT' })
    loadRelevantKnowledge.mockRejectedValueOnce(err)
    await runPhase4_5('BCDA-2', runDir)
    const audit = JSON.parse(readFileSync(join(runDir, 'xf_audit.json'), 'utf8'))
    expect(audit.reservoir_status).toBe('failed')
    expect(audit.reservoir_failure).toEqual({
      category: 'TIMEOUT',
      message: 'connection timed out',
      source: 'retrieve_threw',
    })
    expect(audit.reservoir_size).toBe(0)
    expect(audit.verdicts).toEqual([])
    expect(audit.schema_version).toBe(1)
  })

  it('PARSE_ERROR thrower → category=PARSE_ERROR (AC-T-2)', async () => {
    loadRelevantKnowledge.mockRejectedValueOnce(new SyntaxError('Unexpected token } in JSON'))
    await runPhase4_5('BCDA-2', runDir)
    const audit = JSON.parse(readFileSync(join(runDir, 'xf_audit.json'), 'utf8'))
    expect(audit.reservoir_status).toBe('failed')
    expect(audit.reservoir_failure.category).toBe('PARSE_ERROR')
  })

  it('PROGRAMMING_ERROR thrower → category=PROGRAMMING_ERROR (AC-T-2)', async () => {
    loadRelevantKnowledge.mockRejectedValueOnce(new TypeError('x is not a function'))
    await runPhase4_5('BCDA-2', runDir)
    const audit = JSON.parse(readFileSync(join(runDir, 'xf_audit.json'), 'utf8'))
    expect(audit.reservoir_status).toBe('failed')
    expect(audit.reservoir_failure.category).toBe('PROGRAMMING_ERROR')
  })

  it("facade returns status='unavailable' → reservoir_status=failed, category=MISSING, source=retrieval_returned_unavailable (AC-SRR-3, AC-T-2)", async () => {
    loadRelevantKnowledge.mockResolvedValueOnce({
      articles: [], rejectedArticles: [], warnings: ['catalog missing'], status: 'unavailable',
    })
    await runPhase4_5('BCDA-2', runDir)
    const audit = JSON.parse(readFileSync(join(runDir, 'xf_audit.json'), 'utf8'))
    expect(audit.reservoir_status).toBe('failed')
    expect(audit.reservoir_failure).toEqual({
      category: 'MISSING',
      message: 'catalog missing',
      source: 'retrieval_returned_unavailable',
    })
  })

  it('writes one stderr line matching the [phase4.5] format (AC-SRR-2, AC-T-3)', async () => {
    loadRelevantKnowledge.mockRejectedValueOnce(Object.assign(new Error('boom'), { code: 'ETIMEDOUT' }))
    await runPhase4_5('BCDA-2', runDir)
    const stderrCalls = stderrSpy.mock.calls.map(args => String(args[0]))
    const matched = stderrCalls.find(s => /^\[phase4\.5\] reservoir retrieval failed \(category=[A-Z_]+\): /.test(s))
    expect(matched).toBeDefined()
    expect(matched).toContain('category=TIMEOUT')
    expect(matched).toContain('boom')
  })

  it('FQPO_XF_RESERVOIR_OPTIONAL=1 → reservoir_status=empty, no failure key, no stderr (AC-SRR-5, AC-ENV-2, AC-T-4)', async () => {
    process.env.FQPO_XF_RESERVOIR_OPTIONAL = '1'
    loadRelevantKnowledge.mockRejectedValueOnce(new TypeError('would be PROGRAMMING_ERROR'))
    await runPhase4_5('BCDA-2', runDir)
    const audit = JSON.parse(readFileSync(join(runDir, 'xf_audit.json'), 'utf8'))
    expect(audit.reservoir_status).toBe('empty')
    expect('reservoir_failure' in audit).toBe(false)
    const warnLines = stderrSpy.mock.calls
      .map(args => String(args[0]))
      .filter(s => s.includes('[phase4.5] reservoir retrieval failed'))
    expect(warnLines).toEqual([])
  })

  it("success path with zero articles writes reservoir_status='empty' (AC-EMIT-1, AC-T-5)", async () => {
    loadRelevantKnowledge.mockResolvedValueOnce({
      articles: [], rejectedArticles: [], warnings: [], status: 'ok',
    })
    await runPhase4_5('BCDA-2', runDir)
    const audit = JSON.parse(readFileSync(join(runDir, 'xf_audit.json'), 'utf8'))
    expect(audit.reservoir_status).toBe('empty')
    expect('reservoir_failure' in audit).toBe(false)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills/skills/qa-plan-orchestrator && npx vitest run scripts/test/runPhase4_5.reservoirFailure.test.mjs
```
Expected: FAIL — audits emit `reservoir_status: 'unavailable'` (old shape) on failure, no `reservoir_failure`, no stderr line.

- [ ] **Step 3: Update imports in `runPhase4_5.mjs`**

Edit `skills/qa-plan-orchestrator/scripts/lib/runPhase4_5.mjs` line 13:

BEFORE:
```javascript
import { isXfAuditEnabled, isXfAuditDisabledByCli } from './xfAuditEnv.mjs'
```

AFTER:
```javascript
import { isXfAuditEnabled, isXfAuditDisabledByCli, isReservoirOptional } from './xfAuditEnv.mjs'
import { categorizeReservoirFailure } from './xfReservoirCategorize.mjs'
```

- [ ] **Step 4: Rewrite `safeReservoirRetrieve` catch block + lift `'unavailable'`**

Edit `runPhase4_5.mjs` lines 170-184.

BEFORE:
```javascript
async function safeReservoirRetrieve(loadRelevantKnowledge, featureKeywordBag) {
  try {
    return await loadRelevantKnowledge({
      queryTexts: [],
      type: 'cross_functional',
      keywords: new Set(featureKeywordBag),
      minOverlap: 2,
      includeUniversal: true,
      includeDeprecated: false,
      limit: 100,
    })
  } catch (err) {
    return { articles: [], rejectedArticles: [], warnings: [`retrieval threw: ${err.message}`], status: 'unavailable' }
  }
}
```

AFTER:
```javascript
// `safeReservoirRetrieve` wraps `loadRelevantKnowledge` (programmatic facade for
// `lib/wiki-retrieval.mjs`) and translates BOTH thrown errors AND the facade's
// `status: 'unavailable'` return into a categorized `status: 'failed'` shape.
//
// In-memory return shape (item 003 / RD-16):
//   { articles, rejectedArticles, warnings, status: 'ok' | 'degraded' | 'empty' | 'failed',
//     failure?: { category, message, source: 'retrieve_threw' | 'retrieval_returned_unavailable' } }
//
// `'unavailable'` is no longer a valid return value of THIS function; the value is
// lifted to `'failed'` at this boundary. The facade's `status: 'unavailable'` stays
// as a separate in-memory contract (AC-X-3 — `lib/wiki-retrieval.mjs` is untouched).
//
// When `FQPO_XF_RESERVOIR_OPTIONAL=1`, the function suppresses the stderr warning
// and returns `status: 'empty'` (no `failure` key) — operators see pre-fix
// silent-degrade behavior.
async function safeReservoirRetrieve(loadRelevantKnowledge, featureKeywordBag) {
  const optional = isReservoirOptional(process.env)
  try {
    const result = await loadRelevantKnowledge({
      queryTexts: [],
      type: 'cross_functional',
      keywords: new Set(featureKeywordBag),
      minOverlap: 2,
      includeUniversal: true,
      includeDeprecated: false,
      limit: 100,
    })
    if (result && result.status === 'unavailable') {
      const message = (result.warnings && result.warnings[0]) || 'knowledge dir unavailable'
      return buildFailureResult({
        category: 'MISSING',
        message,
        source: 'retrieval_returned_unavailable',
        warnings: result.warnings || [],
        optional,
      })
    }
    return result
  } catch (err) {
    const categorized = categorizeReservoirFailure(err)
    if (!optional) {
      process.stderr.write(`[phase4.5] reservoir retrieval failed (category=${categorized.category}): ${categorized.message}\n`)
      if (process.env.DEBUG && err && err.stack) {
        process.stderr.write(`[phase4.5] stack: ${err.stack}\n`)
      }
    }
    return buildFailureResult({
      category: categorized.category,
      message: categorized.message,
      source: 'retrieve_threw',
      warnings: [`retrieval threw (${categorized.category}): ${categorized.message}`],
      optional,
    })
  }
}

// Pure builder for the failure-shaped result. Returns a fresh object on every call.
// When `optional` is true, downgrades to `status: 'empty'` and drops the failure
// metadata — the env-var contract per AC-SRR-5.
function buildFailureResult({ category, message, source, warnings, optional }) {
  if (optional) {
    return { articles: [], rejectedArticles: [], warnings, status: 'empty' }
  }
  return {
    articles: [],
    rejectedArticles: [],
    warnings,
    status: 'failed',
    failure: { category, message, source },
  }
}
```

- [ ] **Step 5: Rewrite `emitEmptyReservoir` to emit `reservoir_status` + `reservoir_failure`**

Edit `runPhase4_5.mjs` lines 140-168.

BEFORE:
```javascript
async function emitEmptyReservoir({ featureId, runDir, draftMarkdown, state, reservoirStatus, warnings, startedAt }) {
  if (reservoirStatus === 'unavailable') {
    for (const w of warnings) console.log(`[phase4.5] reservoir unavailable: ${w}`)
  } else {
    console.log(`[phase4.5] reservoir empty (0 articles); audit section renders 'Patterns evaluated: 0'`)
  }
  const auditJson = {
    schema_version: 1,
    feature_key: featureId,
    reservoir_size: 0,
    verdicts: [],
    ...(reservoirStatus === 'unavailable' ? { reservoir_status: 'unavailable' } : {}),
  }
  await writeJsonAtomic(join(runDir, 'xf_audit.json'), auditJson)
```

AFTER:
```javascript
// xf_audit.json schema delta for item 003 (ADR-0006 — schema_version stays at 1):
//   reservoir_status: 'ok' | 'empty' | 'failed'   — ALWAYS present
//   reservoir_failure?: {                         — only when status === 'failed'
//     category: 'TIMEOUT' | 'PARSE_ERROR' | 'MISSING' | 'PROGRAMMING_ERROR',
//     message: string,
//     source: 'retrieve_threw' | 'retrieval_returned_unavailable'
//   }
// Stack traces are NEVER serialized into the audit JSON (AC-CAT-8).
async function emitEmptyReservoir({ featureId, runDir, draftMarkdown, state, reservoirStatus, reservoirFailure, warnings, startedAt }) {
  if (reservoirStatus === 'failed') {
    for (const w of warnings) console.log(`[phase4.5] reservoir failed: ${w}`)
  } else {
    console.log(`[phase4.5] reservoir empty (0 articles); audit section renders 'Patterns evaluated: 0'`)
  }
  const auditJson = {
    schema_version: 1,
    feature_key: featureId,
    reservoir_size: 0,
    verdicts: [],
    reservoir_status: reservoirStatus === 'failed' ? 'failed' : 'empty',
    ...(reservoirStatus === 'failed' && reservoirFailure ? { reservoir_failure: reservoirFailure } : {}),
  }
  await writeJsonAtomic(join(runDir, 'xf_audit.json'), auditJson)
```

- [ ] **Step 6: Update the caller of `emitEmptyReservoir` to pass `failure`**

Edit `runPhase4_5.mjs` lines 70-77.

BEFORE:
```javascript
  // Empty/unavailable reservoir → degenerate happy path, NO LLM dispatch.
  if (!reservoirResult.articles || reservoirResult.articles.length === 0) {
    return await emitEmptyReservoir({
      featureId, runDir, draftMarkdown, state,
      reservoirStatus: reservoirResult.status,
      warnings: reservoirResult.warnings || [],
      startedAt,
    })
  }
```

AFTER:
```javascript
  // Empty/failed reservoir → degenerate happy path, NO LLM dispatch.
  // Status values: 'ok'|'degraded' with zero articles -> 'empty';
  //                'failed' -> failure visible in xf_audit.json (per item 003).
  //                'empty'   -> from FQPO_XF_RESERVOIR_OPTIONAL=1 silent-degrade.
  if (!reservoirResult.articles || reservoirResult.articles.length === 0) {
    return await emitEmptyReservoir({
      featureId, runDir, draftMarkdown, state,
      reservoirStatus: reservoirResult.status === 'failed' ? 'failed' : 'empty',
      reservoirFailure: reservoirResult.failure || null,
      warnings: reservoirResult.warnings || [],
      startedAt,
    })
  }
```

- [ ] **Step 7: Run the new failure-test suite**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills/skills/qa-plan-orchestrator && npx vitest run scripts/test/runPhase4_5.reservoirFailure.test.mjs
```
Expected: PASS — 7 tests passed.

- [ ] **Step 8: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/runPhase4_5.mjs skills/qa-plan-orchestrator/scripts/test/runPhase4_5.reservoirFailure.test.mjs
git commit -m "feat(qpo-003): categorize and surface reservoir retrieval failures"
```

---

## Task 4: Additive assertion in `runPhase4_5.empty.test.mjs` (AC-T-7a)

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/test/runPhase4_5.empty.test.mjs`

This covers **AC-T-7a** — the empty-but-ok path now writes `reservoir_status: 'empty'`. The existing assertions still pass; we just add one positive check.

- [ ] **Step 1: Add the additive assertion**

Edit `skills/qa-plan-orchestrator/scripts/test/runPhase4_5.empty.test.mjs` line 47.

BEFORE:
```javascript
    expect(audit.reservoir_size).toBe(0)
    expect(audit.verdicts).toEqual([])
    expect(audit.feature_key).toBe('BCDA-1')
  })
```

AFTER:
```javascript
    expect(audit.reservoir_size).toBe(0)
    expect(audit.verdicts).toEqual([])
    expect(audit.feature_key).toBe('BCDA-1')
    expect(audit.reservoir_status).toBe('empty') // AC-T-7a (item 003)
  })
```

- [ ] **Step 2: Run the empty-test suite to confirm green**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills/skills/qa-plan-orchestrator && npx vitest run scripts/test/runPhase4_5.empty.test.mjs
```
Expected: PASS — 5 tests passed (one carrying the new assertion).

- [ ] **Step 3: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/test/runPhase4_5.empty.test.mjs
git commit -m "test(qpo-003): assert reservoir_status=empty on the empty-but-ok path"
```

---

## Task 5: Full-repo regression sweep + final commit

**Files:** none (verification only).

This covers **AC-T-7** (existing tests stay green) and **AC-ENV-5** (the `disabled` test continues to pass unchanged).

- [ ] **Step 1: Run the full qa-plan-orchestrator vitest suite**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills/skills/qa-plan-orchestrator && npm test
```
Expected: PASS — all suites green. New files contribute: `xfReservoirCategorize.test.mjs` (16), `runPhase4_5.reservoirFailure.test.mjs` (7), `xfAuditEnv.test.mjs` (10). Existing untouched suites: `runPhase4_5.disabled`, `runPhase4_5.corruptAudit`, `runPhase4_5.readOptionalFile`, all `xfAuditTransformer.*`, `xfAuditSummary`, `xfAuditFeedbackEmitter`.

- [ ] **Step 2: Run any cross-skill suites that might import from `lib/wiki-retrieval.mjs`**

```bash
cd /Users/xuyin/Documents/Repository/qa-skills && npm test --workspaces 2>&1 | tail -80
```
(If the repo lacks workspaces, fall back to per-skill `npm test` in each skill that imports `wiki-retrieval`.)
Expected: PASS — no regressions in `qa-plan-gap-miner` or other consumers (we did not change `lib/wiki-retrieval.mjs`, per AC-X-3).

- [ ] **Step 3: Sanity-grep for any lingering `'unavailable'` literal references**

```bash
grep -rn "reservoir_status.*['\"]unavailable['\"]" /Users/xuyin/Documents/Repository/qa-skills/skills /Users/xuyin/Documents/Repository/qa-skills/lib 2>&1 || true
```
Expected: zero hits. (The facade's in-memory `status: 'unavailable'` in `lib/wiki-retrieval.mjs` does not match this pattern — that field is `status`, not `reservoir_status`.)

- [ ] **Step 4: Verify LOC budget for `runPhase4_5.mjs`**

```bash
wc -l /Users/xuyin/Documents/Repository/qa-skills/skills/qa-plan-orchestrator/scripts/lib/runPhase4_5.mjs
```
Expected: ≤ 260 LOC (categorizer extracted per RD-20 keeps the file under the soft cap).

---

## Self-review checklist

**Spec coverage:**
- AC-CAT-1..8 → Task 2 (`xfReservoirCategorize.test.mjs` + module).
- AC-SRR-1..5 → Task 3 (catch-block rewrite + `buildFailureResult` + facade-status lift + env-var gate).
- AC-EMIT-1..4 → Task 3 (`emitEmptyReservoir` rewrite). AC-EMIT-3 (degraded) → folded into the `status === 'failed' ? 'failed' : 'empty'` branch.
- AC-SCH-1..4 → Task 3 (audit JSON shape) + ADR-0006 (already on disk, referenced).
- AC-ENV-1..5 → Tasks 1, 3 (env helper + gating). AC-ENV-5 verified by existing `runPhase4_5.disabled.test.mjs` (unchanged).
- AC-T-1..8 → Tasks 1, 2, 3, 4.
- AC-X-1..4 → Honored by the file-not-touched list under "File Structure".
- RD-11 (CONTEXT.md) — already landed in the grill commit; not re-touched.
- RD-12 (ADR-0006) — already landed; not re-touched.
- RD-16 (`'unavailable'` rename) — implemented in Task 3 lift + `emitEmptyReservoir`.
- RD-20 (categorizer extracted) — implemented in Task 2.

**Placeholder scan:** No `TODO`, no "fill in later", every step has exact code or exact command.

**Type consistency:** `categorizeReservoirFailure` returns `{ category, message }` (used identically in tests and in `buildFailureResult`). `buildFailureResult` returns `{ articles, rejectedArticles, warnings, status, failure? }` (consumed identically by `emitEmptyReservoir`). `emitEmptyReservoir`'s new parameter `reservoirFailure` matches the destructuring in Task 3 step 5 and the caller in step 6. The audit-JSON property name is `reservoir_failure` (snake_case, consistent across emit + tests).
