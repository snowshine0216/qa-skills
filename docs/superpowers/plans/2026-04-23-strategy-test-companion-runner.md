# strategy-test companion runner Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a companion runner around the `strategy-test` knowledge skill that always emits `cost_report.*`, asks the runtime for exact `<usage>` tokens, captures durable findings during a run, and consolidates them into real `skills/strategy-test/**` docs at finalize time — with all edits staged for review, not auto-committed.

**Architecture:** A new thin CLI `bin/strategy-test-run` drives a new library at `lib/strategy-test/sessionRunner.mjs` (I/O boundary) and several pure helpers (`findingPromotion.mjs`, `consolidatorRendering.mjs`, `insertionAnchor.mjs`, `relatedLinks.mjs`, `topicMap.mjs`, `topicGrowth.mjs`). Run state lives in `output/strategy-test/runs/<run-id>/` under an idempotent `run_state.json` checkpoint, so `finalize` can safely retry. `strategy-test-cost aggregate` gains a `--run-usage` flag that reads the canonical `run_usage.json` and renders `run_usage_capture` in the cost report.

**Tech Stack:** Node 22+ (ESM, `"type": "module"`), native `fetch`, `vitest@^3` for unit + subprocess tests. No runtime dependency additions; reuse `lib/cost-tracker/usageParser.mjs#parseAgentUsageBlock`, `lib/strategy-test/costRecordingCli.mjs#writeTextAtomic / writeJsonAtomic`, and existing `strategy-test-cost` init/start/end/aggregate.

---

## Spec reference

Full design: [docs/superpowers/specs/2026-04-23-strategy-test-companion-runner-design.md](/Users/xuyin/Documents/Repository/qa-skills/docs/superpowers/specs/2026-04-23-strategy-test-companion-runner-design.md). All edge cases, error codes, JSON output shapes, and merge rules are authoritative there — this plan cites spec sections by header and line. When in doubt during implementation, the spec wins.

---

## File Structure

### New files

| Path | Responsibility |
| --- | --- |
| `bin/strategy-test-run` | Thin operator-facing CLI; argument parse + dispatch, JSON output contract, exit code mapping. Business logic lives in `sessionRunner.mjs`. |
| `lib/strategy-test/runnerPaths.mjs` | Pure: validate `run_id`, resolve run directory, validate destination path fragments. |
| `lib/strategy-test/findingSchema.mjs` | Pure: validate candidate finding record (required fields in fixed order, trim rules). |
| `lib/strategy-test/findingPromotion.mjs` | Pure: four promotion gates (durable, actionable, scoped, non-obvious), normalization, duplicate collapse fingerprint. |
| `lib/strategy-test/usageCapture.mjs` | Pure + I/O: parse `<usage>` blocks, append `usage_observations.jsonl`, recompute canonical `run_usage.json` (latest valid wins per key, coverage / breakdown status). |
| `lib/strategy-test/runStateStore.mjs` | I/O: atomic read/write of `run_state.json`; status transitions; finalize checkpoint accessors. |
| `lib/strategy-test/consolidatorRendering.mjs` | Pure: render snippet fragment, render scaffold header for new topic files. |
| `lib/strategy-test/insertionAnchor.mjs` | Pure: compute where to insert a new snippet section into existing file content. |
| `lib/strategy-test/relatedLinks.mjs` | Pure: parse / update / insert `Related:` lines; lexicographic sort + dedup. |
| `lib/strategy-test/topicMap.mjs` | Pure: classify a relative path into a topic-map section and insert/update its bullet entry under `SKILL.md`. |
| `lib/strategy-test/topicGrowth.mjs` | Pure: Topic Growth Rule — line-count check (≥ 200 including blank lines + scaffold header) and folder-promotion plan. |
| `lib/strategy-test/consolidator.mjs` | I/O: orchestrate promotion → write → `consolidation_report.json`; no staging. |
| `lib/strategy-test/gitStaging.mjs` | I/O: git status for `preexisting_modified_files`, `git add`, `git rm` helpers scoped to `skills/strategy-test/**`. |
| `lib/strategy-test/sessionRunner.mjs` | I/O: top-level runner (`beginRun`, `captureFinding`, `recordUsage`, `runChildTask`, `finalizeRun`); stage lifecycle + checkpoint. |
| `lib/strategy-test/tests/*.test.mjs` | Vitest files mirroring each module above. |
| `lib/strategy-test/tests/strategy-test-run.test.mjs` | Subprocess smoke tests for the `bin/strategy-test-run` CLI. |

### Modified files

| Path | Reason |
| --- | --- |
| `bin/strategy-test-cost` | No logic change; may gain an updated usage line if helpful. |
| `lib/strategy-test/costRecordingCli.mjs` | `aggregate` gains `--run-usage <path>` flag, emits `run_usage_capture` in `cost_report.{json,md}`, and `start` / `end` become idempotent over `cost_events.jsonl`. |
| `lib/strategy-test/tests/costRecordingCli.test.mjs` | New tests for `--run-usage` and idempotent start/end. |
| `skills/strategy-test/SKILL.md` | Quick start describes companion runner as the default; still references `drafts/inbox.md` as manual fallback. |
| `skills/strategy-test/interaction-skills/cost-recording.md` | Distinguishes legacy manual use from companion-runner default. |
| `skills/strategy-test/domain-skills/bi-web/README.md` | Adds pointer to new BI web prompt topic once the first real run consolidates it (kept in plan for completeness of migration section). |

### Reused (not modified)

- `lib/cost-tracker/usageParser.mjs#parseAgentUsageBlock` — usage block extraction.
- `lib/cost-tracker/index.mjs#aggregateEvents` — stage aggregation.
- `lib/cost-tracker/reportBuilder.mjs#renderReportMarkdown` — cost report markdown.
- `lib/strategy-test/costRecordingCli.mjs#writeTextAtomic / writeJsonAtomic` — atomic write helpers (`import { writeTextAtomic, writeJsonAtomic } from '../costRecordingCli.mjs'`).

---

## Conventions for every task

- **Tests live in `lib/strategy-test/tests/<module>.test.mjs`.** Mirror filename, not path.
- **Vitest imports:** `import { describe, it, expect, vi } from 'vitest'`.
- **Temp dirs:** `import { mkdtemp, rm } from 'node:fs/promises'; import { tmpdir } from 'node:os'`; clean up with `rm(dir, { recursive: true, force: true })` in an `afterEach` or test-tail.
- **Atomic writes:** reuse `writeTextAtomic` / `writeJsonAtomic` from `costRecordingCli.mjs`. Do not re-implement.
- **ESM `__dirname`:** `import { fileURLToPath } from 'node:url'; import { dirname } from 'node:path'; const __dirname = dirname(fileURLToPath(import.meta.url))`.
- **Never mutate function arguments.** Return new objects via spread.
- **Functions ≤ 20 lines; files ≤ 200 lines.** Extract helpers aggressively.
- **Commit after each task.** Use Conventional Commits (`feat(strategy-test): ...`, `test(strategy-test): ...`).
- **Run tests with `npm test` scoped to the new file:** `npx vitest run lib/strategy-test/tests/<name>.test.mjs`. Use `npm test` for the full suite at task end.

---

## Canonical JSON shapes (cite from spec)

Keep these open while implementing — they are the authoritative output contract:

- `begin --json` success — spec §`bin/strategy-test-run` “Required machine-readable stdout contract”.
- `finalize --json` success / `DOC_CONFLICT` / `FINALIZE_INCOMPLETE` — same section.
- `record-usage --json` success / missing / malformed — same section.
- `consolidation_report.json` — spec §`lib/strategy-test/consolidator.mjs`.
- `run_state.json` — spec §Run directory layout.
- `run_usage.json` seed / populated / zero-capture — spec §Cost-report contract.

All JSON emitted to stdout must round-trip through `JSON.parse`. Prefer `JSON.stringify(obj)` (no indent) for stdout so callers can stream-parse; indent only for on-disk files.

---

## Error code → exit code map (spec table)

| Exit | Error codes |
| --- | --- |
| `0` | success |
| `1` | `INVALID_RUN_ID`, `INPUT_FILE_UNREADABLE`, `MALFORMED_JSON`, `MISSING_REQUIRED_FIELD`, `INVALID_DESTINATION`, `MISSING_USAGE_KEY`, `INVALID_USAGE_KEY`, unknown subcommand, missing required positional arg |
| `2` | `RUN_DIR_EXISTS`, `LEFTOVER_INBOX`, `RUN_NOT_ACTIVE`, `RUN_ALREADY_FINALIZED`, `RUN_FINALIZE_FAILED`, `DOC_CONFLICT`, `TOPIC_GROWTH_CONFLICT` |
| `3` | `RUN_STATE_CORRUPT`, `FINALIZE_INCOMPLETE`, other persisted-state corruption |

Wire this once in `sessionRunner.mjs` (single function `exitCodeFor(errorCode)`); every CLI path calls it.

---

### Task 1: `runnerPaths.mjs` — run-id and destination validation

**Files:**
- Create: `lib/strategy-test/runnerPaths.mjs`
- Test: `lib/strategy-test/tests/runnerPaths.test.mjs`

This is the first module; everything later imports from it. Keep it tiny and pure (no I/O).

Exports (all pure):

- `validateRunId(runId)` — trims; throws `{ code: 'INVALID_RUN_ID', message }` when empty, > 120 chars, contains control chars (`\x00`-`\x1F`), contains `/`, `\`, `..`, or is an absolute path. Returns the trimmed value.
- `resolveRunDir({ runId, runsRoot })` — returns `join(runsRoot ?? 'output/strategy-test/runs', runId)`. Pure: does not create the directory.
- `validateDestinationFragment(fragment)` — throws `{ code: 'INVALID_DESTINATION', message }` unless the fragment: is a non-empty string, ends in `.md`, is not absolute, contains no `..` component, uses no backslashes. Returns normalized forward-slash fragment.
- `resolveDestinationPath(fragment)` — returns `skills/strategy-test/<fragment>` (forward-slashed, relative).

- [ ] **Step 1: Write failing tests**

```javascript
// lib/strategy-test/tests/runnerPaths.test.mjs
import { describe, it, expect } from 'vitest'
import {
  validateRunId,
  resolveRunDir,
  validateDestinationFragment,
  resolveDestinationPath,
} from '../runnerPaths.mjs'

describe('validateRunId', () => {
  it('trims and returns a valid id', () => {
    expect(validateRunId('  attribute-qualification-prompt  ')).toBe('attribute-qualification-prompt')
  })

  it.each([
    ['empty', '', 'INVALID_RUN_ID'],
    ['whitespace only', '   ', 'INVALID_RUN_ID'],
    ['too long', 'x'.repeat(121), 'INVALID_RUN_ID'],
    ['contains slash', 'foo/bar', 'INVALID_RUN_ID'],
    ['contains backslash', 'foo\\bar', 'INVALID_RUN_ID'],
    ['contains dotdot', 'foo..bar', 'INVALID_RUN_ID'],
    ['contains control char', 'foo\x07bar', 'INVALID_RUN_ID'],
    ['absolute path', '/foo', 'INVALID_RUN_ID'],
  ])('rejects %s', (_label, input, expectedCode) => {
    expect(() => validateRunId(input)).toThrow(expect.objectContaining({ code: expectedCode }))
  })
})

describe('resolveRunDir', () => {
  it('defaults to output/strategy-test/runs/<id>', () => {
    expect(resolveRunDir({ runId: 'abc' })).toBe('output/strategy-test/runs/abc')
  })

  it('honors runsRoot', () => {
    expect(resolveRunDir({ runId: 'abc', runsRoot: '/tmp/runs' })).toBe('/tmp/runs/abc')
  })
})

describe('validateDestinationFragment', () => {
  it('accepts a normal relative markdown fragment', () => {
    expect(validateDestinationFragment('domain-skills/bi-web/prompt-editor.md'))
      .toBe('domain-skills/bi-web/prompt-editor.md')
  })

  it.each([
    ['empty', '', 'INVALID_DESTINATION'],
    ['not markdown', 'foo.txt', 'INVALID_DESTINATION'],
    ['absolute', '/foo.md', 'INVALID_DESTINATION'],
    ['dotdot component', 'foo/../bar.md', 'INVALID_DESTINATION'],
    ['backslash', 'foo\\bar.md', 'INVALID_DESTINATION'],
  ])('rejects %s', (_label, input, expectedCode) => {
    expect(() => validateDestinationFragment(input)).toThrow(expect.objectContaining({ code: expectedCode }))
  })
})

describe('resolveDestinationPath', () => {
  it('prefixes with skills/strategy-test/', () => {
    expect(resolveDestinationPath('domain-skills/bi-web/prompt-editor.md'))
      .toBe('skills/strategy-test/domain-skills/bi-web/prompt-editor.md')
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run lib/strategy-test/tests/runnerPaths.test.mjs`
Expected: FAIL — module does not exist.

- [ ] **Step 3: Implement the module**

```javascript
// lib/strategy-test/runnerPaths.mjs
const CONTROL_CHARS = /[\x00-\x1F\x7F]/
const RUN_ID_MAX = 120

function runnerError(code, message) {
  const err = new Error(message)
  err.code = code
  return err
}

export function validateRunId(runId) {
  if (typeof runId !== 'string') {
    throw runnerError('INVALID_RUN_ID', 'run_id must be a string')
  }
  const trimmed = runId.trim()
  if (!trimmed) throw runnerError('INVALID_RUN_ID', 'run_id must not be empty')
  if (trimmed.length > RUN_ID_MAX) {
    throw runnerError('INVALID_RUN_ID', `run_id exceeds ${RUN_ID_MAX} characters`)
  }
  if (CONTROL_CHARS.test(trimmed)) {
    throw runnerError('INVALID_RUN_ID', 'run_id contains control characters')
  }
  if (trimmed.includes('/') || trimmed.includes('\\')) {
    throw runnerError('INVALID_RUN_ID', 'run_id must not contain path separators')
  }
  if (trimmed.includes('..')) {
    throw runnerError('INVALID_RUN_ID', 'run_id must not contain ".."')
  }
  if (trimmed.startsWith('/')) {
    throw runnerError('INVALID_RUN_ID', 'run_id must not be an absolute path')
  }
  return trimmed
}

export function resolveRunDir({ runId, runsRoot }) {
  const root = runsRoot ?? 'output/strategy-test/runs'
  return `${root}/${runId}`
}

export function validateDestinationFragment(fragment) {
  if (typeof fragment !== 'string' || !fragment.trim()) {
    throw runnerError('INVALID_DESTINATION', 'proposed_destination must be a non-empty string')
  }
  if (fragment.includes('\\')) {
    throw runnerError('INVALID_DESTINATION', 'proposed_destination must use forward slashes')
  }
  if (fragment.startsWith('/')) {
    throw runnerError('INVALID_DESTINATION', 'proposed_destination must not be absolute')
  }
  if (!fragment.endsWith('.md')) {
    throw runnerError('INVALID_DESTINATION', 'proposed_destination must end in .md')
  }
  const parts = fragment.split('/')
  if (parts.some((part) => part === '..')) {
    throw runnerError('INVALID_DESTINATION', 'proposed_destination must not contain ".."')
  }
  return fragment
}

export function resolveDestinationPath(fragment) {
  const normalized = validateDestinationFragment(fragment)
  return `skills/strategy-test/${normalized}`
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run lib/strategy-test/tests/runnerPaths.test.mjs`
Expected: PASS, all cases green.

- [ ] **Step 5: Commit**

```bash
git add lib/strategy-test/runnerPaths.mjs lib/strategy-test/tests/runnerPaths.test.mjs
git commit -m "feat(strategy-test): add runnerPaths for run-id and destination validation"
```

---

### Task 2: `findingSchema.mjs` — candidate finding validation

**Files:**
- Create: `lib/strategy-test/findingSchema.mjs`
- Test: `lib/strategy-test/tests/findingSchema.test.mjs`

Pure validator for the JSON object accepted by `capture-finding`. Required fields in the fixed spec order (capture-finding §validation order step 6):

`[captured_at, type, surface, proposed_destination, evidence, finding, snippet, why]`

Throws `{ code: 'MISSING_REQUIRED_FIELD', field: <first-missing>, message }` on first missing field. Delegates `proposed_destination` to `validateDestinationFragment` — rethrows its `INVALID_DESTINATION` error unchanged.

Exports:

- `REQUIRED_FINDING_FIELDS` (frozen array, exported for reuse)
- `validateFindingPayload(raw)` — returns the trimmed / normalized payload object when valid.

- [ ] **Step 1: Write failing tests**

```javascript
// lib/strategy-test/tests/findingSchema.test.mjs
import { describe, it, expect } from 'vitest'
import { REQUIRED_FINDING_FIELDS, validateFindingPayload } from '../findingSchema.mjs'

const validFinding = () => ({
  captured_at: '2026-04-23T10:42:00Z',
  type: 'workflow',
  surface: 'bi-web',
  proposed_destination: 'domain-skills/bi-web/prompt-editor.md',
  evidence: 'manual run: attribute qualification prompt',
  finding: 'Qualification tab uses Allow element import for file input.',
  snippet: 'playwright-cli ...',
  why: 'The UI label does not mention AllowLoadFromFile.',
})

describe('validateFindingPayload', () => {
  it('accepts a fully populated record and returns it trimmed', () => {
    const out = validateFindingPayload({ ...validFinding(), finding: '  Qualification tab uses Allow element import for file input.  ' })
    expect(out.finding).toBe('Qualification tab uses Allow element import for file input.')
    expect(out.proposed_destination).toBe('domain-skills/bi-web/prompt-editor.md')
  })

  it('reports the first missing field in fixed order', () => {
    for (const field of REQUIRED_FINDING_FIELDS) {
      const payload = validFinding()
      delete payload[field]
      expect(() => validateFindingPayload(payload)).toThrow(
        expect.objectContaining({ code: 'MISSING_REQUIRED_FIELD', field }),
      )
    }
  })

  it('reports only the first missing field even when multiple are absent', () => {
    const payload = validFinding()
    delete payload.captured_at
    delete payload.surface
    expect(() => validateFindingPayload(payload)).toThrow(
      expect.objectContaining({ field: 'captured_at' }),
    )
  })

  it('bubbles INVALID_DESTINATION from fragment validation', () => {
    const payload = { ...validFinding(), proposed_destination: '/abs/path.md' }
    expect(() => validateFindingPayload(payload)).toThrow(
      expect.objectContaining({ code: 'INVALID_DESTINATION' }),
    )
  })

  it('treats whitespace-only required fields as missing', () => {
    const payload = { ...validFinding(), snippet: '   ' }
    expect(() => validateFindingPayload(payload)).toThrow(
      expect.objectContaining({ code: 'MISSING_REQUIRED_FIELD', field: 'snippet' }),
    )
  })

  it('exposes REQUIRED_FINDING_FIELDS frozen in the exact spec order', () => {
    expect(REQUIRED_FINDING_FIELDS).toEqual([
      'captured_at', 'type', 'surface', 'proposed_destination',
      'evidence', 'finding', 'snippet', 'why',
    ])
    expect(Object.isFrozen(REQUIRED_FINDING_FIELDS)).toBe(true)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run lib/strategy-test/tests/findingSchema.test.mjs`
Expected: FAIL — module missing.

- [ ] **Step 3: Implement the module**

```javascript
// lib/strategy-test/findingSchema.mjs
import { validateDestinationFragment } from './runnerPaths.mjs'

export const REQUIRED_FINDING_FIELDS = Object.freeze([
  'captured_at',
  'type',
  'surface',
  'proposed_destination',
  'evidence',
  'finding',
  'snippet',
  'why',
])

function missingField(field) {
  const err = new Error(`missing required field: ${field}`)
  err.code = 'MISSING_REQUIRED_FIELD'
  err.field = field
  return err
}

function trimString(value) {
  return typeof value === 'string' ? value.trim() : ''
}

export function validateFindingPayload(raw) {
  const payload = raw && typeof raw === 'object' ? raw : {}
  const out = {}
  for (const field of REQUIRED_FINDING_FIELDS) {
    const trimmed = trimString(payload[field])
    if (!trimmed) throw missingField(field)
    out[field] = trimmed
  }
  out.proposed_destination = validateDestinationFragment(out.proposed_destination)
  return out
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run lib/strategy-test/tests/findingSchema.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/strategy-test/findingSchema.mjs lib/strategy-test/tests/findingSchema.test.mjs
git commit -m "feat(strategy-test): add findingSchema validator for candidate findings"
```

---

### Task 3: `findingPromotion.mjs` — pure promotion gates

**Files:**
- Create: `lib/strategy-test/findingPromotion.mjs`
- Test: `lib/strategy-test/tests/findingPromotion.test.mjs`

Pure module implementing the four gates (spec §`lib/strategy-test/findingPromotion.mjs`). Gate order is **fixed**: `durable → actionable → scoped → non-obvious`.

Exports:

- `normalizeText(text)` — lowercase, strip markdown fence lines (`^`+ three-or-more backticks or tildes, optional fence info), collapse whitespace runs to single space, trim.
- `fingerprint(finding)` — `normalizeText(finding.finding + ' ' + finding.snippet)` (used for duplicate collapse and for the non-obvious gate).
- `containsSecret(text)` — returns `true` if text contains any of: `Bearer `, `Set-Cookie:`, `JSESSIONID=`, `sessionid=`, `eyJ` (token start).
- `containsRunId(text, runId)` — per spec: when `runId.length >= 8`, substring check on normalized text; when `< 8`, whole-whitespace-delimited token only.
- `evaluateFinding({ finding, runId, destinationContent })` — returns `{ promotable: true }` or `{ promotable: false, reason: 'not_durable' | 'not_actionable' | 'not_scoped' | 'not_non_obvious' }`.

Gate rules (verbatim from spec):

- `durable` — pass only if `type ∈ {selector, quirk, workflow, url, api}`; reject `stale`; reject when `containsSecret(finding.finding + finding.snippet + finding.why + finding.evidence)` is true; reject when `containsRunId(... , runId)` is true; reject UUID-like (`/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i`).
- `actionable` — pass only if `finding.snippet.trim()` is non-empty (already guaranteed by schema; kept here for defense-in-depth).
- `scoped` — pass only if `finding.proposed_destination` resolves to exactly one file under `skills/strategy-test/` (`validateDestinationFragment` succeeds — already enforced at capture time; this gate additionally blocks cross-surface findings that don't live under `workflows/`).
- `non-obvious` — when `destinationContent === null`, pass unconditionally. Otherwise, pass only if `normalizeText(destinationContent).includes(fingerprint(finding))` is `false`.

Gate evaluation returns the **first** failing gate reason in the fixed order above.

- [ ] **Step 1: Write failing tests**

```javascript
// lib/strategy-test/tests/findingPromotion.test.mjs
import { describe, it, expect } from 'vitest'
import {
  normalizeText,
  fingerprint,
  containsSecret,
  containsRunId,
  evaluateFinding,
} from '../findingPromotion.mjs'

const baseFinding = () => ({
  captured_at: '2026-04-23T10:42:00Z',
  type: 'workflow',
  surface: 'bi-web',
  proposed_destination: 'domain-skills/bi-web/prompt-editor.md',
  evidence: 'manual run',
  finding: 'Qualification tab uses Allow element import.',
  snippet: 'click(x,y)',
  why: 'label differs',
})

describe('normalizeText', () => {
  it('lowercases, strips fences, collapses whitespace', () => {
    const input = 'Header\n\n```ts\nconst x = 1\n```\n\nLine\twith\ttabs'
    expect(normalizeText(input)).toBe('header const x = 1 line with tabs')
  })

  it('strips tilde fences of 3+', () => {
    expect(normalizeText('~~~\nabc\n~~~')).toBe('abc')
  })

  it('returns empty for null-like inputs', () => {
    expect(normalizeText('')).toBe('')
    expect(normalizeText(null)).toBe('')
  })
})

describe('fingerprint', () => {
  it('concatenates finding and snippet normalized', () => {
    expect(fingerprint({ finding: 'A B', snippet: '```\nC\n```' })).toBe('a b c')
  })
})

describe('containsSecret', () => {
  it.each([
    'Bearer abc.def',
    'Set-Cookie: JSESSIONID=abc',
    'JSESSIONID=abc',
    'sessionid=abc',
    'token eyJhbGci',
  ])('flags %s', (text) => {
    expect(containsSecret(text)).toBe(true)
  })

  it('ignores benign text', () => {
    expect(containsSecret('click(x,y)')).toBe(false)
  })
})

describe('containsRunId', () => {
  it('treats short run ids as whole tokens only', () => {
    expect(containsRunId('short run', 'short')).toBe(true)
    expect(containsRunId('shortest', 'short')).toBe(false)
  })

  it('treats long run ids as substrings', () => {
    expect(containsRunId('longerthan8chars-inside', 'longerthan8')).toBe(true)
  })
})

describe('evaluateFinding gates', () => {
  it('promotes a durable, actionable, scoped, non-obvious finding', () => {
    expect(evaluateFinding({ finding: baseFinding(), runId: 'run-1234', destinationContent: null }))
      .toEqual({ promotable: true })
  })

  it('rejects stale type as not_durable', () => {
    const f = { ...baseFinding(), type: 'stale' }
    expect(evaluateFinding({ finding: f, runId: 'run-1234', destinationContent: null }))
      .toEqual({ promotable: false, reason: 'not_durable' })
  })

  it('rejects finding with a bearer token', () => {
    const f = { ...baseFinding(), evidence: 'Bearer zzz' }
    expect(evaluateFinding({ finding: f, runId: 'run-1234', destinationContent: null }).reason)
      .toBe('not_durable')
  })

  it('rejects when run_id appears in evidence (long id, substring)', () => {
    const f = { ...baseFinding(), evidence: 'seen in run-12345678 output' }
    expect(evaluateFinding({ finding: f, runId: 'run-12345678', destinationContent: null }).reason)
      .toBe('not_durable')
  })

  it('rejects not_non_obvious when content already present', () => {
    const f = baseFinding()
    const existing = `${f.finding} ${f.snippet}`
    expect(evaluateFinding({ finding: f, runId: 'run-1234', destinationContent: existing }).reason)
      .toBe('not_non_obvious')
  })

  it('passes non_obvious when destination is null', () => {
    expect(evaluateFinding({ finding: baseFinding(), runId: 'run-1234', destinationContent: null }).promotable)
      .toBe(true)
  })

  it('gate order is durable → actionable → scoped → non_obvious', () => {
    // Stale + empty snippet: expect durable (first) to fire, not actionable.
    const f = { ...baseFinding(), type: 'stale', snippet: ' ' }
    expect(evaluateFinding({ finding: f, runId: 'r', destinationContent: null }).reason).toBe('not_durable')
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run lib/strategy-test/tests/findingPromotion.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Implement the module**

```javascript
// lib/strategy-test/findingPromotion.mjs
const DURABLE_TYPES = new Set(['selector', 'quirk', 'workflow', 'url', 'api'])
const SECRET_PATTERNS = [/Bearer\s/i, /Set-Cookie:/i, /JSESSIONID=/i, /sessionid=/i, /eyJ/]
const UUID_PATTERN = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i
const FENCE_LINE = /^[ \t]*(?:`{3,}|~{3,}).*$/gm

export function normalizeText(text) {
  if (typeof text !== 'string' || !text) return ''
  return text
    .toLowerCase()
    .replace(FENCE_LINE, '')
    .replace(/\s+/g, ' ')
    .trim()
}

export function fingerprint(finding) {
  return normalizeText(`${finding.finding} ${finding.snippet}`)
}

export function containsSecret(text) {
  if (!text) return false
  return SECRET_PATTERNS.some((pattern) => pattern.test(text))
}

export function containsRunId(text, runId) {
  if (!text || !runId) return false
  const normalizedText = normalizeText(text)
  const normalizedId = runId.toLowerCase().trim()
  if (!normalizedId) return false
  if (normalizedId.length >= 8) return normalizedText.includes(normalizedId)
  const tokens = normalizedText.split(' ')
  return tokens.includes(normalizedId)
}

function freeTextBlob(finding) {
  return `${finding.finding} ${finding.snippet} ${finding.why} ${finding.evidence}`
}

function gateDurable(finding, runId) {
  if (!DURABLE_TYPES.has(finding.type)) return false
  const blob = freeTextBlob(finding)
  if (containsSecret(blob)) return false
  if (containsRunId(blob, runId)) return false
  if (UUID_PATTERN.test(blob)) return false
  return true
}

function gateActionable(finding) {
  return typeof finding.snippet === 'string' && finding.snippet.trim().length > 0
}

function gateScoped(finding) {
  const frag = finding.proposed_destination
  if (typeof frag !== 'string' || !frag.endsWith('.md')) return false
  if (frag.startsWith('/') || frag.includes('\\') || frag.split('/').includes('..')) return false
  return true
}

function gateNonObvious(finding, destinationContent) {
  if (destinationContent === null || destinationContent === undefined) return true
  return !normalizeText(destinationContent).includes(fingerprint(finding))
}

export function evaluateFinding({ finding, runId, destinationContent }) {
  if (!gateDurable(finding, runId)) return { promotable: false, reason: 'not_durable' }
  if (!gateActionable(finding)) return { promotable: false, reason: 'not_actionable' }
  if (!gateScoped(finding)) return { promotable: false, reason: 'not_scoped' }
  if (!gateNonObvious(finding, destinationContent)) return { promotable: false, reason: 'not_non_obvious' }
  return { promotable: true }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run lib/strategy-test/tests/findingPromotion.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/strategy-test/findingPromotion.mjs lib/strategy-test/tests/findingPromotion.test.mjs
git commit -m "feat(strategy-test): add pure promotion gates for candidate findings"
```

---

### Task 4: `usageCapture.mjs` — usage parsing, observation log, canonical totals

**Files:**
- Create: `lib/strategy-test/usageCapture.mjs`
- Test: `lib/strategy-test/tests/usageCapture.test.mjs`

Exports:

- `USAGE_INSTRUCTION` — the literal instruction string:

  ```text
  <usage>
  total_tokens: <integer>
  tool_uses: <integer>
  duration_ms: <integer>
  </usage>
  ```

- `parseUsageFromText(text)` — returns `{ parse_status: 'valid' | 'missing' | 'malformed', totals? }`. Uses `parseAgentUsageBlock` from `lib/cost-tracker/usageParser.mjs`. If the block is absent entirely, `missing`. If a `<usage>` tag pair is present but parsing returns `null`, `malformed`. On `valid`, `totals` is `{ total_tokens, tool_uses, duration_ms }`.

- `seedRunUsageFile(runDir)` — writes the seed shape from spec §`run_usage.json` (requested: true, empty key lists, `coverage_status: 'not_reported'`, `breakdown_status: 'not_reported'`, zero totals, `total_tokens_scope: 'not_reported'`). Uses `writeJsonAtomic`.

- `appendUsageObservation(runDir, observation)` — append-only JSONL line to `usage_observations.jsonl`. Observation fields per spec §`usageCapture.mjs`: `{ usage_key, recorded_at, captured, parse_status, total_tokens?, tool_uses?, duration_ms? }`.

- `recomputeCanonical(runDir)` — reads `usage_observations.jsonl` line-by-line (skip malformed/truncated lines, do not fail), computes canonical `run_usage.json` and writes atomically. Rules:
  - `observedKeys = set of every recorded usage_key`
  - for each `usage_key`, the canonical observation is the **last** record (file order) with `parse_status === 'valid'`; absent if none.
  - `capturedKeys = keys with canonical observation`, `missingKeys = observedKeys − capturedKeys`.
  - `totals.total_tokens = sum of canonical total_tokens`; `tool_uses = sum`; `duration_ms = sum`.
  - Breakdown fields (`input_tokens`, `output_tokens`, `cache_read_tokens`, `cache_creation_tokens`) remain `0` in v1 (minimal usage block has no breakdown).
  - `coverage_status`:
    - `not_reported` when `capturedKeys.length === 0`
    - `complete` when `capturedKeys.length > 0 && missingKeys.length === 0`
    - `partial` otherwise
  - `breakdown_status`: `total_only` when `capturedKeys.length > 0` (v1 minimal block); `not_reported` otherwise.
  - `totals.total_tokens_scope`:
    - `not_reported` when `capturedKeys.length === 0`
    - `exact_all_keys` when `missingKeys.length === 0 && capturedKeys.length > 0`
    - `captured_keys_only` otherwise
  - Ensures both `captured_keys` and `missing_keys` arrays are sorted lexicographically for determinism.

- `recordUsageAttempt({ runDir, usageKey, rawText, now })` — high-level helper. Parses rawText, appends observation, recomputes canonical, returns a result object suitable for `record-usage --json` output.

- [ ] **Step 1: Write failing tests**

Key tests to cover:
1. `parseUsageFromText` — missing block → `missing`; `<usage>...</usage>` with integers → `valid`; malformed numbers → `malformed`; multiple blocks — take the first (existing `parseAgentUsageBlock` behavior).
2. `seedRunUsageFile` writes the full seed shape.
3. `appendUsageObservation` appends a single JSON line.
4. `recomputeCanonical`:
   - two keys both valid → `coverage_status=complete`, `total_tokens = sum`.
   - one valid + one missing → `partial`, `captured_keys_only`.
   - zero valid → `not_reported`.
   - latest-valid-wins: key `A` captured, then key `A` malformed → canonical for `A` stays at the earlier totals.
   - skips malformed JSONL lines without failing.
5. `recordUsageAttempt` returns `{ captured: true, parse_status omitted, source: 'usage_block' }` on valid, and `{ captured: false, parse_status: 'missing' | 'malformed' }` on failure.

```javascript
// lib/strategy-test/tests/usageCapture.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtemp, rm, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  USAGE_INSTRUCTION,
  parseUsageFromText,
  seedRunUsageFile,
  appendUsageObservation,
  recomputeCanonical,
  recordUsageAttempt,
} from '../usageCapture.mjs'

describe('parseUsageFromText', () => {
  it('returns valid with totals when block is well-formed', () => {
    const text = 'chatter\n<usage>\ntotal_tokens: 1234\ntool_uses: 4\nduration_ms: 12055\n</usage>\nmore'
    expect(parseUsageFromText(text)).toEqual({
      parse_status: 'valid',
      totals: { total_tokens: 1234, tool_uses: 4, duration_ms: 12055 },
    })
  })

  it('returns missing when no block present', () => {
    expect(parseUsageFromText('no block here')).toEqual({ parse_status: 'missing' })
  })

  it('returns malformed when block opens but content invalid', () => {
    const text = '<usage>\ntotal_tokens: not_a_number\n</usage>'
    expect(parseUsageFromText(text)).toEqual({ parse_status: 'malformed' })
  })
})

describe('seedRunUsageFile + recomputeCanonical + recordUsageAttempt', () => {
  let runDir
  beforeEach(async () => {
    runDir = await mkdtemp(join(tmpdir(), 'st-usage-'))
  })
  afterEach(async () => {
    await rm(runDir, { recursive: true, force: true })
  })

  const readUsage = async () => JSON.parse(await readFile(join(runDir, 'run_usage.json'), 'utf8'))

  it('seed file has the spec shape', async () => {
    await seedRunUsageFile(runDir)
    const seed = await readUsage()
    expect(seed).toMatchObject({
      requested: true,
      captured_keys: [],
      missing_keys: [],
      coverage_status: 'not_reported',
      breakdown_status: 'not_reported',
      totals: {
        input_tokens: 0, output_tokens: 0, cache_read_tokens: 0, cache_creation_tokens: 0,
        total_tokens: 0, tool_uses: 0, duration_ms: 0, total_tokens_scope: 'not_reported',
      },
    })
  })

  it('records a valid usage attempt and updates canonical totals', async () => {
    await seedRunUsageFile(runDir)
    const result = await recordUsageAttempt({
      runDir,
      usageKey: 'main',
      rawText: '<usage>\ntotal_tokens: 100\ntool_uses: 2\nduration_ms: 500\n</usage>',
      now: () => '2026-04-23T10:00:00Z',
    })
    expect(result).toMatchObject({ usage_key: 'main', captured: true, source: 'usage_block' })
    expect(result.parse_status).toBeUndefined()
    const canon = await readUsage()
    expect(canon.coverage_status).toBe('complete')
    expect(canon.totals.total_tokens).toBe(100)
    expect(canon.totals.total_tokens_scope).toBe('exact_all_keys')
    expect(canon.breakdown_status).toBe('total_only')
  })

  it('records a malformed attempt without disturbing prior valid totals', async () => {
    await seedRunUsageFile(runDir)
    await recordUsageAttempt({ runDir, usageKey: 'main', rawText: '<usage>\ntotal_tokens: 100\ntool_uses: 2\nduration_ms: 500\n</usage>', now: () => 't1' })
    const second = await recordUsageAttempt({ runDir, usageKey: 'main', rawText: '<usage>\ntotal_tokens: nope\n</usage>', now: () => 't2' })
    expect(second.captured).toBe(false)
    expect(second.parse_status).toBe('malformed')
    const canon = await readUsage()
    expect(canon.totals.total_tokens).toBe(100)
    expect(canon.captured_keys).toEqual(['main'])
  })

  it('computes partial coverage when one key missing and another captured', async () => {
    await seedRunUsageFile(runDir)
    await recordUsageAttempt({ runDir, usageKey: 'a', rawText: '<usage>\ntotal_tokens: 100\ntool_uses: 0\nduration_ms: 0\n</usage>', now: () => 't' })
    await recordUsageAttempt({ runDir, usageKey: 'b', rawText: 'no usage block', now: () => 't' })
    const canon = await readUsage()
    expect(canon.coverage_status).toBe('partial')
    expect(canon.captured_keys).toEqual(['a'])
    expect(canon.missing_keys).toEqual(['b'])
    expect(canon.totals.total_tokens_scope).toBe('captured_keys_only')
  })

  it('skips malformed JSONL lines in observation log when recomputing', async () => {
    await seedRunUsageFile(runDir)
    const log = join(runDir, 'usage_observations.jsonl')
    await writeFile(log, '{not valid json\n{"usage_key":"a","recorded_at":"t","captured":true,"parse_status":"valid","total_tokens":50,"tool_uses":1,"duration_ms":0}\n', 'utf8')
    await recomputeCanonical(runDir)
    const canon = await readUsage()
    expect(canon.totals.total_tokens).toBe(50)
    expect(canon.captured_keys).toEqual(['a'])
  })

  it('exposes USAGE_INSTRUCTION with the expected shape', () => {
    expect(USAGE_INSTRUCTION).toContain('<usage>')
    expect(USAGE_INSTRUCTION).toContain('total_tokens:')
    expect(USAGE_INSTRUCTION).toContain('tool_uses:')
    expect(USAGE_INSTRUCTION).toContain('duration_ms:')
    expect(USAGE_INSTRUCTION).toContain('</usage>')
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run lib/strategy-test/tests/usageCapture.test.mjs`
Expected: FAIL — module missing.

- [ ] **Step 3: Implement the module**

```javascript
// lib/strategy-test/usageCapture.mjs
import { appendFile, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseAgentUsageBlock } from '../cost-tracker/usageParser.mjs'
import { writeJsonAtomic } from './costRecordingCli.mjs'

export const USAGE_INSTRUCTION = [
  '<usage>',
  'total_tokens: <integer>',
  'tool_uses: <integer>',
  'duration_ms: <integer>',
  '</usage>',
].join('\n')

const USAGE_FILE = 'run_usage.json'
const OBS_FILE = 'usage_observations.jsonl'

function emptyTotals() {
  return {
    input_tokens: 0,
    output_tokens: 0,
    cache_read_tokens: 0,
    cache_creation_tokens: 0,
    total_tokens: 0,
    tool_uses: 0,
    duration_ms: 0,
    total_tokens_scope: 'not_reported',
  }
}

export async function seedRunUsageFile(runDir) {
  const seed = {
    requested: true,
    captured_keys: [],
    missing_keys: [],
    coverage_status: 'not_reported',
    breakdown_status: 'not_reported',
    totals: emptyTotals(),
  }
  await writeJsonAtomic(join(runDir, USAGE_FILE), seed)
  return seed
}

export function parseUsageFromText(text) {
  if (typeof text !== 'string' || !text) return { parse_status: 'missing' }
  if (!text.includes('<usage>')) return { parse_status: 'missing' }
  const parsed = parseAgentUsageBlock(text)
  if (!parsed) return { parse_status: 'malformed' }
  return {
    parse_status: 'valid',
    totals: {
      total_tokens: Number(parsed.total_tokens ?? 0),
      tool_uses: Number(parsed.tool_uses ?? 0),
      duration_ms: Number(parsed.duration_ms ?? 0),
    },
  }
}

export async function appendUsageObservation(runDir, observation) {
  await appendFile(join(runDir, OBS_FILE), `${JSON.stringify(observation)}\n`, 'utf8')
}

async function readObservations(runDir) {
  let raw
  try {
    raw = await readFile(join(runDir, OBS_FILE), 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return []
    throw error
  }
  const out = []
  for (const line of raw.split('\n')) {
    if (!line.trim()) continue
    try { out.push(JSON.parse(line)) } catch { /* skip malformed */ }
  }
  return out
}

function canonicalize(observations) {
  const observedOrder = []
  const seen = new Set()
  const latestValid = new Map()
  for (const obs of observations) {
    const key = obs?.usage_key
    if (typeof key !== 'string' || !key) continue
    if (!seen.has(key)) { seen.add(key); observedOrder.push(key) }
    if (obs.parse_status === 'valid') latestValid.set(key, obs)
  }
  const capturedKeys = [...latestValid.keys()].sort()
  const missingKeys = observedOrder.filter((k) => !latestValid.has(k)).sort()
  const totals = emptyTotals()
  for (const obs of latestValid.values()) {
    totals.total_tokens += Number(obs.total_tokens ?? 0)
    totals.tool_uses += Number(obs.tool_uses ?? 0)
    totals.duration_ms += Number(obs.duration_ms ?? 0)
  }
  const coverage_status = capturedKeys.length === 0
    ? 'not_reported'
    : missingKeys.length === 0 ? 'complete' : 'partial'
  const breakdown_status = capturedKeys.length === 0 ? 'not_reported' : 'total_only'
  totals.total_tokens_scope = capturedKeys.length === 0
    ? 'not_reported'
    : missingKeys.length === 0 ? 'exact_all_keys' : 'captured_keys_only'
  return {
    requested: true,
    captured_keys: capturedKeys,
    missing_keys: missingKeys,
    coverage_status,
    breakdown_status,
    totals,
  }
}

export async function recomputeCanonical(runDir) {
  const observations = await readObservations(runDir)
  const canon = canonicalize(observations)
  await writeJsonAtomic(join(runDir, USAGE_FILE), canon)
  return canon
}

export async function recordUsageAttempt({ runDir, usageKey, rawText, now = () => new Date().toISOString() }) {
  const parsed = parseUsageFromText(rawText)
  const observation = {
    usage_key: usageKey,
    recorded_at: now(),
    captured: parsed.parse_status === 'valid',
    parse_status: parsed.parse_status,
    ...(parsed.totals ?? {}),
  }
  await appendUsageObservation(runDir, observation)
  await recomputeCanonical(runDir)
  const result = {
    ok: true,
    usage_key: usageKey,
    requested: true,
    captured: observation.captured,
    observation_stored_in: join(runDir, OBS_FILE),
    canonical_stored_in: join(runDir, USAGE_FILE),
  }
  if (observation.captured) {
    result.source = 'usage_block'
  } else {
    result.parse_status = observation.parse_status
  }
  return result
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run lib/strategy-test/tests/usageCapture.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/strategy-test/usageCapture.mjs lib/strategy-test/tests/usageCapture.test.mjs
git commit -m "feat(strategy-test): add usageCapture with canonical run_usage totals"
```

---

### Task 5: `runStateStore.mjs` — atomic run state + finalize checkpoint

**Files:**
- Create: `lib/strategy-test/runStateStore.mjs`
- Test: `lib/strategy-test/tests/runStateStore.test.mjs`

Atomic read/write for `run_state.json` plus the `finalize_checkpoint` accessors used during retries.

Exports:

- `STATUSES = Object.freeze({ ACTIVE: 'active', FINALIZED: 'finalized', FINALIZED_WITH_CONFLICTS: 'finalized_with_conflicts', FINALIZE_FAILED: 'finalize_failed' })`
- `emptyCheckpoint()` — returns the `finalize_checkpoint` shape from spec §Run directory layout with `preexisting_modified_files: null`, all empty arrays/maps, `closed_stages: []`.
- `seedRunState(runDir, { runId })` — writes the initial `{ run_id, status: 'active', finalize_checkpoint: emptyCheckpoint() }`.
- `readRunState(runDir)` — reads and parses `run_state.json`; returns `{ ok: true, state }`, `{ ok: false, code: 'RUN_NOT_ACTIVE' }` if file missing, or `{ ok: false, code: 'RUN_STATE_CORRUPT' }` if parse fails.
- `writeRunState(runDir, state)` — `writeJsonAtomic`.
- `updateCheckpoint(state, patch)` — pure: returns new state with `finalize_checkpoint: { ...state.finalize_checkpoint, ...patch }`.
- `appendClosedStage(state, stageName)` — pure, **set semantics**: returns new state with `closed_stages` containing `stageName` exactly once.
- `hashFile(absPath)` — returns SHA-256 hex of UTF-8 content; `null` if file does not exist.

- [ ] **Step 1: Write failing tests**

```javascript
// lib/strategy-test/tests/runStateStore.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  STATUSES,
  emptyCheckpoint,
  seedRunState,
  readRunState,
  writeRunState,
  updateCheckpoint,
  appendClosedStage,
  hashFile,
} from '../runStateStore.mjs'

describe('runStateStore', () => {
  let runDir
  beforeEach(async () => { runDir = await mkdtemp(join(tmpdir(), 'st-state-')) })
  afterEach(async () => { await rm(runDir, { recursive: true, force: true }) })

  it('seed writes active state with empty checkpoint', async () => {
    await seedRunState(runDir, { runId: 'abc' })
    const result = await readRunState(runDir)
    expect(result).toEqual({
      ok: true,
      state: { run_id: 'abc', status: STATUSES.ACTIVE, finalize_checkpoint: emptyCheckpoint() },
    })
  })

  it('reads RUN_NOT_ACTIVE when missing', async () => {
    const result = await readRunState(runDir)
    expect(result).toEqual({ ok: false, code: 'RUN_NOT_ACTIVE' })
  })

  it('reads RUN_STATE_CORRUPT on invalid JSON', async () => {
    await writeFile(join(runDir, 'run_state.json'), 'not json', 'utf8')
    const result = await readRunState(runDir)
    expect(result).toEqual({ ok: false, code: 'RUN_STATE_CORRUPT' })
  })

  it('updateCheckpoint is pure and returns new state', () => {
    const state = { run_id: 'a', status: 'active', finalize_checkpoint: emptyCheckpoint() }
    const next = updateCheckpoint(state, { applied_doc_files: ['x.md'] })
    expect(state.finalize_checkpoint.applied_doc_files).toEqual([])
    expect(next.finalize_checkpoint.applied_doc_files).toEqual(['x.md'])
  })

  it('appendClosedStage is set-semantic and pure', () => {
    const state = { run_id: 'a', status: 'active', finalize_checkpoint: emptyCheckpoint() }
    const after1 = appendClosedStage(state, 'strategy-test session')
    const after2 = appendClosedStage(after1, 'strategy-test session')
    expect(after2.finalize_checkpoint.closed_stages).toEqual(['strategy-test session'])
  })

  it('hashFile returns null when the file does not exist', async () => {
    expect(await hashFile(join(runDir, 'missing.md'))).toBeNull()
  })

  it('hashFile returns hex digest for existing file', async () => {
    const path = join(runDir, 'x.md')
    await writeFile(path, 'abc', 'utf8')
    const hash = await hashFile(path)
    expect(hash).toMatch(/^[0-9a-f]{64}$/)
    // Known SHA-256 of "abc"
    expect(hash).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run lib/strategy-test/tests/runStateStore.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Implement the module**

```javascript
// lib/strategy-test/runStateStore.mjs
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { writeJsonAtomic } from './costRecordingCli.mjs'

export const STATUSES = Object.freeze({
  ACTIVE: 'active',
  FINALIZED: 'finalized',
  FINALIZED_WITH_CONFLICTS: 'finalized_with_conflicts',
  FINALIZE_FAILED: 'finalize_failed',
})

const STATE_FILE = 'run_state.json'

export function emptyCheckpoint() {
  return {
    preexisting_modified_files: null,
    prewrite_doc_file_hashes: {},
    planned_doc_file_hashes: {},
    applied_doc_files: [],
    already_promoted: [],
    staged_doc_files: [],
    closed_stages: [],
  }
}

export async function seedRunState(runDir, { runId }) {
  const state = {
    run_id: runId,
    status: STATUSES.ACTIVE,
    finalize_checkpoint: emptyCheckpoint(),
  }
  await writeJsonAtomic(join(runDir, STATE_FILE), state)
  return state
}

export async function readRunState(runDir) {
  let raw
  try {
    raw = await readFile(join(runDir, STATE_FILE), 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return { ok: false, code: 'RUN_NOT_ACTIVE' }
    return { ok: false, code: 'RUN_STATE_CORRUPT' }
  }
  try {
    return { ok: true, state: JSON.parse(raw) }
  } catch {
    return { ok: false, code: 'RUN_STATE_CORRUPT' }
  }
}

export async function writeRunState(runDir, state) {
  await writeJsonAtomic(join(runDir, STATE_FILE), state)
}

export function updateCheckpoint(state, patch) {
  return {
    ...state,
    finalize_checkpoint: { ...state.finalize_checkpoint, ...patch },
  }
}

export function appendClosedStage(state, stageName) {
  const current = state.finalize_checkpoint.closed_stages
  if (current.includes(stageName)) return state
  return updateCheckpoint(state, { closed_stages: [...current, stageName] })
}

export async function hashFile(absPath) {
  let content
  try { content = await readFile(absPath) } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
  return createHash('sha256').update(content).digest('hex')
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run lib/strategy-test/tests/runStateStore.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/strategy-test/runStateStore.mjs lib/strategy-test/tests/runStateStore.test.mjs
git commit -m "feat(strategy-test): add runStateStore for atomic run lifecycle state"
```

---

### Task 6: Extend `strategy-test-cost aggregate` with `--run-usage`

**Files:**
- Modify: `lib/strategy-test/costRecordingCli.mjs`
- Modify: `lib/strategy-test/tests/costRecordingCli.test.mjs`

The aggregate path today reads `run_usage.json` via `collectRunUsage()` (lines 179-196) which uses `collectUsageReportsWithFallback`. That path expects the **old** shape `{ input_tokens, output_tokens, cache_read_tokens, cache_creation_tokens }`. The new companion-runner `run_usage.json` is a richer shape with `captured_keys`, `coverage_status`, etc. We add a `--run-usage <path>` flag that reads the new shape directly and wires `run_usage_capture` into the cost report.

Behavior:

1. Parse `--run-usage <path>` from the `aggregate` subcommand arg list (default: absent).
2. When present:
   - Read the file; on missing / unreadable / invalid JSON, exit **non-zero** with `[strategy-test-cost] error: RUN_USAGE_INVALID — <detail>` and **do not** emit `cost_report.*`.
   - Validate the shape: must have `requested: true`, `captured_keys: array`, `missing_keys: array`, `coverage_status: string`, `breakdown_status: string`, `totals: object`.
3. Pass the parsed `run_usage_capture` summary into `aggregateEvents({ ..., runUsageCapture })`. Extend `aggregateEvents` contract minimally: the new field flows straight into `report.run_usage_capture` without modifying existing stage timing logic.
4. `cost_report.json` gains `run_usage_capture` per spec §Report shape extension:
   - zero-capture → `{ requested: true, captured: false, source: 'run_usage.json', captured_keys: [], missing_keys, coverage_status: 'not_reported', breakdown_status: 'not_reported', tool_uses, duration_ms }`
   - captured → `{ requested: true, captured: true, source: 'run_usage.json', captured_keys, missing_keys, coverage_status, breakdown_status, tool_uses, duration_ms }`
5. `cost_report.json.totals` uses `{ input_tokens, output_tokens, cache_read_tokens, cache_creation_tokens, total_tokens, total_tokens_scope }` from `run_usage.totals`.
6. `cost_report.md` adds a human-readable line: `Exact total_tokens captured for <N>/<M> usage keys; input/output breakdown not reported.` when `breakdown_status === 'total_only'`; `Token totals not reported.` when `coverage_status === 'not_reported'`.
7. `--run-usage` is ignored when absent; existing behavior (legacy `run_usage.json` file auto-discovery) remains for operators not using the companion runner.
8. Both `cost_report.json` and `cost_report.md` writes remain via `writeJsonAtomic` / `writeTextAtomic` (already the case). Aggregate must be **idempotent**: re-invocation overwrites.

**Design note:** Rather than widening `aggregateEvents` invasively, add a post-aggregate merge step in `costRecordingCli.mjs`: after `aggregateEvents` returns `report`, merge in `run_usage_capture` and override `report.totals` when the canonical shape is present. This keeps `lib/cost-tracker/` blissfully unaware of the new shape.

- [ ] **Step 1: Write failing tests**

Add to `lib/strategy-test/tests/costRecordingCli.test.mjs`:

```javascript
// Append to existing file
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runStrategyTestCostCli } from '../costRecordingCli.mjs'

describe('aggregate --run-usage', () => {
  let runDir
  const stdout = { chunks: [], write(x) { this.chunks.push(x) } }
  const stderr = { chunks: [], write(x) { this.chunks.push(x) } }

  beforeEach(async () => {
    runDir = await mkdtemp(join(tmpdir(), 'st-aggregate-'))
    stdout.chunks.length = 0
    stderr.chunks.length = 0
    await runStrategyTestCostCli(['init', runDir], { stdout, stderr })
    await runStrategyTestCostCli(['start', runDir, 'strategy-test session'], { stdout, stderr, now: () => '2026-04-23T10:00:00Z' })
    await runStrategyTestCostCli(['end', runDir, 'strategy-test session'], { stdout, stderr, now: () => '2026-04-23T10:05:00Z' })
  })
  afterEach(async () => { await rm(runDir, { recursive: true, force: true }) })

  it('emits run_usage_capture and totals from a canonical run_usage.json', async () => {
    const usagePath = join(runDir, 'run_usage.json')
    await writeFile(usagePath, JSON.stringify({
      requested: true,
      captured_keys: ['main'],
      missing_keys: [],
      coverage_status: 'complete',
      breakdown_status: 'total_only',
      totals: {
        input_tokens: 0, output_tokens: 0, cache_read_tokens: 0, cache_creation_tokens: 0,
        total_tokens: 127693, tool_uses: 61, duration_ms: 804313, total_tokens_scope: 'exact_all_keys',
      },
    }), 'utf8')

    const exit = await runStrategyTestCostCli(
      ['aggregate', runDir, '--run-usage', usagePath],
      { stdout, stderr, now: () => '2026-04-23T10:10:00Z' },
    )
    expect(exit).toBe(0)
    const report = JSON.parse(await readFile(join(runDir, 'cost_report.json'), 'utf8'))
    expect(report.run_usage_capture).toMatchObject({
      requested: true,
      captured: true,
      source: 'run_usage.json',
      captured_keys: ['main'],
      missing_keys: [],
      coverage_status: 'complete',
      breakdown_status: 'total_only',
      tool_uses: 61,
      duration_ms: 804313,
    })
    expect(report.totals.total_tokens).toBe(127693)
    expect(report.totals.total_tokens_scope).toBe('exact_all_keys')
    const md = await readFile(join(runDir, 'cost_report.md'), 'utf8')
    expect(md).toContain('Exact total_tokens captured for 1/1 usage keys')
  })

  it('emits zero-capture shape when run_usage records only missing keys', async () => {
    const usagePath = join(runDir, 'run_usage.json')
    await writeFile(usagePath, JSON.stringify({
      requested: true,
      captured_keys: [], missing_keys: ['main'],
      coverage_status: 'not_reported', breakdown_status: 'not_reported',
      totals: {
        input_tokens: 0, output_tokens: 0, cache_read_tokens: 0, cache_creation_tokens: 0,
        total_tokens: 0, tool_uses: 0, duration_ms: 0, total_tokens_scope: 'not_reported',
      },
    }), 'utf8')
    const exit = await runStrategyTestCostCli(['aggregate', runDir, '--run-usage', usagePath], { stdout, stderr })
    expect(exit).toBe(0)
    const report = JSON.parse(await readFile(join(runDir, 'cost_report.json'), 'utf8'))
    expect(report.run_usage_capture).toMatchObject({
      captured: false, source: 'run_usage.json', coverage_status: 'not_reported',
    })
    expect(report.totals.total_tokens_scope).toBe('not_reported')
  })

  it('exits non-zero with RUN_USAGE_INVALID when the file is missing or malformed', async () => {
    const exit = await runStrategyTestCostCli(['aggregate', runDir, '--run-usage', join(runDir, 'missing.json')], { stdout, stderr })
    expect(exit).not.toBe(0)
    expect(stderr.chunks.join('')).toContain('RUN_USAGE_INVALID')
  })

  it('is idempotent when re-invoked (overwrites cost_report.*)', async () => {
    const usagePath = join(runDir, 'run_usage.json')
    await writeFile(usagePath, JSON.stringify({
      requested: true, captured_keys: ['main'], missing_keys: [],
      coverage_status: 'complete', breakdown_status: 'total_only',
      totals: { input_tokens: 0, output_tokens: 0, cache_read_tokens: 0, cache_creation_tokens: 0, total_tokens: 10, tool_uses: 0, duration_ms: 0, total_tokens_scope: 'exact_all_keys' },
    }), 'utf8')
    await runStrategyTestCostCli(['aggregate', runDir, '--run-usage', usagePath], { stdout, stderr })
    const exit = await runStrategyTestCostCli(['aggregate', runDir, '--run-usage', usagePath], { stdout, stderr })
    expect(exit).toBe(0)
    const report = JSON.parse(await readFile(join(runDir, 'cost_report.json'), 'utf8'))
    expect(report.totals.total_tokens).toBe(10)
  })
})
```

- [ ] **Step 2: Run the new tests to verify they fail**

Run: `npx vitest run lib/strategy-test/tests/costRecordingCli.test.mjs`
Expected: FAIL on the `aggregate --run-usage` block.

- [ ] **Step 3: Implement the flag handling**

Edit `lib/strategy-test/costRecordingCli.mjs`:

1. Update `usageText()` to include `[--run-usage <path>]` under `aggregate`.
2. In the `aggregate` branch, parse `--run-usage` via `readFlagValue(rest, '--run-usage')` (the flag-parser helper already exists and supports positional args after the subcommand).
3. Add a helper:

```javascript
async function readCanonicalRunUsage(path, stderr) {
  try {
    const raw = await readFile(path, 'utf8')
    const parsed = JSON.parse(raw)
    const required = ['requested', 'captured_keys', 'missing_keys', 'coverage_status', 'breakdown_status', 'totals']
    for (const key of required) {
      if (!(key in parsed)) throw new Error(`missing field ${key}`)
    }
    return { ok: true, canonical: parsed }
  } catch (error) {
    stderr.write(`[strategy-test-cost] error: RUN_USAGE_INVALID — ${error.message}\n`)
    return { ok: false }
  }
}

function buildRunUsageCapture(canonical) {
  const captured = canonical.captured_keys.length > 0
  return {
    requested: Boolean(canonical.requested),
    captured,
    source: 'run_usage.json',
    captured_keys: [...canonical.captured_keys],
    missing_keys: [...canonical.missing_keys],
    coverage_status: canonical.coverage_status,
    breakdown_status: canonical.breakdown_status,
    tool_uses: Number(canonical.totals?.tool_uses ?? 0),
    duration_ms: Number(canonical.totals?.duration_ms ?? 0),
  }
}
```

4. After computing `report = aggregateEvents(...)`, merge the capture:

```javascript
if (runUsagePath) {
  const { ok, canonical } = await readCanonicalRunUsage(runUsagePath, stderr)
  if (!ok) return 1
  report.run_usage_capture = buildRunUsageCapture(canonical)
  report.totals = {
    input_tokens: canonical.totals.input_tokens ?? 0,
    output_tokens: canonical.totals.output_tokens ?? 0,
    cache_read_tokens: canonical.totals.cache_read_tokens ?? 0,
    cache_creation_tokens: canonical.totals.cache_creation_tokens ?? 0,
    total_tokens: canonical.totals.total_tokens ?? 0,
    total_tokens_scope: canonical.totals.total_tokens_scope ?? 'not_reported',
  }
}
```

5. Extend the markdown renderer surface. Because `renderReportMarkdown` lives in `lib/cost-tracker/reportBuilder.mjs` and we do **not** modify that module, append a trailing section in `costRecordingCli.mjs` after calling `renderReportMarkdown(report)`:

```javascript
function renderRunUsageCaptureSection(capture) {
  if (!capture) return ''
  const lines = ['', '## Run usage capture', '']
  if (capture.coverage_status === 'not_reported') {
    lines.push('Token totals not reported.')
  } else {
    const n = capture.captured_keys.length
    const m = n + capture.missing_keys.length
    if (capture.breakdown_status === 'total_only') {
      lines.push(`Exact total_tokens captured for ${n}/${m} usage keys; input/output breakdown not reported.`)
    } else if (capture.breakdown_status === 'exact_breakdown') {
      lines.push(`Exact input/output breakdown captured for ${n}/${m} usage keys.`)
    }
  }
  return `${lines.join('\n')}\n`
}
```

Append this output to the rendered markdown before `writeTextAtomic`:

```javascript
const md = renderReportMarkdown(report) + renderRunUsageCaptureSection(report.run_usage_capture)
await writeTextAtomic(join(runDir, 'cost_report.md'), md)
```

6. Update the `aggregate` branch to thread `runUsagePath` through. Full updated branch (replace lines 271-307):

```javascript
if (subcommand === 'aggregate') {
  if (!await pathExists(runDir)) {
    stderr.write('[strategy-test-cost] error: run directory does not exist\n')
    return 1
  }

  const runUsagePath = readFlagValue(rest, '--run-usage')

  const index = dedupeStageEntries(await loadStageIndexForAggregate(runDir, stderr), stderr)
  const raw = await readEventsRaw(runDir, stderr)
  if (raw === null) return 1

  if (explicitRunId && index?.run_id && explicitRunId !== index.run_id) {
    stderr.write(`[strategy-test-cost] warning: aggregate --run-id (${explicitRunId}) overrides stored run_id (${index.run_id})\n`)
  }

  const registrationEvents = (index?.stages || []).map((entry) => ({
    kind: 'register',
    stage: entry.stage,
    attempt: entry.attempt,
    timestamp: entry.registered_at,
  }))

  const events = parseEvents(raw, registrationEvents, stderr)
  const reportRunId = explicitRunId || index?.run_id || basename(runDir)

  let runUsage = null
  let canonicalRunUsage = null
  if (runUsagePath) {
    const result = await readCanonicalRunUsage(runUsagePath, stderr)
    if (!result.ok) return 1
    canonicalRunUsage = result.canonical
  } else {
    runUsage = await collectRunUsage(runDir, stderr)
  }

  const report = aggregateEvents({
    runId: reportRunId,
    events,
    usageReports: [],
    runUsage,
  })

  if (canonicalRunUsage) {
    report.run_usage_capture = buildRunUsageCapture(canonicalRunUsage)
    report.totals = {
      input_tokens: canonicalRunUsage.totals.input_tokens ?? 0,
      output_tokens: canonicalRunUsage.totals.output_tokens ?? 0,
      cache_read_tokens: canonicalRunUsage.totals.cache_read_tokens ?? 0,
      cache_creation_tokens: canonicalRunUsage.totals.cache_creation_tokens ?? 0,
      total_tokens: canonicalRunUsage.totals.total_tokens ?? 0,
      total_tokens_scope: canonicalRunUsage.totals.total_tokens_scope ?? 'not_reported',
    }
  }

  await writeJsonAtomic(join(runDir, 'cost_report.json'), report)
  const md = renderReportMarkdown(report) + renderRunUsageCaptureSection(report.run_usage_capture)
  await writeTextAtomic(join(runDir, 'cost_report.md'), md)
  return 0
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run lib/strategy-test/tests/costRecordingCli.test.mjs`
Expected: PASS, including the new `aggregate --run-usage` cases and existing cases.

- [ ] **Step 5: Commit**

```bash
git add lib/strategy-test/costRecordingCli.mjs lib/strategy-test/tests/costRecordingCli.test.mjs
git commit -m "feat(strategy-test): add --run-usage flag to strategy-test-cost aggregate"
```

---

### Task 7: Idempotent `start` / `end` in `strategy-test-cost`

**Files:**
- Modify: `lib/strategy-test/costRecordingCli.mjs`
- Modify: `lib/strategy-test/tests/costRecordingCli.test.mjs`

Spec §Default run lifecycle rules 12-14: `start` for an already-open stage is a strict no-op; `end` for an already-closed stage is a strict no-op. `cost_events.jsonl` is the source of truth for “open” vs “closed”.

Definitions:

- A stage `S` is **open** when the last `start`/`end` event with `event.stage === S` has `kind === 'start'`.
- A stage `S` is **closed** when the last such event is `kind === 'end'`.
- No prior event → neither open nor closed (regular `start` appends; regular `end` also appends, matching existing behavior).

Behavior change:

- Before appending a `start` event, scan `cost_events.jsonl`. If `S` is already open, append nothing, return `0` silently (no stderr noise).
- Before appending an `end` event, scan similarly. If `S` is already closed, append nothing, return `0`.
- Index registration still runs (it is idempotent at the index layer per existing `registerStage`).

- [ ] **Step 1: Write failing tests**

Append to `lib/strategy-test/tests/costRecordingCli.test.mjs`:

```javascript
describe('idempotent start / end', () => {
  let runDir
  const stdout = { write() {} }
  const stderr = { chunks: [], write(x) { this.chunks.push(x) } }

  beforeEach(async () => {
    runDir = await mkdtemp(join(tmpdir(), 'st-idem-'))
    stderr.chunks.length = 0
    await runStrategyTestCostCli(['init', runDir], { stdout, stderr })
  })
  afterEach(async () => { await rm(runDir, { recursive: true, force: true }) })

  const readEventLines = async () => {
    const raw = await readFile(join(runDir, 'cost_events.jsonl'), 'utf8')
    return raw.split('\n').filter(Boolean).map((l) => JSON.parse(l))
  }

  it('second start for an already-open stage is a no-op', async () => {
    await runStrategyTestCostCli(['start', runDir, 'consolidate findings'], { stdout, stderr, now: () => 't1' })
    const exit = await runStrategyTestCostCli(['start', runDir, 'consolidate findings'], { stdout, stderr, now: () => 't2' })
    expect(exit).toBe(0)
    const events = await readEventLines()
    const starts = events.filter((e) => e.kind === 'start' && e.stage === 'consolidate findings')
    expect(starts).toHaveLength(1)
  })

  it('end after end is a no-op for the same stage', async () => {
    await runStrategyTestCostCli(['start', runDir, 's'], { stdout, stderr, now: () => 't1' })
    await runStrategyTestCostCli(['end', runDir, 's'], { stdout, stderr, now: () => 't2' })
    const exit = await runStrategyTestCostCli(['end', runDir, 's'], { stdout, stderr, now: () => 't3' })
    expect(exit).toBe(0)
    const events = await readEventLines()
    const ends = events.filter((e) => e.kind === 'end' && e.stage === 's')
    expect(ends).toHaveLength(1)
  })

  it('start of a new stage after closing the previous stage still appends', async () => {
    await runStrategyTestCostCli(['start', runDir, 'a'], { stdout, stderr, now: () => 't1' })
    await runStrategyTestCostCli(['end', runDir, 'a'], { stdout, stderr, now: () => 't2' })
    await runStrategyTestCostCli(['start', runDir, 'b'], { stdout, stderr, now: () => 't3' })
    const events = await readEventLines()
    const starts = events.filter((e) => e.kind === 'start')
    expect(starts.map((e) => e.stage)).toEqual(['a', 'b'])
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run lib/strategy-test/tests/costRecordingCli.test.mjs`
Expected: FAIL on idempotency block (second `start` currently appends a second event).

- [ ] **Step 3: Implement idempotency**

Add helper to `lib/strategy-test/costRecordingCli.mjs`:

```javascript
async function lastEventForStage(runDir, stage) {
  const raw = await readEventsRaw(runDir, { write() {} })
  if (!raw) return null
  let last = null
  for (const line of raw.split('\n')) {
    if (!line.trim()) continue
    let parsed
    try { parsed = JSON.parse(line) } catch { continue }
    if (parsed?.stage === stage && (parsed.kind === 'start' || parsed.kind === 'end')) {
      last = parsed
    }
  }
  return last
}
```

Update the `start`/`end` branch. After `await writeStageIndex(runDir, nextIndex)` and before `appendEvent`:

```javascript
const last = await lastEventForStage(runDir, cleanStage)
if (subcommand === 'start' && last?.kind === 'start') return 0
if (subcommand === 'end' && last?.kind === 'end') return 0

const event = subcommand === 'start'
  ? buildStartEvent({ stage: cleanStage, attempt, timestamp: now() })
  : buildEndEvent({ stage: cleanStage, attempt, timestamp: now() })

await appendEvent(runDir, event)
return 0
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run lib/strategy-test/tests/costRecordingCli.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/strategy-test/costRecordingCli.mjs lib/strategy-test/tests/costRecordingCli.test.mjs
git commit -m "feat(strategy-test): make strategy-test-cost start/end idempotent"
```

---

### Task 8: `consolidatorRendering.mjs` — snippet and scaffold renderers

**Files:**
- Create: `lib/strategy-test/consolidatorRendering.mjs`
- Test: `lib/strategy-test/tests/consolidatorRendering.test.mjs`

Pure renderers. Spec §`consolidator.mjs` “Writeback is code-driven”.

Exports:

- `renderSnippetFragment(finding)` — returns the deterministic markdown fragment:

  ```markdown
  ## <finding.finding>

  ```text
  <finding.snippet>
  ```

  Why: <finding.why>
  Evidence: <finding.evidence>
  ```

  Fields are inserted verbatim; no trimming beyond what `findingSchema` already did. Always ends with a single trailing newline.

- `renderScaffold({ finding })` — returns the full scaffold header for a newly-created topic file:

  ```markdown
  Purpose: Durable notes for <humanized-basename> on <surface>.
  Related: <relatedSuffix>

  ```

  Then immediately followed by the rendered snippet fragment. `relatedSuffix` is the caller's responsibility — the scaffold renderer accepts a `parentReadmeExists` flag and emits `./README.md` when true, otherwise empty (line ends right after `Related:`).

- `humanizeBasename(fragment)` — strips `.md`, replaces `-` and `_` with spaces. (`'prompt-editor.md'` → `'prompt editor'`.)

- [ ] **Step 1: Write failing tests**

```javascript
// lib/strategy-test/tests/consolidatorRendering.test.mjs
import { describe, it, expect } from 'vitest'
import {
  renderSnippetFragment,
  renderScaffold,
  humanizeBasename,
} from '../consolidatorRendering.mjs'

const finding = {
  captured_at: '2026-04-23T10:42:00Z',
  type: 'workflow',
  surface: 'bi-web',
  proposed_destination: 'domain-skills/bi-web/prompt-editor.md',
  evidence: 'manual run',
  finding: 'Qualification tab uses Allow element import',
  snippet: 'click(x,y)',
  why: 'label differs',
}

describe('humanizeBasename', () => {
  it('strips .md and replaces separators with spaces', () => {
    expect(humanizeBasename('prompt-editor.md')).toBe('prompt editor')
    expect(humanizeBasename('my_topic.md')).toBe('my topic')
    expect(humanizeBasename('nested/path/alpha-beta_gamma.md')).toBe('alpha beta gamma')
  })
})

describe('renderSnippetFragment', () => {
  it('renders heading, code fence, why, evidence, trailing newline', () => {
    const out = renderSnippetFragment(finding)
    expect(out).toBe([
      '## Qualification tab uses Allow element import',
      '',
      '```text',
      'click(x,y)',
      '```',
      '',
      'Why: label differs',
      'Evidence: manual run',
      '',
    ].join('\n'))
  })

  it('preserves multi-line snippet content verbatim inside the fence', () => {
    const f = { ...finding, snippet: 'line1\nline2' }
    const out = renderSnippetFragment(f)
    expect(out).toContain('```text\nline1\nline2\n```')
  })
})

describe('renderScaffold', () => {
  it('emits Purpose + Related ./README.md when parent README exists', () => {
    const scaffold = renderScaffold({ finding, parentReadmeExists: true })
    expect(scaffold).toContain('Purpose: Durable notes for prompt editor on bi-web.')
    expect(scaffold).toContain('Related: ./README.md')
  })

  it('emits Related: with no value when no parent README', () => {
    const scaffold = renderScaffold({ finding, parentReadmeExists: false })
    const lines = scaffold.split('\n')
    expect(lines).toContain('Related:')
  })

  it('header is followed by a blank line before content', () => {
    const scaffold = renderScaffold({ finding, parentReadmeExists: true })
    // header block ends at the first blank line following Related:
    const blankIdx = scaffold.split('\n').findIndex((l, i, arr) => i > 0 && arr[i - 1].startsWith('Related:') && l === '')
    expect(blankIdx).toBeGreaterThan(-1)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run lib/strategy-test/tests/consolidatorRendering.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Implement the module**

```javascript
// lib/strategy-test/consolidatorRendering.mjs
import { basename } from 'node:path'

export function humanizeBasename(fragment) {
  const base = basename(fragment).replace(/\.md$/, '')
  return base.replace(/[-_]/g, ' ')
}

export function renderSnippetFragment(finding) {
  return [
    `## ${finding.finding}`,
    '',
    '```text',
    finding.snippet,
    '```',
    '',
    `Why: ${finding.why}`,
    `Evidence: ${finding.evidence}`,
    '',
  ].join('\n')
}

export function renderScaffold({ finding, parentReadmeExists }) {
  const humanName = humanizeBasename(finding.proposed_destination)
  const relatedLine = parentReadmeExists ? 'Related: ./README.md' : 'Related:'
  return [
    `Purpose: Durable notes for ${humanName} on ${finding.surface}.`,
    relatedLine,
    '',
    '',
  ].join('\n') + renderSnippetFragment(finding)
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run lib/strategy-test/tests/consolidatorRendering.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/strategy-test/consolidatorRendering.mjs lib/strategy-test/tests/consolidatorRendering.test.mjs
git commit -m "feat(strategy-test): add consolidator snippet and scaffold renderers"
```

---

### Task 9: `insertionAnchor.mjs` — snippet insertion anchor logic

**Files:**
- Create: `lib/strategy-test/insertionAnchor.mjs`
- Test: `lib/strategy-test/tests/insertionAnchor.test.mjs`

Pure module. Spec §`consolidator.mjs` “Insertion anchor rule”.

A **snippet section** is a four-marker sequence: `## ` heading, one fenced code block, `Why:`, `Evidence:` (in that order), ending at the next `## ` or EOF. Partial matches are not snippet sections.

Exports:

- `findSnippetSections(content)` — returns array of `{ start, end }` line ranges (half-open) for each snippet section.
- `findFirstNonSnippetHeading(content, afterLine)` — returns the line index of the first `## ` heading after `afterLine` that is not part of a snippet section; `-1` if none.
- `findHeaderBlockEnd(content)` — finds the first blank line after the last `Related:` line; returns the line index of that blank line + 1; if no blank line, returns the line after `Related:`. If no `Related:` line exists, returns `-1` (header block absent).
- `computeInsertionIndex(content)` — returns the line index at which to insert a new snippet section, per spec rules:
  1. if any snippet sections exist and any non-snippet `## ` heading appears after the last snippet section, insert immediately after the last snippet section and before that heading.
  2. else if any snippet sections exist, insert at the end of the last snippet section.
  3. else if no snippet section but a non-snippet `## ` heading exists after the header block (or at document start), insert immediately before that heading.
  4. else if a `Related:` header block exists, insert right after the header block end.
  5. else insert at end-of-file.

  The returned index is a **line number** (0-based). Callers splice by lines.

- `insertSectionAtIndex(content, lineIndex, section)` — returns new content string with `section` inserted at the given line boundary. `section` is expected to already include a trailing newline.

- [ ] **Step 1: Write failing tests**

```javascript
// lib/strategy-test/tests/insertionAnchor.test.mjs
import { describe, it, expect } from 'vitest'
import {
  findSnippetSections,
  computeInsertionIndex,
  insertSectionAtIndex,
} from '../insertionAnchor.mjs'

const scaffoldOnly = `Purpose: x
Related: ./README.md

`

const withOneSnippet = `Purpose: x
Related: ./README.md

## Alpha

\`\`\`text
a
\`\`\`

Why: w
Evidence: e

`

const snippetThenHeading = `${withOneSnippet}## Other non-snippet heading

Some paragraph.
`

const noHeaderBlock = `Just some text

## Non-snippet heading
`

describe('findSnippetSections', () => {
  it('finds the one complete snippet section', () => {
    const sections = findSnippetSections(withOneSnippet)
    expect(sections).toHaveLength(1)
  })

  it('does not classify a partial section (missing Evidence) as a snippet section', () => {
    const partial = `${scaffoldOnly}## Alpha\n\n\`\`\`text\na\n\`\`\`\n\nWhy: w\n`
    expect(findSnippetSections(partial)).toHaveLength(0)
  })
})

describe('computeInsertionIndex', () => {
  it('scaffold-only: inserts after header block', () => {
    const idx = computeInsertionIndex(scaffoldOnly)
    const lines = scaffoldOnly.split('\n')
    expect(lines[idx - 1]).toBe('')  // blank line ending header block
  })

  it('existing snippet: inserts after last snippet section', () => {
    const idx = computeInsertionIndex(withOneSnippet)
    const lines = withOneSnippet.split('\n')
    // Should be right after Evidence + blank line
    expect(lines[idx - 1]).toBe('')
    expect(lines[idx - 2]).toBe('Evidence: e')
  })

  it('non-snippet heading after snippets: inserts between them', () => {
    const idx = computeInsertionIndex(snippetThenHeading)
    const lines = snippetThenHeading.split('\n')
    expect(lines[idx]).toBe('## Other non-snippet heading')
  })

  it('no header block, non-snippet heading present: inserts before heading', () => {
    const idx = computeInsertionIndex(noHeaderBlock)
    const lines = noHeaderBlock.split('\n')
    expect(lines[idx]).toBe('## Non-snippet heading')
  })

  it('empty or headerless content: inserts at EOF', () => {
    expect(computeInsertionIndex('plain text\n')).toBe(2)
  })
})

describe('insertSectionAtIndex', () => {
  it('splices a section at the boundary', () => {
    const out = insertSectionAtIndex('a\nb\nc\n', 1, 'X\n')
    expect(out).toBe('a\nX\nb\nc\n')
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run lib/strategy-test/tests/insertionAnchor.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Implement the module**

```javascript
// lib/strategy-test/insertionAnchor.mjs
function splitLines(content) {
  return content.split('\n')
}

function lineIsH2(line) {
  return /^## /.test(line)
}

function lineIsFenceOpen(line) {
  return /^```/.test(line)
}

function findFenceClose(lines, startIndex) {
  for (let i = startIndex + 1; i < lines.length; i++) {
    if (lineIsFenceOpen(lines[i])) return i
  }
  return -1
}

function parseSnippetSection(lines, headingIndex) {
  // Layout: ## heading, (optional blank), ```, ..., ```, (optional blank), Why:, Evidence:, ...
  let i = headingIndex + 1
  while (i < lines.length && lines[i].trim() === '') i++
  if (i >= lines.length || !lineIsFenceOpen(lines[i])) return null
  const closeIdx = findFenceClose(lines, i)
  if (closeIdx === -1) return null
  let j = closeIdx + 1
  while (j < lines.length && lines[j].trim() === '') j++
  if (j >= lines.length || !/^Why:/.test(lines[j])) return null
  const whyIdx = j
  j += 1
  while (j < lines.length && lines[j].trim() === '') j++
  if (j >= lines.length || !/^Evidence:/.test(lines[j])) return null
  const evidenceIdx = j
  let end = evidenceIdx + 1
  while (end < lines.length && !lineIsH2(lines[end])) end++
  return { start: headingIndex, end }
}

export function findSnippetSections(content) {
  const lines = splitLines(content)
  const sections = []
  for (let i = 0; i < lines.length; i++) {
    if (!lineIsH2(lines[i])) continue
    const section = parseSnippetSection(lines, i)
    if (section) {
      sections.push(section)
      i = section.end - 1
    }
  }
  return sections
}

function findFirstNonSnippetHeadingAfter(lines, afterIndex, snippetRanges) {
  for (let i = Math.max(0, afterIndex); i < lines.length; i++) {
    if (!lineIsH2(lines[i])) continue
    const insideSnippet = snippetRanges.some((s) => i >= s.start && i < s.end)
    if (!insideSnippet) return i
  }
  return -1
}

function findHeaderBlockEnd(lines) {
  let lastRelated = -1
  for (let i = 0; i < lines.length; i++) {
    if (/^Related:/.test(lines[i])) lastRelated = i
  }
  if (lastRelated === -1) return -1
  for (let i = lastRelated + 1; i < lines.length; i++) {
    if (lines[i].trim() === '') return i + 1
  }
  return lastRelated + 1
}

export function computeInsertionIndex(content) {
  const lines = splitLines(content)
  const sections = findSnippetSections(content)

  if (sections.length > 0) {
    const last = sections[sections.length - 1]
    const nextHeading = findFirstNonSnippetHeadingAfter(lines, last.end, sections)
    if (nextHeading !== -1) return nextHeading
    return last.end
  }

  const headerEnd = findHeaderBlockEnd(lines)
  const nextHeading = findFirstNonSnippetHeadingAfter(lines, headerEnd === -1 ? 0 : headerEnd, [])
  if (nextHeading !== -1) return nextHeading
  if (headerEnd !== -1) return headerEnd
  return lines.length
}

export function insertSectionAtIndex(content, lineIndex, section) {
  const lines = splitLines(content)
  const before = lines.slice(0, lineIndex).join('\n')
  const after = lines.slice(lineIndex).join('\n')
  const joiner = before.length && !before.endsWith('\n') ? '\n' : ''
  const sectionWithNewline = section.endsWith('\n') ? section : `${section}\n`
  return (before ? `${before}${joiner}` : '') + sectionWithNewline + after
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run lib/strategy-test/tests/insertionAnchor.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/strategy-test/insertionAnchor.mjs lib/strategy-test/tests/insertionAnchor.test.mjs
git commit -m "feat(strategy-test): add insertionAnchor for snippet section placement"
```

---

### Task 10: `relatedLinks.mjs` — Related: line management

**Files:**
- Create: `lib/strategy-test/relatedLinks.mjs`
- Test: `lib/strategy-test/tests/relatedLinks.test.mjs`

Pure module. Spec §`consolidator.mjs` “`Related:` link contract”.

Exports:

- `parseRelatedLine(line)` — given a line starting with `Related:`, returns the array of whitespace-separated path tokens (after the prefix). Returns `[]` when absent.
- `mergeRelatedTokens(existing, additions)` — merges two arrays, dedupes by exact string equality, sorts lexicographically. Pure.
- `renderRelatedLine(tokens)` — returns `'Related:'` when empty, else `'Related: <tok1> <tok2> ...'`.
- `updateRelatedInContent(content, additions)` — returns new content with the `Related:` line updated (or inserted after `Purpose:`, or at top of file if no `Purpose:`, per spec):
  - If a `Related:` line exists: tokenize → merge with additions → render → replace in place.
  - Else if a `Purpose:` line exists: insert `Related: <additions-sorted>` immediately after it.
  - Else: prepend `Related: <additions-sorted>\n` to the file.

- [ ] **Step 1: Write failing tests**

```javascript
// lib/strategy-test/tests/relatedLinks.test.mjs
import { describe, it, expect } from 'vitest'
import {
  parseRelatedLine,
  mergeRelatedTokens,
  renderRelatedLine,
  updateRelatedInContent,
} from '../relatedLinks.mjs'

describe('parseRelatedLine', () => {
  it('returns [] for "Related:"', () => {
    expect(parseRelatedLine('Related:')).toEqual([])
  })
  it('splits on whitespace after the prefix', () => {
    expect(parseRelatedLine('Related: ./README.md ./child-a.md')).toEqual(['./README.md', './child-a.md'])
  })
})

describe('mergeRelatedTokens', () => {
  it('dedupes and sorts lexicographically', () => {
    expect(mergeRelatedTokens(['./b.md', './a.md'], ['./a.md', './c.md']))
      .toEqual(['./a.md', './b.md', './c.md'])
  })
})

describe('renderRelatedLine', () => {
  it('renders empty as "Related:"', () => {
    expect(renderRelatedLine([])).toBe('Related:')
  })
  it('joins tokens with a single space', () => {
    expect(renderRelatedLine(['./a.md', './b.md'])).toBe('Related: ./a.md ./b.md')
  })
})

describe('updateRelatedInContent', () => {
  it('updates an existing Related: line in place, sorted + deduped', () => {
    const content = 'Purpose: x\nRelated: ./b.md\n\nbody\n'
    expect(updateRelatedInContent(content, ['./a.md', './b.md']))
      .toBe('Purpose: x\nRelated: ./a.md ./b.md\n\nbody\n')
  })

  it('inserts after Purpose: when no Related: exists', () => {
    const content = 'Purpose: x\n\nbody\n'
    expect(updateRelatedInContent(content, ['./a.md']))
      .toBe('Purpose: x\nRelated: ./a.md\n\nbody\n')
  })

  it('prepends when neither Purpose: nor Related: exist', () => {
    const content = 'body only\n'
    expect(updateRelatedInContent(content, ['./a.md']))
      .toBe('Related: ./a.md\nbody only\n')
  })

  it('is a no-op when no additions supplied and line already exists', () => {
    const content = 'Purpose: x\nRelated: ./a.md\nbody\n'
    expect(updateRelatedInContent(content, [])).toBe(content)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run lib/strategy-test/tests/relatedLinks.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Implement the module**

```javascript
// lib/strategy-test/relatedLinks.mjs
const RELATED_PREFIX = /^Related:\s*/

export function parseRelatedLine(line) {
  if (!/^Related:/.test(line)) return []
  const rest = line.replace(RELATED_PREFIX, '').trim()
  if (!rest) return []
  return rest.split(/\s+/)
}

export function mergeRelatedTokens(existing, additions) {
  const set = new Set([...(existing || []), ...(additions || [])])
  return [...set].sort()
}

export function renderRelatedLine(tokens) {
  if (!tokens || tokens.length === 0) return 'Related:'
  return `Related: ${tokens.join(' ')}`
}

export function updateRelatedInContent(content, additions) {
  const lines = content.split('\n')
  const relatedIndex = lines.findIndex((l) => /^Related:/.test(l))
  if (relatedIndex !== -1) {
    const merged = mergeRelatedTokens(parseRelatedLine(lines[relatedIndex]), additions)
    if (merged.length === 0 && parseRelatedLine(lines[relatedIndex]).length === 0) return content
    const rendered = renderRelatedLine(merged)
    if (lines[relatedIndex] === rendered) return content
    const next = [...lines]
    next[relatedIndex] = rendered
    return next.join('\n')
  }

  const purposeIndex = lines.findIndex((l) => /^Purpose:/.test(l))
  const rendered = renderRelatedLine(mergeRelatedTokens([], additions))
  if (purposeIndex !== -1) {
    const next = [...lines.slice(0, purposeIndex + 1), rendered, ...lines.slice(purposeIndex + 1)]
    return next.join('\n')
  }
  return `${rendered}\n${content}`
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run lib/strategy-test/tests/relatedLinks.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/strategy-test/relatedLinks.mjs lib/strategy-test/tests/relatedLinks.test.mjs
git commit -m "feat(strategy-test): add relatedLinks for auto-managed Related: lines"
```

---

### Task 11: `topicMap.mjs` — SKILL.md topic-map updates

**Files:**
- Create: `lib/strategy-test/topicMap.mjs`
- Test: `lib/strategy-test/tests/topicMap.test.mjs`

Pure module. Spec §`consolidator.mjs` “`SKILL.md` topic-map update contract”.

Classification rules (from spec):

- path under `workflows/` → section `### By workflow`
- path matching `domain-skills/*/README.md` → section `### By surface`
- other paths under `domain-skills/`, and all paths under `interaction-skills/` → section `### By UI mechanic`
- path under `benchmarks/` → section `### Benchmarks`

Each bullet entry: `` - `<relative-path-from-skills/strategy-test>` — <summary> ``

Exports:

- `classifyTopicMapSection(fragment)` — returns `'By workflow' | 'By surface' | 'By UI mechanic' | 'Benchmarks' | null`.
- `formatTopicMapEntry(fragment, summary)` — returns the bullet line.
- `upsertTopicMapEntry(content, { fragment, summary })` — returns new content with the topic map bullet inserted or updated under the classified section. If an entry with a matching path already exists, leave its summary untouched (only the path token can change — which is what Topic Growth triggers via a separate call).
- `updateTopicMapPathForGrowth(content, { oldFragment, newFragment })` — finds a bullet whose path token equals `<oldFragment>` under any section, and rewrites the path token to `<newFragment>`; summary preserved unchanged.

Conventions:

- Section headings must already exist in `SKILL.md`. When a section is absent, the upsert function throws `{ code: 'TOPIC_MAP_SECTION_MISSING', section }` so the caller can surface a clear error (this rarely happens in practice — existing SKILL.md already has all four sections).
- Bullets within a section are appended at the end, preserving existing order.

- [ ] **Step 1: Write failing tests**

```javascript
// lib/strategy-test/tests/topicMap.test.mjs
import { describe, it, expect } from 'vitest'
import {
  classifyTopicMapSection,
  formatTopicMapEntry,
  upsertTopicMapEntry,
  updateTopicMapPathForGrowth,
} from '../topicMap.mjs'

const skeleton = `# strategy-test

## Topic map

### By workflow

- \`workflows/cost-recording.md\` — Cost recording workflow

### By surface

- \`domain-skills/bi-web/README.md\` — BI Web surface

### By UI mechanic

- \`interaction-skills/dropdowns.md\` — Dropdowns

### Benchmarks

`

describe('classifyTopicMapSection', () => {
  it.each([
    ['workflows/x.md', 'By workflow'],
    ['domain-skills/bi-web/README.md', 'By surface'],
    ['domain-skills/bi-web/prompt-editor.md', 'By UI mechanic'],
    ['interaction-skills/x.md', 'By UI mechanic'],
    ['benchmarks/x.md', 'Benchmarks'],
    ['other/x.md', null],
  ])('%s -> %s', (frag, expected) => {
    expect(classifyTopicMapSection(frag)).toBe(expected)
  })
})

describe('formatTopicMapEntry', () => {
  it('renders a backtick-wrapped path with em-dash separator', () => {
    expect(formatTopicMapEntry('domain-skills/bi-web/prompt-editor.md', 'Prompt editor'))
      .toBe('- `domain-skills/bi-web/prompt-editor.md` — Prompt editor')
  })
})

describe('upsertTopicMapEntry', () => {
  it('inserts a new entry at the end of its section', () => {
    const out = upsertTopicMapEntry(skeleton, {
      fragment: 'domain-skills/bi-web/prompt-editor.md',
      summary: 'Prompt editor notes',
    })
    expect(out).toContain('- `domain-skills/bi-web/prompt-editor.md` — Prompt editor notes')
    // Must be under ### By UI mechanic
    const byUiIdx = out.indexOf('### By UI mechanic')
    const benchIdx = out.indexOf('### Benchmarks')
    const entryIdx = out.indexOf('prompt-editor.md')
    expect(entryIdx).toBeGreaterThan(byUiIdx)
    expect(entryIdx).toBeLessThan(benchIdx)
  })

  it('leaves existing entry summary untouched', () => {
    const out = upsertTopicMapEntry(skeleton, {
      fragment: 'interaction-skills/dropdowns.md',
      summary: 'Some new summary',
    })
    expect(out).toContain('`interaction-skills/dropdowns.md` — Dropdowns')
    expect(out).not.toContain('Some new summary')
  })

  it('throws when the target section is missing', () => {
    const noBench = skeleton.replace('### Benchmarks\n', '')
    expect(() => upsertTopicMapEntry(noBench, { fragment: 'benchmarks/x.md', summary: 'b' }))
      .toThrow(expect.objectContaining({ code: 'TOPIC_MAP_SECTION_MISSING' }))
  })
})

describe('updateTopicMapPathForGrowth', () => {
  it('rewrites the path token only, preserving summary', () => {
    const out = updateTopicMapPathForGrowth(skeleton, {
      oldFragment: 'interaction-skills/dropdowns.md',
      newFragment: 'interaction-skills/dropdowns/',
    })
    expect(out).toContain('- `interaction-skills/dropdowns/` — Dropdowns')
    expect(out).not.toContain('interaction-skills/dropdowns.md')
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run lib/strategy-test/tests/topicMap.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Implement the module**

```javascript
// lib/strategy-test/topicMap.mjs
const SECTION_HEADERS = {
  'By workflow': '### By workflow',
  'By surface': '### By surface',
  'By UI mechanic': '### By UI mechanic',
  'Benchmarks': '### Benchmarks',
}

function topicError(code, extra = {}) {
  const err = new Error(code)
  err.code = code
  Object.assign(err, extra)
  return err
}

export function classifyTopicMapSection(fragment) {
  if (fragment.startsWith('workflows/')) return 'By workflow'
  if (/^domain-skills\/[^/]+\/README\.md$/.test(fragment)) return 'By surface'
  if (fragment.startsWith('domain-skills/')) return 'By UI mechanic'
  if (fragment.startsWith('interaction-skills/')) return 'By UI mechanic'
  if (fragment.startsWith('benchmarks/')) return 'Benchmarks'
  return null
}

export function formatTopicMapEntry(fragment, summary) {
  return `- \`${fragment}\` — ${summary}`
}

function findSectionBounds(lines, header) {
  const start = lines.findIndex((l) => l.trim() === header)
  if (start === -1) return null
  let end = lines.length
  for (let i = start + 1; i < lines.length; i++) {
    if (/^### /.test(lines[i])) { end = i; break }
  }
  return { start, end }
}

function pathTokenMatches(line, fragment) {
  const match = line.match(/^-\s+`([^`]+)`\s+—\s+/)
  return match ? match[1] === fragment : false
}

export function upsertTopicMapEntry(content, { fragment, summary }) {
  const section = classifyTopicMapSection(fragment)
  if (!section) throw topicError('TOPIC_MAP_UNKNOWN_SECTION', { fragment })
  const header = SECTION_HEADERS[section]
  const lines = content.split('\n')
  const bounds = findSectionBounds(lines, header)
  if (!bounds) throw topicError('TOPIC_MAP_SECTION_MISSING', { section })

  for (let i = bounds.start + 1; i < bounds.end; i++) {
    if (pathTokenMatches(lines[i], fragment)) return content
  }

  let insertAt = bounds.end
  while (insertAt > bounds.start + 1 && lines[insertAt - 1].trim() === '') insertAt--

  const entry = formatTopicMapEntry(fragment, summary)
  const next = [...lines.slice(0, insertAt), entry, ...lines.slice(insertAt)]
  return next.join('\n')
}

export function updateTopicMapPathForGrowth(content, { oldFragment, newFragment }) {
  const lines = content.split('\n')
  const next = lines.map((line) => {
    const match = line.match(/^(-\s+`)([^`]+)(`\s+—\s+.*)$/)
    if (!match || match[2] !== oldFragment) return line
    return `${match[1]}${newFragment}${match[3]}`
  })
  return next.join('\n')
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run lib/strategy-test/tests/topicMap.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/strategy-test/topicMap.mjs lib/strategy-test/tests/topicMap.test.mjs
git commit -m "feat(strategy-test): add topicMap upsert and growth-path rewriter"
```

---

### Task 12: `topicGrowth.mjs` — Topic Growth Rule

**Files:**
- Create: `lib/strategy-test/topicGrowth.mjs`
- Test: `lib/strategy-test/tests/topicGrowth.test.mjs`

Pure module. Spec §Consolidation contract “Topic Growth evaluation rule”.

Rule: A topic file that, after merging rendered finding fragments, reaches `>= 200` total lines (including blank lines and the scaffold header) must be promoted to `<topic>/README.md` in the same finalize diff.

Exports:

- `countLines(text)` — returns the count of newline-terminated lines plus one for any trailing content without a newline (cross-platform safe; `\r\n` counts as one line).
- `shouldPromoteToFolder({ mergedContent })` — returns `true` when `countLines(mergedContent) >= 200`.
- `planTopicGrowth({ fragment })` — returns the promotion plan describing what to write, given a flat source fragment:

  ```
  {
    sourceFragment: 'domain-skills/bi-web/prompt-editor.md',
    newFolderFragment: 'domain-skills/bi-web/prompt-editor/',
    newReadmeFragment: 'domain-skills/bi-web/prompt-editor/README.md',
    removeSource: true,
  }
  ```

  Throws `{ code: 'TOPIC_GROWTH_INVALID', message }` if the fragment is already a folder path (ends in `/`) or if it equals a `README.md` (growth of a folder README is a design out-of-scope in v1).

- [ ] **Step 1: Write failing tests**

```javascript
// lib/strategy-test/tests/topicGrowth.test.mjs
import { describe, it, expect } from 'vitest'
import { countLines, shouldPromoteToFolder, planTopicGrowth } from '../topicGrowth.mjs'

describe('countLines', () => {
  it('counts blank lines and trailing content', () => {
    expect(countLines('a\n\nb')).toBe(3)
    expect(countLines('a\n\nb\n')).toBe(3)
    expect(countLines('')).toBe(0)
  })

  it('treats \r\n as one line separator', () => {
    expect(countLines('a\r\nb\r\n')).toBe(2)
  })
})

describe('shouldPromoteToFolder', () => {
  it('returns false for small files', () => {
    const small = 'abc\n'.repeat(50)
    expect(shouldPromoteToFolder({ mergedContent: small })).toBe(false)
  })

  it('returns true when the merged content has ≥ 200 lines', () => {
    const big = 'line\n'.repeat(200)
    expect(shouldPromoteToFolder({ mergedContent: big })).toBe(true)
  })
})

describe('planTopicGrowth', () => {
  it('produces the folder layout plan for a flat topic', () => {
    expect(planTopicGrowth({ fragment: 'domain-skills/bi-web/prompt-editor.md' })).toEqual({
      sourceFragment: 'domain-skills/bi-web/prompt-editor.md',
      newFolderFragment: 'domain-skills/bi-web/prompt-editor/',
      newReadmeFragment: 'domain-skills/bi-web/prompt-editor/README.md',
      removeSource: true,
    })
  })

  it('rejects a README.md target', () => {
    expect(() => planTopicGrowth({ fragment: 'domain-skills/bi-web/README.md' }))
      .toThrow(expect.objectContaining({ code: 'TOPIC_GROWTH_INVALID' }))
  })

  it('rejects a folder-style path', () => {
    expect(() => planTopicGrowth({ fragment: 'domain-skills/bi-web/' }))
      .toThrow(expect.objectContaining({ code: 'TOPIC_GROWTH_INVALID' }))
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run lib/strategy-test/tests/topicGrowth.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Implement the module**

```javascript
// lib/strategy-test/topicGrowth.mjs
const GROWTH_THRESHOLD = 200

export function countLines(text) {
  if (!text) return 0
  const normalized = text.replace(/\r\n/g, '\n')
  const lines = normalized.split('\n')
  if (lines.length && lines[lines.length - 1] === '') lines.pop()
  return lines.length
}

export function shouldPromoteToFolder({ mergedContent }) {
  return countLines(mergedContent) >= GROWTH_THRESHOLD
}

export function planTopicGrowth({ fragment }) {
  if (!fragment || typeof fragment !== 'string') {
    const err = new Error('fragment is required')
    err.code = 'TOPIC_GROWTH_INVALID'
    throw err
  }
  if (fragment.endsWith('/')) {
    const err = new Error('cannot promote a folder path')
    err.code = 'TOPIC_GROWTH_INVALID'
    throw err
  }
  if (/README\.md$/.test(fragment)) {
    const err = new Error('cannot promote a README.md directly')
    err.code = 'TOPIC_GROWTH_INVALID'
    throw err
  }
  const base = fragment.replace(/\.md$/, '')
  return {
    sourceFragment: fragment,
    newFolderFragment: `${base}/`,
    newReadmeFragment: `${base}/README.md`,
    removeSource: true,
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run lib/strategy-test/tests/topicGrowth.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/strategy-test/topicGrowth.mjs lib/strategy-test/tests/topicGrowth.test.mjs
git commit -m "feat(strategy-test): add topicGrowth rule (>=200 lines → folder)"
```

---

### Task 13: `gitStaging.mjs` — git status + add/rm helpers

**Files:**
- Create: `lib/strategy-test/gitStaging.mjs`
- Test: `lib/strategy-test/tests/gitStaging.test.mjs`

I/O boundary for git interactions. Scoped narrowly to `skills/strategy-test/**`.

Exports:

- `preexistingModifiedFiles({ cwd })` — runs `git status --porcelain --untracked-files=all -- skills/strategy-test` (capture stdout), parses each line into `{ xy, path }` per `git status --porcelain` format, returns sorted array of paths. Untracked files show up with `?? ` prefix per format; all non-clean entries are returned (conflict-eligible per spec §Git behavior).
- `stageFile({ cwd, path })` — runs `git add <path>` with `{ cwd }`.
- `stageDeletion({ cwd, path })` — runs `git rm <path>` with `{ cwd }`.
- Throws `{ code: 'GIT_COMMAND_FAILED', stderr, status, command }` when git exits non-zero.

Implementation uses `execFile` from `node:child_process` (Promise-wrapped) — avoid shell injection:

```javascript
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
const execFileP = promisify(execFile)
```

Testing notes:

- For unit tests, accept an injected `runGit({ args, cwd })` via function parameter with a default that uses `execFile`. This lets tests stub git without touching a real repo.
- Integration path is covered later in sessionRunner integration tests that set up a real throwaway git repo with `git init` + `git commit`.

- [ ] **Step 1: Write failing tests**

```javascript
// lib/strategy-test/tests/gitStaging.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import {
  preexistingModifiedFiles,
  stageFile,
  stageDeletion,
} from '../gitStaging.mjs'

const execFileP = promisify(execFile)

async function initRepo(cwd) {
  await execFileP('git', ['init', '-q'], { cwd })
  await execFileP('git', ['config', 'user.email', 'test@example.com'], { cwd })
  await execFileP('git', ['config', 'user.name', 'Test'], { cwd })
  await execFileP('git', ['config', 'commit.gpgsign', 'false'], { cwd })
  await mkdir(join(cwd, 'skills/strategy-test/domain-skills/bi-web'), { recursive: true })
  await writeFile(join(cwd, 'skills/strategy-test/domain-skills/bi-web/README.md'), 'initial\n', 'utf8')
  await execFileP('git', ['add', '.'], { cwd })
  await execFileP('git', ['commit', '-q', '-m', 'init'], { cwd })
}

describe('gitStaging', () => {
  let cwd
  beforeEach(async () => {
    cwd = await mkdtemp(join(tmpdir(), 'st-git-'))
    await initRepo(cwd)
  })
  afterEach(async () => { await rm(cwd, { recursive: true, force: true }) })

  it('preexistingModifiedFiles returns [] for a clean repo', async () => {
    expect(await preexistingModifiedFiles({ cwd })).toEqual([])
  })

  it('returns modified path when a tracked file is edited', async () => {
    await writeFile(join(cwd, 'skills/strategy-test/domain-skills/bi-web/README.md'), 'changed\n', 'utf8')
    expect(await preexistingModifiedFiles({ cwd })).toEqual(['skills/strategy-test/domain-skills/bi-web/README.md'])
  })

  it('returns untracked path', async () => {
    await writeFile(join(cwd, 'skills/strategy-test/domain-skills/bi-web/prompt-editor.md'), 'new\n', 'utf8')
    expect(await preexistingModifiedFiles({ cwd })).toEqual(['skills/strategy-test/domain-skills/bi-web/prompt-editor.md'])
  })

  it('stageFile stages a new file', async () => {
    const path = 'skills/strategy-test/domain-skills/bi-web/prompt-editor.md'
    await writeFile(join(cwd, path), 'new\n', 'utf8')
    await stageFile({ cwd, path })
    const { stdout } = await execFileP('git', ['status', '--porcelain', path], { cwd })
    expect(stdout.startsWith('A ')).toBe(true)
  })

  it('stageDeletion stages a removal of a tracked file', async () => {
    const path = 'skills/strategy-test/domain-skills/bi-web/README.md'
    await stageDeletion({ cwd, path })
    const { stdout } = await execFileP('git', ['status', '--porcelain', path], { cwd })
    expect(stdout.startsWith('D ')).toBe(true)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run lib/strategy-test/tests/gitStaging.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Implement the module**

```javascript
// lib/strategy-test/gitStaging.mjs
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const execFileP = promisify(execFile)

function gitError(code, { stderr = '', status, command }) {
  const err = new Error(`${command}: ${stderr}`)
  err.code = code
  err.stderr = stderr
  err.status = status
  err.command = command
  return err
}

async function runGit({ cwd, args }) {
  try {
    const { stdout } = await execFileP('git', args, { cwd, maxBuffer: 10 * 1024 * 1024 })
    return stdout
  } catch (error) {
    throw gitError('GIT_COMMAND_FAILED', {
      stderr: error.stderr?.toString() ?? '',
      status: error.code,
      command: `git ${args.join(' ')}`,
    })
  }
}

function parsePorcelainLine(line) {
  if (!line || line.length < 4) return null
  const xy = line.slice(0, 2)
  const path = line.slice(3).trim()
  return { xy, path }
}

export async function preexistingModifiedFiles({ cwd }) {
  const stdout = await runGit({
    cwd,
    args: ['status', '--porcelain', '--untracked-files=all', '--', 'skills/strategy-test'],
  })
  const paths = []
  for (const line of stdout.split('\n')) {
    const parsed = parsePorcelainLine(line)
    if (parsed?.path) paths.push(parsed.path)
  }
  return paths.sort()
}

export async function stageFile({ cwd, path }) {
  await runGit({ cwd, args: ['add', '--', path] })
}

export async function stageDeletion({ cwd, path }) {
  await runGit({ cwd, args: ['rm', '--', path] })
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run lib/strategy-test/tests/gitStaging.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/strategy-test/gitStaging.mjs lib/strategy-test/tests/gitStaging.test.mjs
git commit -m "feat(strategy-test): add gitStaging helpers for skills/strategy-test scope"
```

---

### Task 14: `consolidator.mjs` — I/O orchestrator

**Files:**
- Create: `lib/strategy-test/consolidator.mjs`
- Test: `lib/strategy-test/tests/consolidator.test.mjs`

Central I/O boundary. Spec §`consolidator.mjs` + §Consolidation contract.

Orchestrates:

1. Read `findings.jsonl` (skipping malformed lines).
2. Group by `proposed_destination`; within each group, sort by `captured_at` ascending, then by `fingerprint` ascending.
3. For each finding, call `evaluateFinding` against the current destination file content. Collect `promoted` and `skipped` records (with reasons).
4. Within a destination, collapse within-run duplicates (same destination + same fingerprint) — each duplicate beyond the first becomes a `skipped` record with `reason: 'collapsed_duplicate'`.
5. Render merged content for each destination (scaffold + fragments if creating; snippet-appended if updating). Compute whether Topic Growth fires.
6. Return a plan object: `{ writes: [{ path, content, action }], deletions: [path], consolidationReport }`. The runner's finalize path applies writes, records checkpoint, and stages files.

**This module does not write files or stage.** That moves to `sessionRunner.mjs` (Task 17+). Consolidator is a **plan generator**; making it return a plan keeps staging and checkpoint tightly in one place.

Exports:

- `readFindings(runDir)` — returns array of parsed finding objects; skips malformed JSONL lines.
- `groupAndSort(findings)` — pure: groups by `proposed_destination`, sorts each group deterministically (by `captured_at` asc, then `fingerprint` asc).
- `planConsolidation({ runDir, repoRoot, runId })` — high-level orchestration; returns `{ writes, deletions, consolidationReport }`. Does I/O for reading existing destination files; no writes, no staging.
- `emitTopicMapUpdate(writes, { fragment, summary, growthPath })` — helper that computes whether `SKILL.md` also needs to be in the write list and adds it.

For now, limit scope: the first version of `planConsolidation` handles the happy path (gate evaluation, duplicate collapse, scaffold vs append, topic map for new sections). Topic Growth and parent README `Related:` links are covered fully in Task 15. Conflict detection is out of scope here — it happens in `sessionRunner.finalizeRun()`.

- [ ] **Step 1: Write failing tests**

```javascript
// lib/strategy-test/tests/consolidator.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtemp, rm, writeFile, mkdir, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readFindings, groupAndSort, planConsolidation } from '../consolidator.mjs'

const goodFinding = (overrides = {}) => ({
  captured_at: '2026-04-23T10:00:00Z',
  type: 'workflow',
  surface: 'bi-web',
  proposed_destination: 'domain-skills/bi-web/prompt-editor.md',
  evidence: 'run',
  finding: 'The prompt editor requires clicking Allow element import.',
  snippet: 'playwright-cli click(x,y)',
  why: 'UI label is misleading',
  ...overrides,
})

describe('readFindings', () => {
  let runDir
  beforeEach(async () => { runDir = await mkdtemp(join(tmpdir(), 'st-cons-')) })
  afterEach(async () => { await rm(runDir, { recursive: true, force: true }) })

  it('returns [] when findings.jsonl is missing', async () => {
    expect(await readFindings(runDir)).toEqual([])
  })

  it('skips malformed lines and returns valid ones', async () => {
    await writeFile(join(runDir, 'findings.jsonl'),
      `${JSON.stringify(goodFinding())}\nnot json\n${JSON.stringify(goodFinding({ captured_at: '2026-04-23T11:00:00Z' }))}\n`,
      'utf8')
    expect((await readFindings(runDir)).length).toBe(2)
  })
})

describe('groupAndSort', () => {
  it('groups by destination and sorts ascending by captured_at', () => {
    const f1 = goodFinding({ captured_at: '2026-04-23T12:00:00Z' })
    const f2 = goodFinding({ captured_at: '2026-04-23T10:00:00Z' })
    const f3 = goodFinding({ proposed_destination: 'domain-skills/bi-web/other.md' })
    const grouped = groupAndSort([f1, f2, f3])
    expect(Object.keys(grouped)).toEqual(['domain-skills/bi-web/other.md', 'domain-skills/bi-web/prompt-editor.md'])
    expect(grouped['domain-skills/bi-web/prompt-editor.md'][0]).toBe(f2)
  })
})

describe('planConsolidation (happy path)', () => {
  let runDir, repoRoot
  beforeEach(async () => {
    runDir = await mkdtemp(join(tmpdir(), 'st-cons-run-'))
    repoRoot = await mkdtemp(join(tmpdir(), 'st-cons-repo-'))
    // Skeleton SKILL.md
    await mkdir(join(repoRoot, 'skills/strategy-test/domain-skills/bi-web'), { recursive: true })
    await writeFile(join(repoRoot, 'skills/strategy-test/SKILL.md'), `# strategy-test\n\n## Topic map\n\n### By workflow\n\n### By surface\n\n- \`domain-skills/bi-web/README.md\` — BI Web\n\n### By UI mechanic\n\n### Benchmarks\n`, 'utf8')
    await writeFile(join(repoRoot, 'skills/strategy-test/domain-skills/bi-web/README.md'), 'Purpose: BI Web\nRelated:\n\n', 'utf8')
  })
  afterEach(async () => {
    await rm(runDir, { recursive: true, force: true })
    await rm(repoRoot, { recursive: true, force: true })
  })

  it('plans creation of a new topic file and SKILL.md topic-map update', async () => {
    await writeFile(join(runDir, 'findings.jsonl'), `${JSON.stringify(goodFinding())}\n`, 'utf8')
    const plan = await planConsolidation({ runDir, repoRoot, runId: 'r-1' })
    const paths = plan.writes.map((w) => w.path)
    expect(paths).toContain('skills/strategy-test/domain-skills/bi-web/prompt-editor.md')
    expect(paths).toContain('skills/strategy-test/SKILL.md')
    const newFile = plan.writes.find((w) => w.path.endsWith('prompt-editor.md'))
    expect(newFile.action).toBe('created')
    expect(newFile.content).toContain('Purpose: Durable notes for prompt editor on bi-web.')
    expect(plan.consolidationReport.promoted).toEqual(expect.arrayContaining([
      expect.objectContaining({ destination: 'skills/strategy-test/domain-skills/bi-web/prompt-editor.md', action: 'created' }),
    ]))
  })

  it('collapses within-run duplicates into a single skipped record', async () => {
    const dup = goodFinding({ captured_at: '2026-04-23T11:00:00Z' })
    await writeFile(join(runDir, 'findings.jsonl'),
      `${JSON.stringify(goodFinding())}\n${JSON.stringify(dup)}\n`, 'utf8')
    const plan = await planConsolidation({ runDir, repoRoot, runId: 'r-1' })
    const skipped = plan.consolidationReport.skipped.filter((s) => s.reason === 'collapsed_duplicate')
    expect(skipped).toHaveLength(1)
  })

  it('records gate failures with correct reason', async () => {
    const bad = goodFinding({ type: 'stale' })
    await writeFile(join(runDir, 'findings.jsonl'), `${JSON.stringify(bad)}\n`, 'utf8')
    const plan = await planConsolidation({ runDir, repoRoot, runId: 'r-1' })
    expect(plan.consolidationReport.skipped[0].reason).toBe('not_durable')
    expect(plan.writes.length).toBe(0)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run lib/strategy-test/tests/consolidator.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Implement the module**

```javascript
// lib/strategy-test/consolidator.mjs
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { evaluateFinding, fingerprint } from './findingPromotion.mjs'
import { resolveDestinationPath } from './runnerPaths.mjs'
import { renderScaffold, renderSnippetFragment, humanizeBasename } from './consolidatorRendering.mjs'
import { computeInsertionIndex, insertSectionAtIndex } from './insertionAnchor.mjs'
import { upsertTopicMapEntry, classifyTopicMapSection } from './topicMap.mjs'

const FINDINGS_FILE = 'findings.jsonl'
const SKILL_MD_PATH = 'skills/strategy-test/SKILL.md'

export async function readFindings(runDir) {
  let raw
  try { raw = await readFile(join(runDir, FINDINGS_FILE), 'utf8') }
  catch (error) { if (error.code === 'ENOENT') return []; throw error }
  const out = []
  for (const line of raw.split('\n')) {
    if (!line.trim()) continue
    try { out.push(JSON.parse(line)) } catch { /* skip malformed */ }
  }
  return out
}

export function groupAndSort(findings) {
  const groups = {}
  for (const f of findings) {
    const dest = f.proposed_destination
    if (!groups[dest]) groups[dest] = []
    groups[dest].push(f)
  }
  const sortedKeys = [...Object.keys(groups)].sort()
  const out = {}
  for (const key of sortedKeys) {
    out[key] = [...groups[key]].sort((a, b) => {
      if (a.captured_at < b.captured_at) return -1
      if (a.captured_at > b.captured_at) return 1
      const fpA = fingerprint(a)
      const fpB = fingerprint(b)
      if (fpA < fpB) return -1
      if (fpA > fpB) return 1
      return 0
    })
  }
  return out
}

async function readDestinationContent(repoRoot, fragment) {
  const absPath = join(repoRoot, resolveDestinationPath(fragment))
  try { return await readFile(absPath, 'utf8') }
  catch (error) { if (error.code === 'ENOENT') return null; throw error }
}

async function parentReadmeExistsFor(repoRoot, fragment) {
  const parts = fragment.split('/')
  if (parts.length < 2) return false
  parts.pop()
  const parentReadme = `${parts.join('/')}/README.md`
  try { await readFile(join(repoRoot, resolveDestinationPath(parentReadme)), 'utf8'); return true }
  catch { return false }
}

function dedupeWithinDestination(findings) {
  const seen = new Set()
  const kept = []
  const dropped = []
  for (const f of findings) {
    const fp = fingerprint(f)
    if (seen.has(fp)) { dropped.push(f); continue }
    seen.add(fp)
    kept.push(f)
  }
  return { kept, dropped }
}

function buildMergedContent(existing, fragment, fragmentsToAdd, parentReadmeExists) {
  if (existing === null) {
    const scaffold = renderScaffold({ finding: { ...fragmentsToAdd[0].finding, proposed_destination: fragment }, parentReadmeExists })
    const extra = fragmentsToAdd.slice(1).map((f) => renderSnippetFragment(f.finding)).join('\n')
    return scaffold + (extra ? `\n${extra}` : '')
  }
  let content = existing
  for (const { finding } of fragmentsToAdd) {
    const idx = computeInsertionIndex(content)
    content = insertSectionAtIndex(content, idx, renderSnippetFragment(finding))
  }
  return content
}

export async function planConsolidation({ runDir, repoRoot, runId }) {
  const findings = await readFindings(runDir)
  const grouped = groupAndSort(findings)
  const writes = []
  const promoted = []
  const skipped = []
  let touchedTopicMap = false
  let skillMdContent = null

  for (const [fragment, group] of Object.entries(grouped)) {
    const destinationContent = await readDestinationContent(repoRoot, fragment)
    const parentReadmeExists = await parentReadmeExistsFor(repoRoot, fragment)
    const { kept, dropped } = dedupeWithinDestination(group)
    for (const duplicate of dropped) {
      skipped.push({
        destination: resolveDestinationPath(fragment),
        reason: 'collapsed_duplicate',
        finding_fingerprint: fingerprint(duplicate),
      })
    }
    const promotable = []
    for (const finding of kept) {
      const result = evaluateFinding({ finding, runId, destinationContent })
      if (result.promotable) {
        promotable.push({ finding })
      } else {
        skipped.push({
          destination: resolveDestinationPath(fragment),
          reason: result.reason,
        })
      }
    }
    if (promotable.length === 0) continue

    const action = destinationContent === null ? 'created' : 'updated'
    const merged = buildMergedContent(destinationContent, fragment, promotable, parentReadmeExists)
    writes.push({ path: resolveDestinationPath(fragment), content: merged, action })
    promoted.push({ destination: resolveDestinationPath(fragment), action })

    if (action === 'created' && classifyTopicMapSection(fragment)) {
      if (skillMdContent === null) {
        skillMdContent = await readFile(join(repoRoot, SKILL_MD_PATH), 'utf8')
      }
      skillMdContent = upsertTopicMapEntry(skillMdContent, {
        fragment,
        summary: humanizeBasename(fragment),
      })
      touchedTopicMap = true
    }
  }

  if (touchedTopicMap && skillMdContent !== null) {
    writes.push({ path: SKILL_MD_PATH, content: skillMdContent, action: 'updated' })
    promoted.push({ destination: SKILL_MD_PATH, action: 'updated' })
  }

  return {
    writes,
    deletions: [],
    consolidationReport: {
      conflict_type: 'none',
      promoted,
      skipped,
      blocked_files: [],
    },
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run lib/strategy-test/tests/consolidator.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/strategy-test/consolidator.mjs lib/strategy-test/tests/consolidator.test.mjs
git commit -m "feat(strategy-test): add consolidator plan generator (happy path)"
```

---

### Task 15: Extend consolidator with Topic Growth and `Related:` link updates

**Files:**
- Modify: `lib/strategy-test/consolidator.mjs`
- Modify: `lib/strategy-test/tests/consolidator.test.mjs`

Add two behaviors on top of the Task 14 happy path:

1. **Topic Growth** — after building merged content, call `shouldPromoteToFolder({ mergedContent })` from `topicGrowth.mjs`. If `true`:
   - Derive the plan with `planTopicGrowth({ fragment })`.
   - Replace the write: use `plan.newReadmeFragment` as the path, resolved via `resolveDestinationPath`.
   - Add the source fragment (resolved) to `deletions`.
   - Mark the `promoted` entry `action: 'folder_promoted'` and key to the **original** source fragment destination (for tracking in `finalize_checkpoint.already_promoted`). Per spec §`consolidator.mjs` “Counting rule for `folder_promoted`”, this is one entry regardless of the number of filesystem writes.
   - Update the `SKILL.md` topic map via `updateTopicMapPathForGrowth` to rewrite the old path token to the new folder path (ending with `/`).

2. **`Related:` link management**:
   - When a new topic file is created and its parent has a `README.md`, initialize the new file's `Related:` to include `./README.md` (already done by the scaffold). Additionally, update the parent README's `Related:` to include the new child path (`./<child-basename>`). Use `updateRelatedInContent` from `relatedLinks.mjs`.
   - Add the parent README to `writes` with `action: 'updated'` (this path also shows up in `promoted`).

3. **Skipped records for folder_promoted**: the original source fragment's skipped candidates (other findings targeting the same fragment that were rejected) continue to carry the pre-growth destination path. Do not rewrite those reason paths.

- [ ] **Step 1: Write failing tests**

Add to `lib/strategy-test/tests/consolidator.test.mjs`:

```javascript
import { shouldPromoteToFolder } from '../topicGrowth.mjs'

describe('planConsolidation — Topic Growth', () => {
  let runDir, repoRoot
  beforeEach(async () => {
    runDir = await mkdtemp(join(tmpdir(), 'st-cons-grow-'))
    repoRoot = await mkdtemp(join(tmpdir(), 'st-cons-repo-grow-'))
    await mkdir(join(repoRoot, 'skills/strategy-test/domain-skills/bi-web'), { recursive: true })
    await writeFile(join(repoRoot, 'skills/strategy-test/SKILL.md'),
      `# strategy-test\n\n## Topic map\n\n### By workflow\n\n### By surface\n\n### By UI mechanic\n\n- \`domain-skills/bi-web/prompt-editor.md\` — prompt editor\n\n### Benchmarks\n`, 'utf8')
    // Seed existing topic close to threshold — 195 lines
    const seeded = `Purpose: notes\nRelated:\n\n${'filler\n'.repeat(195)}`
    await writeFile(join(repoRoot, 'skills/strategy-test/domain-skills/bi-web/prompt-editor.md'), seeded, 'utf8')
  })
  afterEach(async () => {
    await rm(runDir, { recursive: true, force: true })
    await rm(repoRoot, { recursive: true, force: true })
  })

  it('emits folder_promoted when merged content >= 200 lines', async () => {
    const finding = goodFinding({
      finding: 'new durable finding added to grow the file',
      snippet: 'some snippet',
    })
    await writeFile(join(runDir, 'findings.jsonl'), `${JSON.stringify(finding)}\n`, 'utf8')
    const plan = await planConsolidation({ runDir, repoRoot, runId: 'r' })
    const promoted = plan.consolidationReport.promoted
    expect(promoted).toEqual(expect.arrayContaining([
      expect.objectContaining({
        destination: 'skills/strategy-test/domain-skills/bi-web/prompt-editor.md',
        action: 'folder_promoted',
      }),
    ]))
    const paths = plan.writes.map((w) => w.path)
    expect(paths).toContain('skills/strategy-test/domain-skills/bi-web/prompt-editor/README.md')
    expect(plan.deletions).toContain('skills/strategy-test/domain-skills/bi-web/prompt-editor.md')
    const skillWrite = plan.writes.find((w) => w.path.endsWith('SKILL.md'))
    expect(skillWrite.content).toContain('`domain-skills/bi-web/prompt-editor/`')
  })
})

describe('planConsolidation — Related: link updates', () => {
  let runDir, repoRoot
  beforeEach(async () => {
    runDir = await mkdtemp(join(tmpdir(), 'st-cons-rel-'))
    repoRoot = await mkdtemp(join(tmpdir(), 'st-cons-repo-rel-'))
    await mkdir(join(repoRoot, 'skills/strategy-test/domain-skills/bi-web'), { recursive: true })
    await writeFile(join(repoRoot, 'skills/strategy-test/SKILL.md'),
      `# strategy-test\n\n## Topic map\n\n### By workflow\n\n### By surface\n\n### By UI mechanic\n\n### Benchmarks\n`, 'utf8')
    await writeFile(join(repoRoot, 'skills/strategy-test/domain-skills/bi-web/README.md'),
      'Purpose: BI Web\nRelated:\n\nExisting content.\n', 'utf8')
  })
  afterEach(async () => {
    await rm(runDir, { recursive: true, force: true })
    await rm(repoRoot, { recursive: true, force: true })
  })

  it('updates parent README Related: line and emits it as an updated write', async () => {
    const finding = goodFinding()
    await writeFile(join(runDir, 'findings.jsonl'), `${JSON.stringify(finding)}\n`, 'utf8')
    const plan = await planConsolidation({ runDir, repoRoot, runId: 'r' })
    const parentWrite = plan.writes.find((w) => w.path.endsWith('domain-skills/bi-web/README.md'))
    expect(parentWrite).toBeDefined()
    expect(parentWrite.content).toContain('Related: ./prompt-editor.md')
  })
})
```

- [ ] **Step 2: Run new tests to verify they fail**

Run: `npx vitest run lib/strategy-test/tests/consolidator.test.mjs`
Expected: FAIL on growth/related blocks.

- [ ] **Step 3: Extend the implementation**

Edit `lib/strategy-test/consolidator.mjs`. Add imports:

```javascript
import { shouldPromoteToFolder, planTopicGrowth } from './topicGrowth.mjs'
import { updateTopicMapPathForGrowth } from './topicMap.mjs'
import { updateRelatedInContent } from './relatedLinks.mjs'
```

Modify the per-destination loop to handle Topic Growth and parent README updates. Replace the block after `const merged = buildMergedContent(...)` through the `touchedTopicMap` section with this:

```javascript
let growthApplied = false
let finalFragment = fragment
let finalPath = resolveDestinationPath(fragment)
let finalContent = merged

if (destinationContent !== null && shouldPromoteToFolder({ mergedContent: merged })) {
  const growthPlan = planTopicGrowth({ fragment })
  finalFragment = growthPlan.newReadmeFragment
  finalPath = resolveDestinationPath(growthPlan.newReadmeFragment)
  finalContent = merged
  deletionsOut.push(resolveDestinationPath(fragment))
  growthApplied = true
  if (skillMdContent === null) {
    skillMdContent = await readFile(join(repoRoot, SKILL_MD_PATH), 'utf8')
  }
  skillMdContent = updateTopicMapPathForGrowth(skillMdContent, {
    oldFragment: fragment,
    newFragment: growthPlan.newFolderFragment,
  })
  touchedTopicMap = true
}

writes.push({ path: finalPath, content: finalContent, action: growthApplied ? 'folder_promoted' : action })
promoted.push({
  destination: growthApplied ? resolveDestinationPath(fragment) : finalPath,
  action: growthApplied ? 'folder_promoted' : action,
})

if (action === 'created' && !growthApplied && parentReadmeExists) {
  const parentFragment = `${fragment.split('/').slice(0, -1).join('/')}/README.md`
  const parentPath = resolveDestinationPath(parentFragment)
  const parentAbs = join(repoRoot, parentPath)
  const parentContent = await readFile(parentAbs, 'utf8')
  const childToken = `./${fragment.split('/').pop()}`
  const updatedParent = updateRelatedInContent(parentContent, [childToken])
  if (updatedParent !== parentContent) {
    writes.push({ path: parentPath, content: updatedParent, action: 'updated' })
    promoted.push({ destination: parentPath, action: 'updated' })
  }
}

if (action === 'created' && !growthApplied && classifyTopicMapSection(fragment)) {
  if (skillMdContent === null) {
    skillMdContent = await readFile(join(repoRoot, SKILL_MD_PATH), 'utf8')
  }
  skillMdContent = upsertTopicMapEntry(skillMdContent, {
    fragment,
    summary: humanizeBasename(fragment),
  })
  touchedTopicMap = true
}
```

Also declare `const deletionsOut = []` at the top of `planConsolidation` and return `deletions: deletionsOut` at the bottom. Retain the existing final `skillMdContent` write-out logic.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run lib/strategy-test/tests/consolidator.test.mjs`
Expected: PASS (including earlier happy-path tests).

- [ ] **Step 5: Commit**

```bash
git add lib/strategy-test/consolidator.mjs lib/strategy-test/tests/consolidator.test.mjs
git commit -m "feat(strategy-test): consolidator emits Topic Growth and Related: updates"
```

---

### Task 16: `sessionRunner.mjs` — `beginRun()`

**Files:**
- Create: `lib/strategy-test/sessionRunner.mjs`
- Test: `lib/strategy-test/tests/sessionRunner.test.mjs`

First pass at the runner. Just `beginRun()` for now — `captureFinding`, `recordUsage`, `runChildTask`, `finalizeRun` follow in subsequent tasks. This keeps each task below 200 test-file lines.

Spec §Default run lifecycle → 1. Begin.

Exports:

- `beginRun({ runId, runsRoot, repoRoot, now })` — see full contract below.
- `exitCodeFor(errorCode)` — map from spec-defined error codes to exit codes (see plan header “Error code → exit code map”). Used by the CLI.

Behavior:

1. Validate `runId` via `runnerPaths.validateRunId`. Throws `{ code: 'INVALID_RUN_ID' }`.
2. Resolve `runDir = resolveRunDir({ runId, runsRoot })`.
3. Check `skills/strategy-test/drafts/inbox.md` relative to `repoRoot`. If file exists and contains at least one non-whitespace line, throw `{ code: 'LEFTOVER_INBOX' }` — do **not** create the run dir.
4. If the resolved `runDir` exists and is not empty, throw `{ code: 'RUN_DIR_EXISTS' }`.
5. Create `runDir` (`mkdir -p`).
6. Seed `run_state.json` via `seedRunState(runDir, { runId })`.
7. Seed `run_usage.json` via `seedRunUsageFile(runDir)`.
8. Initialize cost tracker: call the equivalent of `strategy-test-cost init` on the run dir. Use the direct library function `runStrategyTestCostCli(['init', runDir], { stdout: { write() {} }, stderr: { write() {} } })`.
9. Start the canonical `strategy-test session` stage: call `runStrategyTestCostCli(['start', runDir, 'strategy-test session'], ...)` with an injected `now`.
10. Write `usage_instruction.txt` containing `USAGE_INSTRUCTION`.
11. Return `{ runId, runDir, usageInstruction: USAGE_INSTRUCTION, usageInstructionPath: join(runDir, 'usage_instruction.txt'), usageRequested: true }`.

If step 5 or later fails after `runDir` was created, **delete** the partial run dir (`rm -rf`) before rethrowing. If cleanup deletion itself fails, attach `cleanup_failed: true` to the error and rethrow the original.

- [ ] **Step 1: Write failing tests**

```javascript
// lib/strategy-test/tests/sessionRunner.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtemp, rm, writeFile, readFile, mkdir, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beginRun, exitCodeFor } from '../sessionRunner.mjs'

describe('beginRun', () => {
  let repoRoot, runsRoot
  beforeEach(async () => {
    repoRoot = await mkdtemp(join(tmpdir(), 'st-repo-'))
    runsRoot = await mkdtemp(join(tmpdir(), 'st-runs-'))
    await mkdir(join(repoRoot, 'skills/strategy-test/drafts'), { recursive: true })
  })
  afterEach(async () => {
    await rm(repoRoot, { recursive: true, force: true })
    await rm(runsRoot, { recursive: true, force: true })
  })

  it('creates the run dir, seeds state, seeds usage, and writes usage_instruction', async () => {
    const result = await beginRun({
      runId: 'abc-run',
      runsRoot, repoRoot,
      now: () => '2026-04-23T10:00:00Z',
    })
    expect(result.runId).toBe('abc-run')
    expect(result.runDir).toBe(join(runsRoot, 'abc-run'))
    expect(result.usageInstruction).toContain('<usage>')

    const state = JSON.parse(await readFile(join(result.runDir, 'run_state.json'), 'utf8'))
    expect(state.status).toBe('active')
    expect(state.run_id).toBe('abc-run')

    const usage = JSON.parse(await readFile(join(result.runDir, 'run_usage.json'), 'utf8'))
    expect(usage.requested).toBe(true)

    const events = await readFile(join(result.runDir, 'cost_events.jsonl'), 'utf8')
    expect(events).toContain('"stage":"strategy-test session"')

    const instruction = await readFile(join(result.runDir, 'usage_instruction.txt'), 'utf8')
    expect(instruction).toBe(result.usageInstruction)
  })

  it('blocks when drafts/inbox.md has non-whitespace content', async () => {
    await writeFile(join(repoRoot, 'skills/strategy-test/drafts/inbox.md'), '- something\n', 'utf8')
    await expect(beginRun({ runId: 'x', runsRoot, repoRoot }))
      .rejects.toMatchObject({ code: 'LEFTOVER_INBOX' })
    // Run dir should not have been created
    await expect(stat(join(runsRoot, 'x'))).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('accepts empty inbox.md', async () => {
    await writeFile(join(repoRoot, 'skills/strategy-test/drafts/inbox.md'), '   \n', 'utf8')
    const result = await beginRun({ runId: 'x', runsRoot, repoRoot })
    expect(result.runDir).toBe(join(runsRoot, 'x'))
  })

  it('rejects RUN_DIR_EXISTS when target dir is non-empty', async () => {
    const runDir = join(runsRoot, 'x')
    await mkdir(runDir, { recursive: true })
    await writeFile(join(runDir, 'leftover.txt'), 'stuff', 'utf8')
    await expect(beginRun({ runId: 'x', runsRoot, repoRoot }))
      .rejects.toMatchObject({ code: 'RUN_DIR_EXISTS' })
  })

  it('rejects INVALID_RUN_ID before touching disk', async () => {
    await expect(beginRun({ runId: '', runsRoot, repoRoot }))
      .rejects.toMatchObject({ code: 'INVALID_RUN_ID' })
  })
})

describe('exitCodeFor', () => {
  it.each([
    [undefined, 0],
    ['INVALID_RUN_ID', 1],
    ['RUN_DIR_EXISTS', 2],
    ['LEFTOVER_INBOX', 2],
    ['RUN_NOT_ACTIVE', 2],
    ['RUN_STATE_CORRUPT', 3],
    ['FINALIZE_INCOMPLETE', 3],
    ['DOC_CONFLICT', 2],
  ])('maps %s -> %s', (code, expected) => {
    expect(exitCodeFor(code)).toBe(expected)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run lib/strategy-test/tests/sessionRunner.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Implement `beginRun` and `exitCodeFor`**

```javascript
// lib/strategy-test/sessionRunner.mjs
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { validateRunId, resolveRunDir } from './runnerPaths.mjs'
import { seedRunState } from './runStateStore.mjs'
import { seedRunUsageFile, USAGE_INSTRUCTION } from './usageCapture.mjs'
import { runStrategyTestCostCli, writeTextAtomic } from './costRecordingCli.mjs'

const SILENT = { write() {} }
const STAGE_SESSION = 'strategy-test session'
const INBOX_PATH_REL = 'skills/strategy-test/drafts/inbox.md'
const USAGE_INSTRUCTION_FILE = 'usage_instruction.txt'

const EXIT_FOR_CODE = {
  INVALID_RUN_ID: 1,
  INPUT_FILE_UNREADABLE: 1,
  MALFORMED_JSON: 1,
  MISSING_REQUIRED_FIELD: 1,
  INVALID_DESTINATION: 1,
  MISSING_USAGE_KEY: 1,
  INVALID_USAGE_KEY: 1,
  RUN_DIR_EXISTS: 2,
  LEFTOVER_INBOX: 2,
  RUN_NOT_ACTIVE: 2,
  RUN_ALREADY_FINALIZED: 2,
  RUN_FINALIZE_FAILED: 2,
  DOC_CONFLICT: 2,
  TOPIC_GROWTH_CONFLICT: 2,
  RUN_STATE_CORRUPT: 3,
  FINALIZE_INCOMPLETE: 3,
}

export function exitCodeFor(code) {
  if (!code) return 0
  return EXIT_FOR_CODE[code] ?? 1
}

function runnerError(code, message, extra = {}) {
  const err = new Error(message)
  err.code = code
  Object.assign(err, extra)
  return err
}

async function dirIsNonEmpty(path) {
  try {
    const info = await stat(path)
    if (!info.isDirectory()) return true
    const { readdir } = await import('node:fs/promises')
    const entries = await readdir(path)
    return entries.length > 0
  } catch (error) {
    if (error.code === 'ENOENT') return false
    throw error
  }
}

async function inboxHasContent(repoRoot) {
  try {
    const raw = await readFile(join(repoRoot, INBOX_PATH_REL), 'utf8')
    return raw.trim().length > 0
  } catch (error) {
    if (error.code === 'ENOENT') return false
    throw error
  }
}

export async function beginRun({ runId, runsRoot, repoRoot, now = () => new Date().toISOString() }) {
  const validId = validateRunId(runId)
  if (await inboxHasContent(repoRoot)) {
    throw runnerError('LEFTOVER_INBOX', `${INBOX_PATH_REL} is not empty`)
  }
  const runDir = resolveRunDir({ runId: validId, runsRoot })
  if (await dirIsNonEmpty(runDir)) {
    throw runnerError('RUN_DIR_EXISTS', `${runDir} already exists and is not empty`)
  }

  let createdRunDir = false
  try {
    await mkdir(runDir, { recursive: true })
    createdRunDir = true
    await seedRunState(runDir, { runId: validId })
    await seedRunUsageFile(runDir)
    await runStrategyTestCostCli(['init', runDir], { stdout: SILENT, stderr: SILENT })
    await runStrategyTestCostCli(['start', runDir, STAGE_SESSION], { stdout: SILENT, stderr: SILENT, now })
    await writeTextAtomic(join(runDir, USAGE_INSTRUCTION_FILE), USAGE_INSTRUCTION)
    return {
      runId: validId,
      runDir,
      usageInstruction: USAGE_INSTRUCTION,
      usageInstructionPath: join(runDir, USAGE_INSTRUCTION_FILE),
      usageRequested: true,
    }
  } catch (error) {
    if (createdRunDir) {
      try { await rm(runDir, { recursive: true, force: true }) }
      catch { error.cleanup_failed = true }
    }
    throw error
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run lib/strategy-test/tests/sessionRunner.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/strategy-test/sessionRunner.mjs lib/strategy-test/tests/sessionRunner.test.mjs
git commit -m "feat(strategy-test): add sessionRunner.beginRun lifecycle entry"
```

---

### Task 17: `sessionRunner.captureFinding()`

**Files:**
- Modify: `lib/strategy-test/sessionRunner.mjs`
- Modify: `lib/strategy-test/tests/sessionRunner.test.mjs`

Spec §`bin/strategy-test-run` → `capture-finding` validation order and error codes.

Contract:

```javascript
await captureFinding({ runDir, payload, now })
```

1. Resolve `runDir`. If it does not exist → throw `RUN_NOT_ACTIVE`.
2. Read run state. `RUN_NOT_ACTIVE` if missing, `RUN_STATE_CORRUPT` if parse fails.
3. If status is `finalized` or `finalized_with_conflicts` → `RUN_ALREADY_FINALIZED`.
4. If status is `finalize_failed` → `RUN_FINALIZE_FAILED`.
5. Validate `payload` via `validateFindingPayload`. Rethrows `MISSING_REQUIRED_FIELD` / `INVALID_DESTINATION` unchanged.
6. Append the trimmed finding as one JSON line to `findings.jsonl`. Also add `recorded_at: now()` property.
7. Return `{ ok: true, stored: true, stored_in: join(runDir, 'findings.jsonl') }`.

Note: validation order here **does not** include `INPUT_FILE_UNREADABLE` / `MALFORMED_JSON` — those are CLI-level concerns that translate to the library’s payload being invalid before this function is called. The library-level function accepts an already-parsed object.

- [ ] **Step 1: Write failing tests**

Append to `lib/strategy-test/tests/sessionRunner.test.mjs`:

```javascript
import { captureFinding } from '../sessionRunner.mjs'

describe('captureFinding', () => {
  let repoRoot, runsRoot, runDir
  const validPayload = () => ({
    captured_at: '2026-04-23T10:42:00Z',
    type: 'workflow',
    surface: 'bi-web',
    proposed_destination: 'domain-skills/bi-web/prompt-editor.md',
    evidence: 'run',
    finding: 'Qualification tab uses Allow element import',
    snippet: 'click(x,y)',
    why: 'label differs',
  })

  beforeEach(async () => {
    repoRoot = await mkdtemp(join(tmpdir(), 'st-repo-cf-'))
    runsRoot = await mkdtemp(join(tmpdir(), 'st-runs-cf-'))
    await mkdir(join(repoRoot, 'skills/strategy-test/drafts'), { recursive: true })
    const { runDir: dir } = await beginRun({ runId: 'cf', runsRoot, repoRoot })
    runDir = dir
  })
  afterEach(async () => {
    await rm(repoRoot, { recursive: true, force: true })
    await rm(runsRoot, { recursive: true, force: true })
  })

  it('appends the finding as JSONL', async () => {
    const result = await captureFinding({ runDir, payload: validPayload(), now: () => 't' })
    expect(result.ok).toBe(true)
    const raw = await readFile(join(runDir, 'findings.jsonl'), 'utf8')
    const line = JSON.parse(raw.trim())
    expect(line.finding).toBe('Qualification tab uses Allow element import')
    expect(line.recorded_at).toBe('t')
  })

  it('returns MISSING_REQUIRED_FIELD with field when missing', async () => {
    const payload = validPayload()
    delete payload.snippet
    await expect(captureFinding({ runDir, payload }))
      .rejects.toMatchObject({ code: 'MISSING_REQUIRED_FIELD', field: 'snippet' })
  })

  it('returns INVALID_DESTINATION on bad path', async () => {
    const payload = { ...validPayload(), proposed_destination: '/abs/path.md' }
    await expect(captureFinding({ runDir, payload }))
      .rejects.toMatchObject({ code: 'INVALID_DESTINATION' })
  })

  it('returns RUN_NOT_ACTIVE when run dir does not exist', async () => {
    await expect(captureFinding({ runDir: join(runsRoot, 'missing'), payload: validPayload() }))
      .rejects.toMatchObject({ code: 'RUN_NOT_ACTIVE' })
  })

  it('returns RUN_ALREADY_FINALIZED when state is finalized', async () => {
    const statePath = join(runDir, 'run_state.json')
    const state = JSON.parse(await readFile(statePath, 'utf8'))
    state.status = 'finalized'
    await writeFile(statePath, JSON.stringify(state), 'utf8')
    await expect(captureFinding({ runDir, payload: validPayload() }))
      .rejects.toMatchObject({ code: 'RUN_ALREADY_FINALIZED' })
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run lib/strategy-test/tests/sessionRunner.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Implement `captureFinding`**

Add to `lib/strategy-test/sessionRunner.mjs`:

```javascript
import { appendFile } from 'node:fs/promises'
import { readRunState, STATUSES } from './runStateStore.mjs'
import { validateFindingPayload } from './findingSchema.mjs'

const FINDINGS_FILE = 'findings.jsonl'

async function requireActiveState(runDir, { allowFinalizeFailed = false } = {}) {
  const info = await readRunState(runDir)
  if (!info.ok) throw runnerError(info.code, info.code)
  const status = info.state.status
  if (status === STATUSES.FINALIZED || status === STATUSES.FINALIZED_WITH_CONFLICTS) {
    throw runnerError('RUN_ALREADY_FINALIZED', `run is ${status}`)
  }
  if (status === STATUSES.FINALIZE_FAILED && !allowFinalizeFailed) {
    throw runnerError('RUN_FINALIZE_FAILED', 'run is finalize_failed')
  }
  return info.state
}

export async function captureFinding({ runDir, payload, now = () => new Date().toISOString() }) {
  await requireActiveState(runDir)
  const validated = validateFindingPayload(payload)
  const record = { ...validated, recorded_at: now() }
  await appendFile(join(runDir, FINDINGS_FILE), `${JSON.stringify(record)}\n`, 'utf8')
  return { ok: true, stored: true, stored_in: join(runDir, FINDINGS_FILE) }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run lib/strategy-test/tests/sessionRunner.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/strategy-test/sessionRunner.mjs lib/strategy-test/tests/sessionRunner.test.mjs
git commit -m "feat(strategy-test): add sessionRunner.captureFinding with state gating"
```

---

### Task 18: `sessionRunner.recordUsage()` and `runChildTask()`

**Files:**
- Modify: `lib/strategy-test/sessionRunner.mjs`
- Modify: `lib/strategy-test/tests/sessionRunner.test.mjs`

Spec §`bin/strategy-test-run` → `record-usage` + §`lib/strategy-test/sessionRunner.mjs` → `runChildTask`.

Exports added:

- `validateUsageKey(key)` — same rules as `validateRunId` (trim, non-empty, ≤ 120 chars, no control chars). Throws `{ code: 'INVALID_USAGE_KEY', field: 'usage_key' }`.
- `recordUsage({ runDir, usageKey, rawText, now })`:
  1. `validateUsageKey(usageKey)` — throws with the above.
  2. `requireActiveState(runDir)` — throws `RUN_NOT_ACTIVE` / `RUN_STATE_CORRUPT` / `RUN_ALREADY_FINALIZED` / `RUN_FINALIZE_FAILED`.
  3. Call `recordUsageAttempt({ runDir, usageKey, rawText, now })` from `usageCapture.mjs`.
  4. Return its result payload.
- `runChildTask({ prompt, usageKey, invoke, runDir, now })`:
  1. Append `USAGE_INSTRUCTION` to `prompt` (separated by `\n\n`).
  2. Call `invoke(augmentedPrompt)`; on resolve, pass the raw output to `recordUsage`.
  3. On resolve, return `{ output, usage_key, captured, parse_status? }`.
  4. On rejection (Error or string), extract per spec “Rejection extraction rule” (Error → `error.message`, string → pass through). Attempt `recordUsage` with that text; suppress secondary failures; rethrow the original rejection.

- [ ] **Step 1: Write failing tests**

Append to `lib/strategy-test/tests/sessionRunner.test.mjs`:

```javascript
import { recordUsage, runChildTask } from '../sessionRunner.mjs'

describe('recordUsage', () => {
  let runDir, repoRoot, runsRoot
  beforeEach(async () => {
    repoRoot = await mkdtemp(join(tmpdir(), 'st-repo-ru-'))
    runsRoot = await mkdtemp(join(tmpdir(), 'st-runs-ru-'))
    await mkdir(join(repoRoot, 'skills/strategy-test/drafts'), { recursive: true })
    const r = await beginRun({ runId: 'ru', runsRoot, repoRoot })
    runDir = r.runDir
  })
  afterEach(async () => {
    await rm(repoRoot, { recursive: true, force: true })
    await rm(runsRoot, { recursive: true, force: true })
  })

  it('captures a valid usage block and updates run_usage.json', async () => {
    const result = await recordUsage({
      runDir,
      usageKey: 'main',
      rawText: '<usage>\ntotal_tokens: 42\ntool_uses: 1\nduration_ms: 100\n</usage>',
      now: () => 't',
    })
    expect(result.captured).toBe(true)
    expect(result.source).toBe('usage_block')
    const canon = JSON.parse(await readFile(join(runDir, 'run_usage.json'), 'utf8'))
    expect(canon.totals.total_tokens).toBe(42)
  })

  it('returns missing when no usage block present', async () => {
    const result = await recordUsage({ runDir, usageKey: 'main', rawText: 'no block' })
    expect(result.captured).toBe(false)
    expect(result.parse_status).toBe('missing')
  })

  it('rejects INVALID_USAGE_KEY for empty key', async () => {
    await expect(recordUsage({ runDir, usageKey: '', rawText: 'x' }))
      .rejects.toMatchObject({ code: 'INVALID_USAGE_KEY', field: 'usage_key' })
  })

  it('rejects RUN_NOT_ACTIVE when run dir is missing', async () => {
    await expect(recordUsage({ runDir: join(runsRoot, 'missing'), usageKey: 'main', rawText: 'x' }))
      .rejects.toMatchObject({ code: 'RUN_NOT_ACTIVE' })
  })
})

describe('runChildTask', () => {
  let runDir, repoRoot, runsRoot
  beforeEach(async () => {
    repoRoot = await mkdtemp(join(tmpdir(), 'st-repo-rc-'))
    runsRoot = await mkdtemp(join(tmpdir(), 'st-runs-rc-'))
    await mkdir(join(repoRoot, 'skills/strategy-test/drafts'), { recursive: true })
    const r = await beginRun({ runId: 'rc', runsRoot, repoRoot })
    runDir = r.runDir
  })
  afterEach(async () => {
    await rm(repoRoot, { recursive: true, force: true })
    await rm(runsRoot, { recursive: true, force: true })
  })

  it('augments prompt and records valid usage', async () => {
    let seenPrompt
    const out = await runChildTask({
      runDir,
      prompt: 'Do the thing.',
      usageKey: 'child-1',
      invoke: async (prompt) => {
        seenPrompt = prompt
        return 'Result.\n<usage>\ntotal_tokens: 10\ntool_uses: 0\nduration_ms: 0\n</usage>'
      },
    })
    expect(seenPrompt).toContain('Do the thing.')
    expect(seenPrompt).toContain('<usage>')
    expect(out.captured).toBe(true)
  })

  it('passes through raw output even when no usage captured', async () => {
    const out = await runChildTask({
      runDir, prompt: 'x', usageKey: 'c2', invoke: async () => 'hi',
    })
    expect(out.output).toBe('hi')
    expect(out.captured).toBe(false)
    expect(out.parse_status).toBe('missing')
  })

  it('rethrows invoke errors after attempting recordUsage against the message', async () => {
    const err = new Error('boom\n<usage>\ntotal_tokens: 5\ntool_uses: 0\nduration_ms: 0\n</usage>')
    await expect(runChildTask({
      runDir, prompt: 'x', usageKey: 'c3', invoke: async () => { throw err },
    })).rejects.toBe(err)
    const canon = JSON.parse(await readFile(join(runDir, 'run_usage.json'), 'utf8'))
    expect(canon.totals.total_tokens).toBe(5)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run lib/strategy-test/tests/sessionRunner.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Implement the functions**

Add to `lib/strategy-test/sessionRunner.mjs`:

```javascript
import { recordUsageAttempt, USAGE_INSTRUCTION as _USAGE_INSTRUCTION } from './usageCapture.mjs'

const USAGE_KEY_MAX = 120

export function validateUsageKey(key) {
  if (typeof key !== 'string' || !key.trim()) {
    const err = new Error('usage_key is required')
    err.code = 'MISSING_USAGE_KEY'
    err.field = 'usage_key'
    throw err
  }
  const trimmed = key.trim()
  if (trimmed.length > USAGE_KEY_MAX || /[\x00-\x1F\x7F]/.test(trimmed)) {
    const err = new Error('invalid usage_key')
    err.code = 'INVALID_USAGE_KEY'
    err.field = 'usage_key'
    throw err
  }
  return trimmed
}

export async function recordUsage({ runDir, usageKey, rawText, now = () => new Date().toISOString() }) {
  if (usageKey === undefined || usageKey === null || usageKey === '') {
    const err = new Error('usage_key is required')
    err.code = 'INVALID_USAGE_KEY'
    err.field = 'usage_key'
    throw err
  }
  const validKey = validateUsageKey(usageKey)
  await requireActiveState(runDir)
  return recordUsageAttempt({ runDir, usageKey: validKey, rawText, now })
}

function extractRejectionText(reason) {
  if (typeof reason === 'string') return reason
  if (reason instanceof Error) return reason.message ?? ''
  return null
}

export async function runChildTask({ runDir, prompt, usageKey, invoke, now = () => new Date().toISOString() }) {
  const augmented = `${prompt}\n\n${USAGE_INSTRUCTION}`
  try {
    const output = await invoke(augmented)
    const result = await recordUsage({ runDir, usageKey, rawText: output, now })
    return {
      output,
      usage_key: usageKey,
      captured: result.captured,
      ...(result.captured ? {} : { parse_status: result.parse_status }),
    }
  } catch (error) {
    const text = extractRejectionText(error)
    if (text !== null) {
      try { await recordUsage({ runDir, usageKey, rawText: text, now }) }
      catch { /* suppress secondary failure */ }
    }
    throw error
  }
}
```

Note: the earlier `USAGE_INSTRUCTION` imported is re-exported from `usageCapture.mjs`; use that same identifier. Remove the `_USAGE_INSTRUCTION` alias if unused.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run lib/strategy-test/tests/sessionRunner.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/strategy-test/sessionRunner.mjs lib/strategy-test/tests/sessionRunner.test.mjs
git commit -m "feat(strategy-test): add sessionRunner.recordUsage and runChildTask"
```

---

### Task 19: `sessionRunner.finalizeRun()` — happy path

**Files:**
- Modify: `lib/strategy-test/sessionRunner.mjs`
- Modify: `lib/strategy-test/tests/sessionRunner.test.mjs`

Spec §Default run lifecycle → 3. Finalize.

This task covers the **no-conflict, no-retry** path. Conflict detection lands in Task 20; retry idempotency in Task 21.

Contract:

```javascript
await finalizeRun({ runDir, repoRoot, now })
```

Steps on the happy path (clean worktree, first attempt):

1. `requireActiveState(runDir, { allowFinalizeFailed: true })` — returns the state. If status is already `finalized` / `finalized_with_conflicts` → throws `RUN_ALREADY_FINALIZED`.
2. End the `strategy-test session` stage: `runStrategyTestCostCli(['end', runDir, 'strategy-test session'], ...)`. Thanks to Task 7's idempotency, a second end is a no-op.
3. If `finalize_checkpoint.preexisting_modified_files` is `null`, capture it now: run `preexistingModifiedFiles({ cwd: repoRoot })`. Persist via `writeRunState` before any doc writes.
4. Append `'strategy-test session'` to `closed_stages`; persist.
5. Start `consolidate findings` stage.
6. Call `planConsolidation({ runDir, repoRoot, runId })`.
7. If `finalize_checkpoint.prewrite_doc_file_hashes` and `planned_doc_file_hashes` are empty, compute them from `plan.writes` + `plan.deletions`:
   - For every path in `plan.writes`, `prewrite_doc_file_hashes[path] = hashFile(join(repoRoot, path))` (may be `null` when file doesn't exist yet).
   - For every path in `plan.writes`, `planned_doc_file_hashes[path] = hashFile-equivalent-of-the-content-string`.
   - Persist.
8. Apply `plan.writes` in order. For each:
   - Ensure parent directory exists (`mkdir -p`).
   - Atomic write via `writeTextAtomic`.
   - `stageFile({ cwd: repoRoot, path })`.
   - Update `finalize_checkpoint.applied_doc_files`, `staged_doc_files`, and `already_promoted` (append one entry from the plan's `promoted` list whose destination matches). Persist atomically after each write+stage.
9. Apply `plan.deletions` (delete file from disk, `stageDeletion`). Append to `staged_doc_files`. Persist.
10. Write `consolidation_report.json` via `writeJsonAtomic`.
11. End `consolidate findings`. Persist `closed_stages`.
12. Start `aggregate cost report`.
13. Run `runStrategyTestCostCli(['aggregate', runDir, '--run-usage', join(runDir, 'run_usage.json')], ...)` to emit `cost_report.{json,md}`.
14. End `aggregate cost report`. Persist `closed_stages`.
15. Write `run_state.json` with `status: 'finalized'`.
16. Return:

```javascript
{
  ok: true,
  runId, runDir,
  cost_report_json: join(runDir, 'cost_report.json'),
  cost_report_md:   join(runDir, 'cost_report.md'),
  promoted_findings: plan.consolidationReport.promoted.length,
  staged_files: finalize_checkpoint.staged_doc_files,
}
```

Utility helpers to add:

- `hashString(text)` — SHA-256 of a string (used for `planned_doc_file_hashes`). Implement alongside `hashFile` usage; may also live in `runStateStore.mjs` as a new export (prefer there).

Move `hashString` into `runStateStore.mjs` and re-export it. Tests for `hashString` should match `hashFile` for identical content.

- [ ] **Step 1: Add `hashString` to `runStateStore.mjs`**

Edit `lib/strategy-test/runStateStore.mjs`:

```javascript
export function hashString(text) {
  return createHash('sha256').update(Buffer.from(text, 'utf8')).digest('hex')
}
```

Add a test in `lib/strategy-test/tests/runStateStore.test.mjs`:

```javascript
import { hashString } from '../runStateStore.mjs'
it('hashString matches hashFile for the same content', async () => {
  const path = join(runDir, 'x.md')
  await writeFile(path, 'hello', 'utf8')
  expect(hashString('hello')).toBe(await hashFile(path))
})
```

Run and commit:

```bash
npx vitest run lib/strategy-test/tests/runStateStore.test.mjs
git add lib/strategy-test/runStateStore.mjs lib/strategy-test/tests/runStateStore.test.mjs
git commit -m "feat(strategy-test): add hashString to runStateStore"
```

- [ ] **Step 2: Write failing finalize-happy-path tests**

Append to `lib/strategy-test/tests/sessionRunner.test.mjs`:

```javascript
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { finalizeRun } from '../sessionRunner.mjs'

const execFileP = promisify(execFile)

async function initRepoFixture(repoRoot) {
  await execFileP('git', ['init', '-q'], { cwd: repoRoot })
  await execFileP('git', ['config', 'user.email', 'test@example.com'], { cwd: repoRoot })
  await execFileP('git', ['config', 'user.name', 'Test'], { cwd: repoRoot })
  await execFileP('git', ['config', 'commit.gpgsign', 'false'], { cwd: repoRoot })
  await mkdir(join(repoRoot, 'skills/strategy-test/drafts'), { recursive: true })
  await mkdir(join(repoRoot, 'skills/strategy-test/domain-skills/bi-web'), { recursive: true })
  await writeFile(join(repoRoot, 'skills/strategy-test/SKILL.md'),
    `# strategy-test\n\n## Topic map\n\n### By workflow\n\n### By surface\n\n- \`domain-skills/bi-web/README.md\` — BI Web\n\n### By UI mechanic\n\n### Benchmarks\n`, 'utf8')
  await writeFile(join(repoRoot, 'skills/strategy-test/domain-skills/bi-web/README.md'),
    'Purpose: BI Web\nRelated:\n\n', 'utf8')
  await execFileP('git', ['add', '.'], { cwd: repoRoot })
  await execFileP('git', ['commit', '-q', '-m', 'init'], { cwd: repoRoot })
}

describe('finalizeRun — happy path', () => {
  let repoRoot, runsRoot, runDir
  beforeEach(async () => {
    repoRoot = await mkdtemp(join(tmpdir(), 'st-fin-repo-'))
    runsRoot = await mkdtemp(join(tmpdir(), 'st-fin-runs-'))
    await initRepoFixture(repoRoot)
    const r = await beginRun({ runId: 'f1', runsRoot, repoRoot })
    runDir = r.runDir
  })
  afterEach(async () => {
    await rm(repoRoot, { recursive: true, force: true })
    await rm(runsRoot, { recursive: true, force: true })
  })

  it('writes new topic file, stages it, updates topic map, writes cost_report, sets state to finalized', async () => {
    await captureFinding({ runDir, payload: {
      captured_at: '2026-04-23T10:42:00Z',
      type: 'workflow', surface: 'bi-web',
      proposed_destination: 'domain-skills/bi-web/prompt-editor.md',
      evidence: 'run', finding: 'Prompt editor requires Allow element import.',
      snippet: 'click(x,y)', why: 'label differs',
    } })

    const out = await finalizeRun({ runDir, repoRoot })
    expect(out.ok).toBe(true)
    expect(out.staged_files).toEqual(expect.arrayContaining([
      'skills/strategy-test/domain-skills/bi-web/prompt-editor.md',
      'skills/strategy-test/SKILL.md',
    ]))
    expect(out.promoted_findings).toBeGreaterThanOrEqual(1)

    // Doc was written to disk
    const doc = await readFile(join(repoRoot, 'skills/strategy-test/domain-skills/bi-web/prompt-editor.md'), 'utf8')
    expect(doc).toContain('Prompt editor requires Allow element import.')

    // Report files exist
    expect(JSON.parse(await readFile(out.cost_report_json, 'utf8')).run_usage_capture).toBeDefined()
    await readFile(out.cost_report_md, 'utf8')

    // State transitioned to finalized
    const state = JSON.parse(await readFile(join(runDir, 'run_state.json'), 'utf8'))
    expect(state.status).toBe('finalized')

    // Git status shows files as staged
    const { stdout } = await execFileP('git', ['status', '--porcelain', '--', 'skills/strategy-test'], { cwd: repoRoot })
    expect(stdout).toContain('A  skills/strategy-test/domain-skills/bi-web/prompt-editor.md')
  })

  it('still emits cost_report when no findings were captured', async () => {
    const out = await finalizeRun({ runDir, repoRoot })
    expect(out.ok).toBe(true)
    expect(out.promoted_findings).toBe(0)
    const report = JSON.parse(await readFile(out.cost_report_json, 'utf8'))
    expect(report.run_usage_capture).toBeDefined()
  })

  it('throws RUN_ALREADY_FINALIZED on second attempt', async () => {
    await finalizeRun({ runDir, repoRoot })
    await expect(finalizeRun({ runDir, repoRoot }))
      .rejects.toMatchObject({ code: 'RUN_ALREADY_FINALIZED' })
  })
})
```

- [ ] **Step 3: Run tests to verify they fail**

Run: `npx vitest run lib/strategy-test/tests/sessionRunner.test.mjs`
Expected: FAIL.

- [ ] **Step 4: Implement `finalizeRun` (happy path)**

Add to `lib/strategy-test/sessionRunner.mjs`:

```javascript
import {
  appendClosedStage,
  hashFile,
  hashString,
  readRunState,
  STATUSES,
  updateCheckpoint,
  writeRunState,
} from './runStateStore.mjs'
import { writeJsonAtomic } from './costRecordingCli.mjs'
import { preexistingModifiedFiles, stageFile, stageDeletion } from './gitStaging.mjs'
import { planConsolidation } from './consolidator.mjs'

const STAGE_CONSOLIDATE = 'consolidate findings'
const STAGE_AGGREGATE = 'aggregate cost report'
const CONSOLIDATION_REPORT = 'consolidation_report.json'

async function endStage(runDir, stage, now) {
  await runStrategyTestCostCli(['end', runDir, stage], { stdout: SILENT, stderr: SILENT, now })
}
async function startStage(runDir, stage, now) {
  await runStrategyTestCostCli(['start', runDir, stage], { stdout: SILENT, stderr: SILENT, now })
}

async function ensureDirFor(absPath) {
  await mkdir(join(absPath, '..'), { recursive: true })
}

async function applyWritesAndStage({ plan, repoRoot, runDir, state }) {
  let current = state
  for (const write of plan.writes) {
    const absPath = join(repoRoot, write.path)
    await ensureDirFor(absPath)
    await writeTextAtomic(absPath, write.content)
    await stageFile({ cwd: repoRoot, path: write.path })
    const applied = current.finalize_checkpoint.applied_doc_files.includes(write.path)
      ? current.finalize_checkpoint.applied_doc_files
      : [...current.finalize_checkpoint.applied_doc_files, write.path]
    const staged = current.finalize_checkpoint.staged_doc_files.includes(write.path)
      ? current.finalize_checkpoint.staged_doc_files
      : [...current.finalize_checkpoint.staged_doc_files, write.path]
    const promotedEntry = plan.consolidationReport.promoted.find((p) => p.destination === write.path)
      ?? { destination: write.path, action: write.action }
    const alreadyPromoted = current.finalize_checkpoint.already_promoted.some((p) => p.destination === promotedEntry.destination)
      ? current.finalize_checkpoint.already_promoted
      : [...current.finalize_checkpoint.already_promoted, promotedEntry]
    current = updateCheckpoint(current, {
      applied_doc_files: applied,
      staged_doc_files: staged,
      already_promoted: alreadyPromoted,
    })
    await writeRunState(runDir, current)
  }
  for (const del of plan.deletions) {
    await stageDeletion({ cwd: repoRoot, path: del })
    const staged = current.finalize_checkpoint.staged_doc_files.includes(del)
      ? current.finalize_checkpoint.staged_doc_files
      : [...current.finalize_checkpoint.staged_doc_files, del]
    current = updateCheckpoint(current, { staged_doc_files: staged })
    await writeRunState(runDir, current)
  }
  return current
}

async function computePrewriteHashes(plan, repoRoot) {
  const prewrite = {}
  const planned = {}
  for (const w of plan.writes) {
    prewrite[w.path] = await hashFile(join(repoRoot, w.path))
    planned[w.path] = hashString(w.content)
  }
  return { prewrite, planned }
}

export async function finalizeRun({ runDir, repoRoot, now = () => new Date().toISOString() }) {
  const state0 = await requireActiveState(runDir, { allowFinalizeFailed: true })
  let state = state0

  await endStage(runDir, STAGE_SESSION, now)
  if (state.finalize_checkpoint.preexisting_modified_files === null) {
    const modified = await preexistingModifiedFiles({ cwd: repoRoot })
    state = updateCheckpoint(state, { preexisting_modified_files: modified })
    await writeRunState(runDir, state)
  }
  state = appendClosedStage(state, STAGE_SESSION)
  await writeRunState(runDir, state)

  await startStage(runDir, STAGE_CONSOLIDATE, now)
  const plan = await planConsolidation({ runDir, repoRoot, runId: state.run_id })

  if (Object.keys(state.finalize_checkpoint.prewrite_doc_file_hashes).length === 0
      && Object.keys(state.finalize_checkpoint.planned_doc_file_hashes).length === 0
      && (plan.writes.length > 0 || plan.deletions.length > 0)) {
    const { prewrite, planned } = await computePrewriteHashes(plan, repoRoot)
    state = updateCheckpoint(state, {
      prewrite_doc_file_hashes: prewrite,
      planned_doc_file_hashes: planned,
    })
    await writeRunState(runDir, state)
  }

  state = await applyWritesAndStage({ plan, repoRoot, runDir, state })
  await writeJsonAtomic(join(runDir, CONSOLIDATION_REPORT), plan.consolidationReport)
  await endStage(runDir, STAGE_CONSOLIDATE, now)
  state = appendClosedStage(state, STAGE_CONSOLIDATE)
  await writeRunState(runDir, state)

  await startStage(runDir, STAGE_AGGREGATE, now)
  const aggExit = await runStrategyTestCostCli(
    ['aggregate', runDir, '--run-usage', join(runDir, 'run_usage.json')],
    { stdout: SILENT, stderr: SILENT, now },
  )
  if (aggExit !== 0) {
    const err = runnerError('FINALIZE_INCOMPLETE', 'cost aggregate failed')
    throw err
  }
  await endStage(runDir, STAGE_AGGREGATE, now)
  state = appendClosedStage(state, STAGE_AGGREGATE)
  state = { ...state, status: STATUSES.FINALIZED }
  await writeRunState(runDir, state)

  return {
    ok: true,
    runId: state.run_id,
    runDir,
    cost_report_json: join(runDir, 'cost_report.json'),
    cost_report_md: join(runDir, 'cost_report.md'),
    promoted_findings: plan.consolidationReport.promoted.length,
    staged_files: state.finalize_checkpoint.staged_doc_files,
  }
}
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest run lib/strategy-test/tests/sessionRunner.test.mjs`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add lib/strategy-test/sessionRunner.mjs lib/strategy-test/tests/sessionRunner.test.mjs
git commit -m "feat(strategy-test): add sessionRunner.finalizeRun happy path"
```

---

### Task 20: Finalize conflict detection (DOC_CONFLICT + TOPIC_GROWTH_CONFLICT)

**Files:**
- Modify: `lib/strategy-test/sessionRunner.mjs`
- Modify: `lib/strategy-test/tests/sessionRunner.test.mjs`

Spec §Error handling → Target-doc conflicts + Topic Growth Rule conflicts.

Detection rules (v1 conservative):

- For each destination in `plan.writes` and each source path in `plan.deletions`:
  - If the path is already in `finalize_checkpoint.applied_doc_files`, skip (it's this run's own prior partial write).
  - Else, if the path appears in `finalize_checkpoint.preexisting_modified_files`, it is conflicted.
- If any destination is **folder-promoted**, additionally conflict-check every file in its topic-growth write set (the new folder README path plus any updated parent README or `SKILL.md`).

Classification:

- If any conflicted path belongs to a Topic Growth promotion set, `conflict_type = 'TOPIC_GROWTH_CONFLICT'` and `blocked_files` is the **union** of topic-growth conflicts (spec §Conflict precedence rule).
- Else if any doc conflict, `conflict_type = 'DOC_CONFLICT'`, `blocked_files` is the conflicted destinations.
- Else `'none'`.

Conflict behavior (all-or-nothing per finalize invocation):

- On conflict, **skip** writes, deletions, and staging.
- Every gate-passing finding whose destination is in `blocked_files` is emitted in `consolidation_report.json.skipped` with `reason: 'blocked_by_conflict'` and its destination.
- Write `consolidation_report.json`, end `consolidate findings`, start + end `aggregate cost report` and emit `cost_report.*` (cost aggregation still runs).
- Set status `finalized_with_conflicts`.
- Throw `{ code: <conflict_type>, blocked_files, promoted_findings, staged_files, cost_report_json, cost_report_md }`.

Notes:

- `promoted_findings` in the error payload is the count of destinations in `consolidation_report.promoted` (which includes already-applied destinations from prior attempts; on first attempt, this is `0` for the conflict case).
- `staged_files` is the cumulative `staged_doc_files` from the checkpoint.

- [ ] **Step 1: Write failing tests**

Append to `lib/strategy-test/tests/sessionRunner.test.mjs`:

```javascript
describe('finalizeRun — DOC_CONFLICT', () => {
  let repoRoot, runsRoot, runDir
  beforeEach(async () => {
    repoRoot = await mkdtemp(join(tmpdir(), 'st-fin-conf-repo-'))
    runsRoot = await mkdtemp(join(tmpdir(), 'st-fin-conf-runs-'))
    await initRepoFixture(repoRoot)
    const r = await beginRun({ runId: 'conf', runsRoot, repoRoot })
    runDir = r.runDir
  })
  afterEach(async () => {
    await rm(repoRoot, { recursive: true, force: true })
    await rm(runsRoot, { recursive: true, force: true })
  })

  it('throws DOC_CONFLICT when target doc already has pre-existing uncommitted edits', async () => {
    // Dirty the parent README which the consolidator will try to update via Related: link
    await writeFile(join(repoRoot, 'skills/strategy-test/domain-skills/bi-web/README.md'),
      'Purpose: BI Web\nRelated:\n\nlocal edit\n', 'utf8')

    await captureFinding({ runDir, payload: {
      captured_at: '2026-04-23T10:42:00Z', type: 'workflow', surface: 'bi-web',
      proposed_destination: 'domain-skills/bi-web/prompt-editor.md',
      evidence: 'e', finding: 'New durable finding', snippet: 's', why: 'w',
    } })

    await expect(finalizeRun({ runDir, repoRoot })).rejects.toMatchObject({
      code: 'DOC_CONFLICT',
      blocked_files: expect.arrayContaining(['skills/strategy-test/domain-skills/bi-web/README.md']),
    })

    // Still emits cost_report
    const state = JSON.parse(await readFile(join(runDir, 'run_state.json'), 'utf8'))
    expect(state.status).toBe('finalized_with_conflicts')
    const report = JSON.parse(await readFile(join(runDir, 'consolidation_report.json'), 'utf8'))
    expect(report.conflict_type).toBe('DOC_CONFLICT')
    expect(report.skipped.some((s) => s.reason === 'blocked_by_conflict')).toBe(true)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run lib/strategy-test/tests/sessionRunner.test.mjs`
Expected: FAIL.

- [ ] **Step 3: Implement conflict detection**

Add to `lib/strategy-test/sessionRunner.mjs`:

```javascript
function detectConflicts({ plan, state }) {
  const applied = new Set(state.finalize_checkpoint.applied_doc_files)
  const preexisting = new Set(state.finalize_checkpoint.preexisting_modified_files ?? [])
  const docConflicts = []
  const growthConflicts = []

  const folderPromoted = new Set(
    plan.consolidationReport.promoted
      .filter((p) => p.action === 'folder_promoted')
      .map((p) => p.destination),
  )

  for (const write of plan.writes) {
    if (applied.has(write.path)) continue
    if (preexisting.has(write.path)) {
      if (folderPromoted.size > 0) growthConflicts.push(write.path)
      else docConflicts.push(write.path)
    }
  }
  for (const del of plan.deletions) {
    if (preexisting.has(del)) {
      if (folderPromoted.has(del)) growthConflicts.push(del)
      else docConflicts.push(del)
    }
  }

  if (growthConflicts.length > 0) {
    return { conflictType: 'TOPIC_GROWTH_CONFLICT', blockedFiles: [...new Set([...growthConflicts, ...docConflicts])].sort() }
  }
  if (docConflicts.length > 0) {
    return { conflictType: 'DOC_CONFLICT', blockedFiles: [...new Set(docConflicts)].sort() }
  }
  return { conflictType: 'none', blockedFiles: [] }
}

function markConflictSkips(plan, blockedFiles) {
  const blockedSet = new Set(blockedFiles)
  const extraSkipped = []
  for (const write of plan.writes) {
    if (!blockedSet.has(write.path)) continue
    const fromPromoted = plan.consolidationReport.promoted.find((p) => p.destination === write.path)
    if (fromPromoted) {
      extraSkipped.push({ destination: write.path, reason: 'blocked_by_conflict' })
    }
  }
  return {
    ...plan.consolidationReport,
    promoted: plan.consolidationReport.promoted.filter((p) => !blockedSet.has(p.destination)),
    skipped: [...plan.consolidationReport.skipped, ...extraSkipped],
    blocked_files: blockedFiles,
  }
}
```

Update `finalizeRun` to run conflict detection after `planConsolidation`:

```javascript
const { conflictType, blockedFiles } = detectConflicts({ plan, state })
if (conflictType !== 'none') {
  const report = {
    ...markConflictSkips(plan, blockedFiles),
    conflict_type: conflictType,
  }
  await writeJsonAtomic(join(runDir, CONSOLIDATION_REPORT), report)
  await endStage(runDir, STAGE_CONSOLIDATE, now)
  state = appendClosedStage(state, STAGE_CONSOLIDATE)
  await writeRunState(runDir, state)
  await startStage(runDir, STAGE_AGGREGATE, now)
  const exit = await runStrategyTestCostCli(
    ['aggregate', runDir, '--run-usage', join(runDir, 'run_usage.json')],
    { stdout: SILENT, stderr: SILENT, now },
  )
  await endStage(runDir, STAGE_AGGREGATE, now)
  state = appendClosedStage(state, STAGE_AGGREGATE)
  state = { ...state, status: STATUSES.FINALIZED_WITH_CONFLICTS }
  await writeRunState(runDir, state)

  const err = runnerError(conflictType, `${conflictType} blocked ${blockedFiles.length} files`)
  err.blocked_files = blockedFiles
  err.promoted_findings = report.promoted.length
  err.staged_files = state.finalize_checkpoint.staged_doc_files
  if (exit === 0) {
    err.cost_report_json = join(runDir, 'cost_report.json')
    err.cost_report_md = join(runDir, 'cost_report.md')
  }
  throw err
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run lib/strategy-test/tests/sessionRunner.test.mjs`
Expected: PASS (including the happy path still).

- [ ] **Step 5: Commit**

```bash
git add lib/strategy-test/sessionRunner.mjs lib/strategy-test/tests/sessionRunner.test.mjs
git commit -m "feat(strategy-test): finalize emits DOC_CONFLICT/TOPIC_GROWTH_CONFLICT paths"
```

---

### Task 21: Finalize retry idempotency + FINALIZE_INCOMPLETE

**Files:**
- Modify: `lib/strategy-test/sessionRunner.mjs`
- Modify: `lib/strategy-test/tests/sessionRunner.test.mjs`

Spec §Default run lifecycle → Retry contract for `finalize_failed`, rules 1-15. Key behaviors:

1. When `finalize_checkpoint.applied_doc_files` includes a write path, skip re-evaluation (no re-render, no re-promote gates), but if that path is not yet in `staged_doc_files`, re-stage it.
2. When a write path's current worktree hash matches `planned_doc_file_hashes[path]` — treat as runner-owned partial write; add to `applied_doc_files` and ensure staged.
3. When a path's current hash matches `prewrite_doc_file_hashes[path]` (or is still `null` when pre-write hash was `null`) — treat as not yet written, safe to apply.
4. When a path's current hash matches neither — treat as user conflict; emit `DOC_CONFLICT` (or growth conflict if applicable).
5. Mid-write failure (write or stage throws after `applied_doc_files` already has entries) → persist `run_state.json = 'finalize_failed'`, return `FINALIZE_INCOMPLETE` error with `staged_files` from the checkpoint. Cost aggregation skipped; `cost_report_*` omitted if not already written.
6. On retry, `closed_stages` skip decisions skip their entire stage block (no re-start/re-end for stages already closed).

Contract: `finalizeRun` accepts the same args. Internally branches on `state.status === 'finalize_failed'` to take the retry path.

- [ ] **Step 1: Write failing tests**

Append to `lib/strategy-test/tests/sessionRunner.test.mjs`:

```javascript
describe('finalizeRun — retry resumes cleanly from finalize_failed', () => {
  let repoRoot, runsRoot, runDir
  beforeEach(async () => {
    repoRoot = await mkdtemp(join(tmpdir(), 'st-fin-retry-'))
    runsRoot = await mkdtemp(join(tmpdir(), 'st-fin-retry-runs-'))
    await initRepoFixture(repoRoot)
    const r = await beginRun({ runId: 'retry', runsRoot, repoRoot })
    runDir = r.runDir
    await captureFinding({ runDir, payload: {
      captured_at: '2026-04-23T10:42:00Z', type: 'workflow', surface: 'bi-web',
      proposed_destination: 'domain-skills/bi-web/prompt-editor.md',
      evidence: 'e', finding: 'New durable finding', snippet: 's', why: 'w',
    } })
  })
  afterEach(async () => {
    await rm(repoRoot, { recursive: true, force: true })
    await rm(runsRoot, { recursive: true, force: true })
  })

  it('after simulating finalize_failed, second attempt completes without re-promoting already-applied files', async () => {
    // Run a real finalize to set everything up
    await finalizeRun({ runDir, repoRoot })
    // Flip to finalize_failed manually
    const statePath = join(runDir, 'run_state.json')
    const state = JSON.parse(await readFile(statePath, 'utf8'))
    state.status = 'finalize_failed'
    await writeFile(statePath, JSON.stringify(state), 'utf8')
    // Retry should succeed and leave state finalized
    const out = await finalizeRun({ runDir, repoRoot })
    expect(out.ok).toBe(true)
    const after = JSON.parse(await readFile(statePath, 'utf8'))
    expect(after.status).toBe('finalized')
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run lib/strategy-test/tests/sessionRunner.test.mjs`
Expected: FAIL (`requireActiveState` currently rejects `finalize_failed` for `finalize`).

- [ ] **Step 3: Update finalize to allow the `finalize_failed` retry path**

In `finalizeRun`, add the `{ allowFinalizeFailed: true }` flag to `requireActiveState` (already in Task 19 sketch, but confirm) and add checkpoint-guided `applied_doc_files` skip logic inside `applyWritesAndStage`:

```javascript
async function applyWritesAndStage({ plan, repoRoot, runDir, state }) {
  let current = state
  const applied = new Set(current.finalize_checkpoint.applied_doc_files)
  const plannedHashes = current.finalize_checkpoint.planned_doc_file_hashes
  const prewriteHashes = current.finalize_checkpoint.prewrite_doc_file_hashes

  for (const write of plan.writes) {
    const absPath = join(repoRoot, write.path)

    if (applied.has(write.path)) {
      // Already applied in a prior attempt — just ensure it's staged
      if (!current.finalize_checkpoint.staged_doc_files.includes(write.path)) {
        await stageFile({ cwd: repoRoot, path: write.path })
        current = updateCheckpoint(current, {
          staged_doc_files: [...current.finalize_checkpoint.staged_doc_files, write.path],
        })
        await writeRunState(runDir, current)
      }
      continue
    }

    const currentHash = await hashFile(absPath)
    if (plannedHashes[write.path] && currentHash === plannedHashes[write.path]) {
      // Runner-owned partial write; mark applied + re-stage
      await stageFile({ cwd: repoRoot, path: write.path })
      current = updateCheckpoint(current, {
        applied_doc_files: [...current.finalize_checkpoint.applied_doc_files, write.path],
        staged_doc_files: [...new Set([...current.finalize_checkpoint.staged_doc_files, write.path])],
      })
      const promotedEntry = plan.consolidationReport.promoted.find((p) => p.destination === write.path)
        ?? { destination: write.path, action: write.action }
      if (!current.finalize_checkpoint.already_promoted.some((p) => p.destination === promotedEntry.destination)) {
        current = updateCheckpoint(current, {
          already_promoted: [...current.finalize_checkpoint.already_promoted, promotedEntry],
        })
      }
      await writeRunState(runDir, current)
      continue
    }

    const expectedPrewrite = prewriteHashes[write.path] ?? null
    if (currentHash !== expectedPrewrite && plannedHashes[write.path] !== currentHash) {
      const err = runnerError('DOC_CONFLICT', `content mismatch for ${write.path}`)
      err.blocked_files = [write.path]
      throw err
    }

    await ensureDirFor(absPath)
    await writeTextAtomic(absPath, write.content)
    await stageFile({ cwd: repoRoot, path: write.path })
    const promotedEntry = plan.consolidationReport.promoted.find((p) => p.destination === write.path)
      ?? { destination: write.path, action: write.action }
    current = updateCheckpoint(current, {
      applied_doc_files: [...current.finalize_checkpoint.applied_doc_files, write.path],
      staged_doc_files: [...new Set([...current.finalize_checkpoint.staged_doc_files, write.path])],
      already_promoted: current.finalize_checkpoint.already_promoted.some((p) => p.destination === promotedEntry.destination)
        ? current.finalize_checkpoint.already_promoted
        : [...current.finalize_checkpoint.already_promoted, promotedEntry],
    })
    await writeRunState(runDir, current)
  }
  // Deletions: run if not already staged
  for (const del of plan.deletions) {
    if (current.finalize_checkpoint.staged_doc_files.includes(del)) continue
    try {
      await stageDeletion({ cwd: repoRoot, path: del })
    } catch (error) {
      if (!error.stderr?.includes('did not match')) throw error
    }
    current = updateCheckpoint(current, {
      staged_doc_files: [...current.finalize_checkpoint.staged_doc_files, del],
    })
    await writeRunState(runDir, current)
  }
  return current
}
```

Wrap the `await applyWritesAndStage(...)` call in a try/catch inside `finalizeRun`:

```javascript
let appliedState
try {
  appliedState = await applyWritesAndStage({ plan, repoRoot, runDir, state })
} catch (error) {
  state = { ...state, status: STATUSES.FINALIZE_FAILED }
  try { await writeRunState(runDir, state) } catch { /* best effort */ }
  const err = runnerError('FINALIZE_INCOMPLETE', error.message ?? 'finalize failed')
  err.staged_files = state.finalize_checkpoint.staged_doc_files
  err.promoted_findings = state.finalize_checkpoint.already_promoted.length
  throw err
}
state = appliedState
```

Also wrap the `closed_stages` skip check: before `await startStage(...)` or `endStage(...)`, skip when the stage is already in `state.finalize_checkpoint.closed_stages`:

```javascript
async function closeStageIfNeeded(runDir, state, stage, now) {
  if (state.finalize_checkpoint.closed_stages.includes(stage)) return state
  await endStage(runDir, stage, now)
  const next = appendClosedStage(state, stage)
  await writeRunState(runDir, next)
  return next
}

async function openStageIfNeeded(runDir, state, stage, now) {
  if (state.finalize_checkpoint.closed_stages.includes(stage)) return
  await startStage(runDir, stage, now)
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run lib/strategy-test/tests/sessionRunner.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/strategy-test/sessionRunner.mjs lib/strategy-test/tests/sessionRunner.test.mjs
git commit -m "feat(strategy-test): finalize retry is idempotent via checkpoint hashes"
```

---

### Task 22: `bin/strategy-test-run` CLI

**Files:**
- Create: `bin/strategy-test-run`
- Create: `lib/strategy-test/tests/strategy-test-run.test.mjs`

Spec §`bin/strategy-test-run` — subcommands, JSON output, exit code mapping.

CLI commands:

- `begin <run-id> [--runs-root <path>] [--repo-root <path>] [--json]`
- `capture-finding <run-dir> (--from-file <path> | --stdin) [--json]`
- `record-usage <run-dir> --usage-key <key> (--from-file <path> | --stdin) [--json]`
- `finalize <run-dir> [--repo-root <path>] [--json]`

Shape:

```bash
#!/usr/bin/env node
import { runStrategyTestRunCli } from '../lib/strategy-test/runnerCli.mjs'

const code = await runStrategyTestRunCli(process.argv.slice(2))
process.exit(code)
```

Create a new module `lib/strategy-test/runnerCli.mjs` that owns argument parsing and JSON emission. Keep `bin/strategy-test-run` trivially thin. This matches the `bin/strategy-test-cost` pattern.

JSON output for every subcommand: when `--json` is set, success and failure payloads go to stdout as compact JSON. When not set, success emits a short human-readable stdout line; failures go to stderr.

Failure JSON shape (both to stdout with `--json`):

```json
{ "ok": false, "error_code": "<code>", "message": "...", "field": "...optional..." }
```

Implementation plan for each subcommand:

- `begin`: call `beginRun({ runId, runsRoot, repoRoot: repoRoot ?? cwd, now })`. Emit `{ ok: true, run_id, run_dir, usage_requested: true, usage_instruction_path, usage_instruction }`. On throw, map `code → exit`.
- `capture-finding`:
  1. Parse JSON from `--from-file <path>` (catch `ENOENT` → `INPUT_FILE_UNREADABLE`) or stdin (`process.stdin`).
  2. `JSON.parse` → catch → `MALFORMED_JSON`.
  3. Call `captureFinding({ runDir, payload })`.
  4. Emit `{ ok: true, stored: true, stored_in }`.
- `record-usage`:
  1. Validate `usage-key` presence/format (`MISSING_USAGE_KEY`, `INVALID_USAGE_KEY`).
  2. Read rawText from `--from-file` or stdin.
  3. Call `recordUsage`.
  4. Emit result (pass through `captured`, `source` or `parse_status`).
- `finalize`:
  1. Call `finalizeRun`.
  2. On success emit `{ ok: true, run_id, run_dir, cost_report_json, cost_report_md, promoted_findings, staged_files }`.
  3. On `DOC_CONFLICT` / `TOPIC_GROWTH_CONFLICT`, emit full failure payload with `blocked_files`, `cost_report_json` (if set), `cost_report_md` (if set), `promoted_findings`, `staged_files`. Exit `2`.
  4. On `FINALIZE_INCOMPLETE`, emit failure payload (omit `cost_report_*` if unset). Exit `3`.
  5. On `RUN_ALREADY_FINALIZED`, etc.: map via `exitCodeFor`.

Subprocess smoke tests verify:

- `begin` creates `run_state.json` with `status: active` and prints valid JSON when `--json` is passed.
- `capture-finding` fails exit `1` with `{ error_code: 'INPUT_FILE_UNREADABLE' }` on missing file.
- `finalize` returns exit `0` and valid success JSON after a clean begin + capture.

- [ ] **Step 1: Write failing CLI tests**

```javascript
// lib/strategy-test/tests/strategy-test-run.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtemp, rm, writeFile, mkdir, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const __dirname = dirname(fileURLToPath(import.meta.url))
const REPO = join(__dirname, '..', '..', '..')
const CLI = join(REPO, 'bin', 'strategy-test-run')
const execFileP = promisify(execFile)

async function initRepoFixture(repoRoot) {
  await execFileP('git', ['init', '-q'], { cwd: repoRoot })
  await execFileP('git', ['config', 'user.email', 'test@example.com'], { cwd: repoRoot })
  await execFileP('git', ['config', 'user.name', 'Test'], { cwd: repoRoot })
  await execFileP('git', ['config', 'commit.gpgsign', 'false'], { cwd: repoRoot })
  await mkdir(join(repoRoot, 'skills/strategy-test/drafts'), { recursive: true })
  await mkdir(join(repoRoot, 'skills/strategy-test/domain-skills/bi-web'), { recursive: true })
  await writeFile(join(repoRoot, 'skills/strategy-test/SKILL.md'),
    `# strategy-test\n\n## Topic map\n\n### By workflow\n\n### By surface\n\n### By UI mechanic\n\n### Benchmarks\n`, 'utf8')
  await writeFile(join(repoRoot, 'skills/strategy-test/domain-skills/bi-web/README.md'),
    'Purpose: BI Web\nRelated:\n\n', 'utf8')
  await execFileP('git', ['add', '.'], { cwd: repoRoot })
  await execFileP('git', ['commit', '-q', '-m', 'init'], { cwd: repoRoot })
}

describe('bin/strategy-test-run', () => {
  let repoRoot, runsRoot
  beforeEach(async () => {
    repoRoot = await mkdtemp(join(tmpdir(), 'st-cli-repo-'))
    runsRoot = await mkdtemp(join(tmpdir(), 'st-cli-runs-'))
    await initRepoFixture(repoRoot)
  })
  afterEach(async () => {
    await rm(repoRoot, { recursive: true, force: true })
    await rm(runsRoot, { recursive: true, force: true })
  })

  it('begin --json creates the run dir and emits usage_instruction_path', () => {
    const result = spawnSync(process.execPath, [CLI, 'begin', 'cli-1', '--runs-root', runsRoot, '--repo-root', repoRoot, '--json'], { encoding: 'utf8' })
    expect(result.status).toBe(0)
    const parsed = JSON.parse(result.stdout)
    expect(parsed.ok).toBe(true)
    expect(parsed.run_id).toBe('cli-1')
    expect(parsed.run_dir).toBe(join(runsRoot, 'cli-1'))
    expect(parsed.usage_instruction).toContain('<usage>')
    expect(parsed.usage_instruction_path).toBe(join(runsRoot, 'cli-1', 'usage_instruction.txt'))
  })

  it('capture-finding --from-file with missing file exits 1 / INPUT_FILE_UNREADABLE', () => {
    const r = spawnSync(process.execPath, [
      CLI, 'begin', 'cli-2', '--runs-root', runsRoot, '--repo-root', repoRoot, '--json',
    ], { encoding: 'utf8' })
    const beginPayload = JSON.parse(r.stdout)
    const cf = spawnSync(process.execPath, [
      CLI, 'capture-finding', beginPayload.run_dir,
      '--from-file', join(runsRoot, 'missing.json'), '--json',
    ], { encoding: 'utf8' })
    expect(cf.status).toBe(1)
    expect(JSON.parse(cf.stdout).error_code).toBe('INPUT_FILE_UNREADABLE')
  })

  it('full cycle: begin → capture-finding → finalize', async () => {
    const begin = JSON.parse(spawnSync(process.execPath, [
      CLI, 'begin', 'cli-3', '--runs-root', runsRoot, '--repo-root', repoRoot, '--json',
    ], { encoding: 'utf8' }).stdout)

    const findingFile = join(runsRoot, 'finding.json')
    await writeFile(findingFile, JSON.stringify({
      captured_at: '2026-04-23T10:00:00Z', type: 'workflow', surface: 'bi-web',
      proposed_destination: 'domain-skills/bi-web/prompt-editor.md',
      evidence: 'e', finding: 'Prompt editor note', snippet: 'click', why: 'w',
    }), 'utf8')

    const cf = spawnSync(process.execPath, [
      CLI, 'capture-finding', begin.run_dir, '--from-file', findingFile, '--json',
    ], { encoding: 'utf8' })
    expect(cf.status).toBe(0)

    const fin = spawnSync(process.execPath, [
      CLI, 'finalize', begin.run_dir, '--repo-root', repoRoot, '--json',
    ], { encoding: 'utf8' })
    expect(fin.status).toBe(0)
    const parsed = JSON.parse(fin.stdout)
    expect(parsed.ok).toBe(true)
    expect(parsed.promoted_findings).toBeGreaterThanOrEqual(1)
    expect(parsed.cost_report_json).toBe(join(begin.run_dir, 'cost_report.json'))
  })

  it('unknown subcommand exits 1', () => {
    const r = spawnSync(process.execPath, [CLI, 'oops'], { encoding: 'utf8' })
    expect(r.status).toBe(1)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run lib/strategy-test/tests/strategy-test-run.test.mjs`
Expected: FAIL (CLI missing).

- [ ] **Step 3: Implement `lib/strategy-test/runnerCli.mjs`**

```javascript
// lib/strategy-test/runnerCli.mjs
import { readFile } from 'node:fs/promises'
import {
  beginRun, captureFinding, recordUsage, finalizeRun, exitCodeFor,
} from './sessionRunner.mjs'

function usage() {
  return [
    'Usage:',
    '  strategy-test-run begin <run-id> [--runs-root <path>] [--repo-root <path>] [--json]',
    '  strategy-test-run capture-finding <run-dir> (--from-file <path> | --stdin) [--json]',
    '  strategy-test-run record-usage <run-dir> --usage-key <key> (--from-file <path> | --stdin) [--json]',
    '  strategy-test-run finalize <run-dir> [--repo-root <path>] [--json]',
  ].join('\n')
}

function flagValue(args, name) {
  const i = args.indexOf(name)
  if (i === -1) return undefined
  const v = args[i + 1]
  if (!v || v.startsWith('--')) return undefined
  return v
}

function hasFlag(args, name) {
  return args.includes(name)
}

async function readInput(args) {
  const fromFile = flagValue(args, '--from-file')
  if (fromFile) {
    try { return await readFile(fromFile, 'utf8') }
    catch { const e = new Error(`cannot read ${fromFile}`); e.code = 'INPUT_FILE_UNREADABLE'; throw e }
  }
  if (hasFlag(args, '--stdin')) {
    return new Promise((resolve, reject) => {
      const chunks = []
      process.stdin.on('data', (c) => chunks.push(c))
      process.stdin.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
      process.stdin.on('error', reject)
    })
  }
  const e = new Error('--from-file or --stdin is required')
  e.code = 'INPUT_FILE_UNREADABLE'
  throw e
}

function emit({ json, stdout, stderr }, payload, { viaStderr = false } = {}) {
  if (json) { stdout.write(`${JSON.stringify(payload)}\n`); return }
  const target = viaStderr ? stderr : stdout
  target.write(`${payload.message ?? JSON.stringify(payload)}\n`)
}

export async function runStrategyTestRunCli(argv, { stdout = process.stdout, stderr = process.stderr } = {}) {
  const [sub, ...rest] = argv
  const json = hasFlag(rest, '--json')

  if (!sub) { stderr.write(`${usage()}\n`); return 1 }

  try {
    if (sub === 'begin') {
      const runId = rest.find((a) => !a.startsWith('--'))
      if (!runId) { stderr.write(`${usage()}\n`); return 1 }
      const runsRoot = flagValue(rest, '--runs-root')
      const repoRoot = flagValue(rest, '--repo-root') ?? process.cwd()
      const result = await beginRun({ runId, runsRoot, repoRoot })
      emit({ json, stdout, stderr }, {
        ok: true,
        run_id: result.runId,
        run_dir: result.runDir,
        usage_requested: true,
        usage_instruction_path: result.usageInstructionPath,
        usage_instruction: result.usageInstruction,
      })
      return 0
    }

    if (sub === 'capture-finding') {
      const runDir = rest.find((a) => !a.startsWith('--'))
      if (!runDir) { stderr.write(`${usage()}\n`); return 1 }
      const raw = await readInput(rest)
      let payload
      try { payload = JSON.parse(raw) } catch { const e = new Error('payload is not valid JSON'); e.code = 'MALFORMED_JSON'; throw e }
      const result = await captureFinding({ runDir, payload })
      emit({ json, stdout, stderr }, result)
      return 0
    }

    if (sub === 'record-usage') {
      const runDir = rest.find((a) => !a.startsWith('--'))
      if (!runDir) { stderr.write(`${usage()}\n`); return 1 }
      const usageKey = flagValue(rest, '--usage-key')
      if (!usageKey) { const e = new Error('--usage-key is required'); e.code = 'MISSING_USAGE_KEY'; throw e }
      const rawText = await readInput(rest)
      const result = await recordUsage({ runDir, usageKey, rawText })
      emit({ json, stdout, stderr }, result)
      return 0
    }

    if (sub === 'finalize') {
      const runDir = rest.find((a) => !a.startsWith('--'))
      if (!runDir) { stderr.write(`${usage()}\n`); return 1 }
      const repoRoot = flagValue(rest, '--repo-root') ?? process.cwd()
      const result = await finalizeRun({ runDir, repoRoot })
      emit({ json, stdout, stderr }, {
        ok: true,
        run_id: result.runId,
        run_dir: result.runDir,
        cost_report_json: result.cost_report_json,
        cost_report_md: result.cost_report_md,
        promoted_findings: result.promoted_findings,
        staged_files: result.staged_files,
      })
      return 0
    }

    stderr.write(`${usage()}\n`)
    return 1
  } catch (error) {
    const code = error.code
    const payload = {
      ok: false,
      error_code: code ?? 'UNKNOWN',
      message: error.message ?? '',
    }
    if (error.field) payload.field = error.field
    if (error.blocked_files) payload.blocked_files = error.blocked_files
    if (error.cost_report_json) payload.cost_report_json = error.cost_report_json
    if (error.cost_report_md) payload.cost_report_md = error.cost_report_md
    if (typeof error.promoted_findings === 'number') payload.promoted_findings = error.promoted_findings
    if (error.staged_files) payload.staged_files = error.staged_files
    emit({ json, stdout, stderr }, payload, { viaStderr: !json })
    return exitCodeFor(code) || 1
  }
}
```

- [ ] **Step 4: Create `bin/strategy-test-run`**

```javascript
#!/usr/bin/env node
import { runStrategyTestRunCli } from '../lib/strategy-test/runnerCli.mjs'

try {
  const code = await runStrategyTestRunCli(process.argv.slice(2))
  process.exit(code)
} catch (error) {
  process.stderr.write(`strategy-test-run: ${error.message ?? error}\n`)
  process.exit(1)
}
```

Then `chmod +x bin/strategy-test-run`:

```bash
chmod +x bin/strategy-test-run
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest run lib/strategy-test/tests/strategy-test-run.test.mjs`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add bin/strategy-test-run lib/strategy-test/runnerCli.mjs lib/strategy-test/tests/strategy-test-run.test.mjs
git commit -m "feat(strategy-test): add strategy-test-run CLI (begin/capture-finding/record-usage/finalize)"
```

---

### Task 23: Documentation updates

**Files:**
- Modify: `skills/strategy-test/SKILL.md`
- Modify: `skills/strategy-test/interaction-skills/cost-recording.md`

Spec §Migration and documentation updates lists five update points. Implement them in this task. **No code/tests required** — these are doc edits. Commit after all four doc changes land.

Doc 1 — `skills/strategy-test/SKILL.md` Quick Start:

Add a **new subsection** titled “Default run path (companion runner)” immediately after the existing Quick start. Copy the literal block below into the doc:

```markdown
### Default run path (companion runner)

The companion runner at `bin/strategy-test-run` is the default lifecycle for
agent-driven runs. It handles stage timing, `<usage>` collection, structured
finding capture, and end-of-run consolidation automatically.

```bash
# 1. Begin — creates output/strategy-test/runs/<run-id>/ and writes usage_instruction.txt
strategy-test-run begin <run-id> --json

# 2. During the run — append candidate findings as JSON (one object per call)
strategy-test-run capture-finding <run-dir> --from-file finding.json --json

# 3. If your runtime returns raw output that may contain <usage>…</usage>,
#    pipe that text through record-usage to accumulate canonical totals.
strategy-test-run record-usage <run-dir> --usage-key main --from-file child-output.txt --json

# 4. Finalize — stages consolidated doc edits and emits cost_report.{json,md}.
strategy-test-run finalize <run-dir> --json
```

Agent contract: every `invoke` or spawned child prompt must end with the literal
`<usage>` block requested in `usage_instruction.txt`. If the runtime does not
return one, token totals remain `not_reported` — no estimator runs by default.

Manual fallback: `drafts/inbox.md` still works for manual sessions. Use it when
you are not running under the companion runner.
```

Doc 2 — `skills/strategy-test/SKILL.md` Topic Map:

Ensure the topic map references `interaction-skills/cost-recording.md`. If the entry already exists (it does per Task 23 exploration), leave unchanged.

Doc 3 — `skills/strategy-test/interaction-skills/cost-recording.md`:

At the top of the file, replace the first paragraph with:

```markdown
Purpose: Record timing + optional run-level token totals for manual
`strategy-test` browser runs. For agent-driven runs, use the companion runner
at `bin/strategy-test-run`, which wraps `strategy-test-cost init/start/end/aggregate`
internally and also handles `<usage>` capture and end-of-run consolidation.
This doc covers the **legacy manual path**; the companion runner's default
behavior is documented in `SKILL.md` Quick start.
```

At the bottom of the file, append a section:

```markdown
## Companion runner integration

When running under `strategy-test-run`, the operator does **not** call
`strategy-test-cost` directly. The companion runner:

1. issues `strategy-test-cost init` on run start
2. manages three fixed stages:
   - `strategy-test session`
   - `consolidate findings`
   - `aggregate cost report`
3. passes `--run-usage <path>` to `strategy-test-cost aggregate` so token totals
   reflect exact captured `<usage>` data from `run_usage.json`
4. emits `cost_report.json.run_usage_capture` with `captured_keys`,
   `missing_keys`, `coverage_status`, and `breakdown_status`

When running manually, operators must still supply `run_usage.json` or
`run_usage.md` themselves and call `strategy-test-cost aggregate` directly —
`--run-usage` is optional.
```

Doc 4 — Note the `--run-usage` flag under the legacy manual section:

Add under the existing `strategy-test-cost` subcommand description:

```markdown
`strategy-test-cost aggregate <run-dir> [--run-id <id>] [--run-usage <path>]`
```

With a line explaining:

```markdown
When `--run-usage <path>` is provided, the aggregate reads the canonical
`run_usage.json` shape (`captured_keys`, `missing_keys`, `totals`, etc.) and
renders `cost_report.json.run_usage_capture` alongside stage timing. Missing /
unreadable / invalid files exit non-zero with `RUN_USAGE_INVALID`.
```

- [ ] **Step 1: Apply the four doc edits above**

Use Edit / Write as appropriate. Verify each change with `cat skills/strategy-test/SKILL.md` afterwards.

- [ ] **Step 2: Run the full test suite**

Run: `npm test`
Expected: all tests pass (no code changed here, but run once to confirm nothing regressed).

- [ ] **Step 3: Commit**

```bash
git add skills/strategy-test/SKILL.md skills/strategy-test/interaction-skills/cost-recording.md
git commit -m "docs(strategy-test): document companion runner as default lifecycle"
```

---

## Post-implementation checklist

After Task 23, spot-check these before calling the plan done:

1. `git status` — only `skills/strategy-test/**` docs should be **staged**; no `output/` paths staged. Working tree should be clean aside from the branch's own commits.
2. `git log --oneline $(git merge-base HEAD main)..HEAD` — expect ~23 incremental commits.
3. Run the full test suite: `npm test`. All green.
4. Sanity smoke: invoke the CLI against a scratch repo:

   ```bash
   tmp=$(mktemp -d)
   git -C "$tmp" init -q
   mkdir -p "$tmp/skills/strategy-test/drafts" "$tmp/skills/strategy-test/domain-skills/bi-web"
   # (copy minimal SKILL.md + README.md fixtures, then commit)
   bin/strategy-test-run begin demo --runs-root "$tmp/runs" --repo-root "$tmp" --json
   # → prints ok payload
   bin/strategy-test-run finalize "$tmp/runs/demo" --repo-root "$tmp" --json
   # → prints ok payload; cost_report.{json,md} exist
   ```

5. Confirm `cost_report.json.run_usage_capture` appears with `captured: false`, `coverage_status: 'not_reported'` when no `record-usage` calls occurred.

---

## Coverage table — spec section → tasks

| Spec section | Tasks |
| --- | --- |
| Chosen approach / Architecture | 16-22 (wires everything) |
| `skills/strategy-test/SKILL.md` edits | 23 |
| `bin/strategy-test-run` | 22 |
| `lib/strategy-test/sessionRunner.mjs` | 16-21 |
| `lib/strategy-test/findingPromotion.mjs` | 3 (plus validation in 2) |
| `lib/strategy-test/consolidator.mjs` | 14-15 |
| `lib/strategy-test/usageCapture.mjs` | 4 |
| Run directory layout | 5 (run_state), 4 (run_usage), 14 (findings/consolidation_report), 19 (cost_events via existing) |
| Canonical stage model | 16 (session start), 19 (consolidate + aggregate), 7 (idempotent start/end) |
| Default run lifecycle — Begin | 16 |
| Default run lifecycle — During run | 17 (capture), 18 (record-usage + runChildTask) |
| Default run lifecycle — Finalize happy path | 19 |
| Finalize retry + FINALIZE_INCOMPLETE | 21 |
| Finalize conflicts (DOC / TOPIC_GROWTH) | 20 |
| Cost-report contract (usage totals, scopes, report shape extension) | 4 (canonical totals), 6 (aggregate --run-usage + md section) |
| Supersession / compatibility | 23 (docs) |
| Consolidation contract | 14-15 (merge, topic growth, related, skill.md topic map) |
| Git behavior (`preexisting_modified_files`, stage/rm scope) | 13 (helpers), 19-21 (integration) |
| Error handling (all codes, exit mapping) | 22 (CLI) + 16-21 (throwers) |
| Testing strategy | Every task has both pure and integration tests |

---

## Self-review notes

I reviewed the plan against the spec once more and confirmed:

1. **Spec coverage** — every section has at least one owning task (see table above). The BI Web content insertion in §Consolidation contract “first proof-point” is not a code task — it is the natural output of a real run with the runner, so the plan does not add a one-off migration for it.
2. **Placeholder scan** — no `TBD` / `TODO` / `fill in later` tokens in any task body; every step either includes the actual code or a quoted spec passage to copy.
3. **Type consistency** — verified:
   - `finalize_checkpoint.applied_doc_files` / `staged_doc_files` / `already_promoted` / `preexisting_modified_files` used consistently.
   - `conflict_type` values `'none' | 'DOC_CONFLICT' | 'TOPIC_GROWTH_CONFLICT'` match spec.
   - `action` values `'created' | 'updated' | 'folder_promoted'` match spec.
   - `coverage_status` and `breakdown_status` values match spec (§Cost-report contract).
   - `parse_status` values `'valid' | 'missing' | 'malformed'` match spec.

Two small deliberate deviations worth flagging to the reviewer before merging:

- The consolidator is refactored to return a **plan** (writes + deletions + report) rather than performing I/O directly. This keeps staging and the checkpoint in one place (`sessionRunner.finalizeRun`). Spec §`consolidator.mjs` says “I/O boundary for writing promoted findings into real files … returns the exact changed file paths to the session runner” — the plan implements the second half literally; the actual file write is moved one layer up to centralize atomic state transitions. This is an internal reorganization, not a contract change.
- `detectConflicts` lives in `sessionRunner.mjs` rather than `consolidator.mjs`. Spec doesn’t dictate the owning module, but the conflict decision has to read `finalize_checkpoint` (which only the runner manages), so co-locating it keeps responsibilities clean.

---

## Execution Handoff

**Plan complete and saved to `docs/superpowers/plans/2026-04-23-strategy-test-companion-runner.md`.**

Two execution options:

1. **Subagent-Driven (recommended)** — fresh subagent per task, review between tasks, fast iteration.
2. **Inline Execution** — run tasks in this session using `superpowers:executing-plans`, batch execution with checkpoints for review.

Which approach?
