# Refine UX-evidence gate — Implementation Plan (item 001)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make `--refine` mirror the main workflow's phase-0.5 UX-evidence practice so it can no longer silently strip the `figma-pending` PROVISIONAL marker while Figma is still behind the auth wall — clear the marker only on observed evidence arrival.

**Architecture:** Insert a step-0.5 UX-evidence gate into `runRefine`, after the parse-lint gate (exit 4) and before the evidence-hash no-op gate. A pure, browser-free **capture-arrival recognizer** (manifest-diff over `context/` file hashes, `/figma/i` basename family) runs first; only on no-arrival does the gate fall back to the exact phase-0.5 probe (`captureFigmaProbe` + `decidePreflight` + `FQPO_ALLOW_PROVISIONAL_UX`). `pass` re-dispatches the phase-1 Figma leg, `halt` prints the shared `HALT_UX_PREFLIGHT` block and exits 3 (nothing modified, marker retained), `provisional`/`skip` proceed with the marker retained. The commit-phase clear routes through a pure predicate `shouldClearFigmaPending({markerPresent, captureArrived})`. A single shared `DEFERRED_EVIDENCE_SENTINEL` constant is emitted verbatim by the provisional writer prompt and keyed by the recognizer.

**Tech Stack:** Node.js 22+ ESM, vitest (`vitest run`), bash. All modules pure-where-possible with I/O at the edges (repo CLAUDE.md functional-programming rules).

## Global Constraints

- **Generic, marker/schema-keyed, zero BCIN-8337 hard-coding.** Recognizer keys on the `/figma/i` basename family, the `figma_metadata_<featureId>.md` name (featureId is a parameter), and the shared `DEFERRED_EVIDENCE_SENTINEL`; the clear keys on the `figma-pending` marker kind. No feature key, plan text, or scenario count is hard-coded.
- **Exit codes stay distinct:** `3` = UX halt (parity with phase 0.5, `runPhase0_5.mjs:34`), `4` = parse-lint (`refine.mjs:576`). The UX gate must never collapse into or shadow the parse-lint exit.
- **Gate order:** strictly after the parse-lint gate, strictly before the evidence-hash no-op gate.
- **Arrival check BEFORE probe.** The deterministic manifest-diff recognizer runs first; the browser probe is attempted only on no-arrival.
- **Probe-pass re-dispatch failure is a halt, never a silent proceed** (parity with the design's no-silent-Figma-degrade invariant).
- **Nothing modified on the halt path.** The halt occurs before any disk write (before `commitRefinedPlan`), so `qa_plan_final.md`, `task.json`, and the evidence manifest are byte-identical after a halt.
- **`figma-pending` cleared by evidence arrival and nothing else** (G4) — enforced structurally by routing every clear through `shouldClearFigmaPending`.
- **One sentinel literal.** The raw string `'DEFERRED EVIDENCE'` is defined exactly once (in `uxEvidenceSentinel.mjs`); every other module references the `DEFERRED_EVIDENCE_SENTINEL` identifier — never a second literal.
- **Test runner:** `cd skills/qa-plan-orchestrator && npx vitest run <path>` for one file; `cd skills/qa-plan-orchestrator && npm test` for the whole skill suite (`package.json` → `"test": "vitest run"`). Bash tests: `bash tests/<name>.sh` from repo root.

## Resolved open questions (from the spec's "Could not resolve" section)

- **(a) Shared sentinel constant.** `export const DEFERRED_EVIDENCE_SENTINEL = 'DEFERRED EVIDENCE'` defined in the new module `skills/qa-plan-orchestrator/scripts/lib/uxEvidenceSentinel.mjs`. Imported by the writer (`promptBuilders.mjs`, provisional figma branch) and by the recognizer (`captureArrivalRecognizer.mjs`, via `contentHasDeferredSentinel`). Matched case-insensitively.
- **(b) Phase-1 Figma-only re-dispatch entry point.** Prompt-builder symbol: **`buildFigmaRecapturePrompt(featureId, runDir, task, run)`** (new export in `promptBuilders.mjs`), which reuses the private `buildPhase1Task('figma', …)` with the `figma-pending` marker filtered out so `isFigmaProvisional()` is false → the non-provisional "capture the frames" branch (`promptBuilders.mjs:310-328`). `runSingleAgent` call site: inside `defaultDispatchRecapture` in the new `refineUxGate.mjs` — `runSingleAgent(\`refine-figma-${featureId}\`, prompt, join(runDir,'context',\`figma_metadata_${featureId}.md\`), { phaseId: 'refine' })` (no `agentName`, matching phase-1 source-family dispatch, which carries none). **Critical subtlety:** the provisional `figma_metadata_<KEY>.md` already exists, so `runSingleAgent`'s `readExistingOutputIfReady` (`spawnAgents.mjs:102-110`) would short-circuit dispatch and treat the stale provisional file as the capture; `defaultDispatchRecapture` therefore archives that file OUT of `context/` (to the run-dir root, so it is neither re-hashed nor mis-read as arrival) before dispatching.

## File Structure

**Create:**
- `skills/qa-plan-orchestrator/scripts/lib/uxEvidenceSentinel.mjs` — the single `DEFERRED_EVIDENCE_SENTINEL` constant.
- `skills/qa-plan-orchestrator/scripts/lib/captureArrivalRecognizer.mjs` — pure `recognizeCaptureArrival`, `shouldClearFigmaPending`, `hasFigmaPendingMarker`, `contentHasDeferredSentinel`.
- `skills/qa-plan-orchestrator/scripts/lib/uxPreflightHalt.mjs` — pure shared `renderUxPreflightHalt` + `describeHaltReason` (extracted from `runPhase0_5.mjs`).
- `skills/qa-plan-orchestrator/scripts/lib/refineUxGate.mjs` — the I/O gate edge `runRefineUxGate` (recognizer-first, probe fallback, pass-path re-dispatch), with injectable deps for unit tests.
- Tests: `scripts/test/captureArrivalRecognizer.test.mjs`, `scripts/test/uxPreflightHalt.test.mjs`, `scripts/test/promptBuilders.figmaSentinel.test.mjs`, `scripts/test/refineUxGate.test.mjs`, and repo-root `tests/qa_plan_refine_arm_flag.sh`.

**Modify:**
- `skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs` — import the sentinel; pin it verbatim in the provisional figma branch (line 306); add `buildFigmaRecapturePrompt`.
- `skills/qa-plan-orchestrator/scripts/lib/runPhase0_5.mjs` — replace private `haltBlock`/`describeHaltReason` with `renderUxPreflightHalt` import (byte-identical output).
- `skills/qa-plan-orchestrator/scripts/lib/refine.mjs` — imports; move `loadState` above the no-op gate; insert the gate; conditional-clear rewrite (692-697).
- `skills/qa-plan-orchestrator/scripts/run.sh` — `--refine` arm accepts `--allow-provisional-ux` in any position; usage text.
- `skills/qa-plan-orchestrator/scripts/test/refine.runSmoke.test.mjs` — add the four subprocess-smoke cases (a)–(d).

---

## Task 1: Shared sentinel constant + pin it in the provisional writer prompt

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/uxEvidenceSentinel.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs` (import after line 21; rewrite line 306; new export near line 337)
- Test: `skills/qa-plan-orchestrator/scripts/test/promptBuilders.figmaSentinel.test.mjs`

**Interfaces:**
- Produces: `DEFERRED_EVIDENCE_SENTINEL` (string `'DEFERRED EVIDENCE'`); `buildFigmaRecapturePrompt(featureId, runDir, task = {}, run = {}) → string`.

- [ ] **Step 1: Create the sentinel constant module**

Create `skills/qa-plan-orchestrator/scripts/lib/uxEvidenceSentinel.mjs`:

```js
// Single source of truth for the deferred-evidence sentinel (ADR-0016 / AC-11).
// The phase-1 provisional Figma writer (promptBuilders.mjs) emits this token VERBATIM
// into figma_metadata_<featureId>.md; the --refine capture-arrival recognizer
// (captureArrivalRecognizer.mjs) keys its metadata-file exclusion on the SAME constant.
// One literal, imported by both — never a second literal that could drift.
export const DEFERRED_EVIDENCE_SENTINEL = 'DEFERRED EVIDENCE'
```

- [ ] **Step 2: Write the failing test**

Create `skills/qa-plan-orchestrator/scripts/test/promptBuilders.figmaSentinel.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildPhase1Agents, buildFigmaRecapturePrompt } from '../lib/promptBuilders.mjs'
import { DEFERRED_EVIDENCE_SENTINEL } from '../lib/uxEvidenceSentinel.mjs'

const LIB = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'lib')

describe('DEFERRED EVIDENCE sentinel (AC-11)', () => {
  it('the provisional figma prompt emits the sentinel token verbatim', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'qpo-sentinel-'))
    try {
      const agents = await buildPhase1Agents('BCIN-1', runDir, { has_supporting_artifacts: false }, {
        requested_source_families: ['figma'],
        seed_figma_url: 'https://www.figma.com/design/x/Y',
        provisional: [{ kind: 'figma-pending', created_at: '2026-01-01T00:00:00.000Z' }],
      })
      expect(agents[0].prompt).toContain(DEFERRED_EVIDENCE_SENTINEL)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('buildFigmaRecapturePrompt drops the provisional deferral and asks for a real capture', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'qpo-recapture-'))
    try {
      const prompt = buildFigmaRecapturePrompt('BCIN-1', runDir, {
        seed_figma_url: 'https://www.figma.com/design/x/Y',
        provisional: [{ kind: 'figma-pending', created_at: '2026-01-01T00:00:00.000Z' }],
      }, {})
      expect(prompt).toContain('capture the frames')
      expect(prompt).not.toContain(DEFERRED_EVIDENCE_SENTINEL)
      expect(prompt).not.toContain('PENDING')
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('the raw literal is defined once — every other module uses the identifier (no second literal)', () => {
    const sentinelSrc = readFileSync(join(LIB, 'uxEvidenceSentinel.mjs'), 'utf8')
    const promptSrc = readFileSync(join(LIB, 'promptBuilders.mjs'), 'utf8')
    expect((sentinelSrc.match(/'DEFERRED EVIDENCE'/g) || []).length).toBe(1)
    expect(promptSrc).toContain('DEFERRED_EVIDENCE_SENTINEL')
    expect(promptSrc).not.toContain("'DEFERRED EVIDENCE'")
  })
})
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `cd skills/qa-plan-orchestrator && npx vitest run scripts/test/promptBuilders.figmaSentinel.test.mjs`
Expected: FAIL — `buildFigmaRecapturePrompt` is not exported; the provisional prompt does not yet contain the sentinel.

- [ ] **Step 4: Add the import to `promptBuilders.mjs`**

After line 21 (`import { formatDuplicateCandidatesBlock, DUPLICATE_GATE_THRESHOLD } from './phaseDescriptions/phase5a.mjs'`) add:

```js
import { DEFERRED_EVIDENCE_SENTINEL } from './uxEvidenceSentinel.mjs'
```

- [ ] **Step 5: Pin the sentinel in the provisional figma branch**

In `promptBuilders.mjs`, replace the single line 306 (inside the `if (isFigmaProvisional)` block):

```js
   — The file MUST include one explicit line, visible in the output (not silent), stating that figma evidence is deferred to \`--refine\` pending an authenticated Figma session.
```

with:

```js
   — The file MUST include one explicit line, visible in the output (not silent), that begins with the exact token \`${DEFERRED_EVIDENCE_SENTINEL}\` (verbatim, uppercase) and states that figma evidence is deferred to \`--refine\` pending an authenticated Figma session. This \`${DEFERRED_EVIDENCE_SENTINEL}\` token is load-bearing: the --refine capture-arrival recognizer keys on it to tell a still-provisional metadata file apart from a real capture, so it MUST appear verbatim.
```

- [ ] **Step 6: Add `buildFigmaRecapturePrompt`**

In `promptBuilders.mjs`, immediately BEFORE `function buildPhase1Task(` (currently line 337), add:

```js
// Non-provisional phase-1 Figma capture prompt for the --refine probe-pass re-dispatch
// (ADR-0016 / open-question b). Reuses buildPhase1Task's figma branch with the
// figma-pending marker filtered out so isFigmaProvisional() is false → the real-capture
// prompt ("capture the frames"), NOT the provisional deferral. Pure (no I/O of its own).
export function buildFigmaRecapturePrompt(featureId, runDir, task = {}, run = {}) {
  const provisional = Array.isArray(task.provisional) ? task.provisional : []
  const nonProvisional = { ...task, provisional: provisional.filter((m) => m && m.kind !== 'figma-pending') }
  return buildPhase1Task('figma', featureId, runDir, Boolean(run.has_supporting_artifacts), nonProvisional)
}
```

- [ ] **Step 7: Run the tests to verify they pass**

Run: `cd skills/qa-plan-orchestrator && npx vitest run scripts/test/promptBuilders.figmaSentinel.test.mjs scripts/test/promptBuilders.figmaGestures.test.mjs`
Expected: PASS (both files — the existing figmaGestures provisional test still matches `/PENDING/` and `/--refine/`).

- [ ] **Step 8: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/uxEvidenceSentinel.mjs skills/qa-plan-orchestrator/scripts/lib/promptBuilders.mjs skills/qa-plan-orchestrator/scripts/test/promptBuilders.figmaSentinel.test.mjs
git commit -m "feat(qa-plan-orchestrator): pin DEFERRED EVIDENCE sentinel + figma recapture prompt (item 001 AC-11)"
```

---

## Task 2: Pure capture-arrival recognizer + clear predicate

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/captureArrivalRecognizer.mjs`
- Test: `skills/qa-plan-orchestrator/scripts/test/captureArrivalRecognizer.test.mjs`

**Interfaces:**
- Consumes: `DEFERRED_EVIDENCE_SENTINEL` (Task 1).
- Produces:
  - `recognizeCaptureArrival({ prevManifest, currManifest, featureId, metadataStillProvisional }) → boolean`
  - `shouldClearFigmaPending({ markerPresent, captureArrived }) → boolean`
  - `hasFigmaPendingMarker(task) → boolean`
  - `contentHasDeferredSentinel(content) → boolean`
  - Manifest shape: `{ hashes: { '<repo-relative-path>': '<sha256hex>' } }` (matches `buildEvidenceManifest`, `refine.mjs:55-61`).

- [ ] **Step 1: Write the failing test**

Create `skills/qa-plan-orchestrator/scripts/test/captureArrivalRecognizer.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import {
  recognizeCaptureArrival,
  shouldClearFigmaPending,
  hasFigmaPendingMarker,
  contentHasDeferredSentinel,
} from '../lib/captureArrivalRecognizer.mjs'

const FID = 'BCIN-1'
const M = (pairs) => ({ hashes: pairs })

describe('recognizeCaptureArrival — truth table (AC-4)', () => {
  it('new figma_capture_late_<KEY>.md → arrival', () => {
    expect(recognizeCaptureArrival({
      prevManifest: M({}),
      currManifest: M({ [`context/figma_capture_late_${FID}.md`]: 'h1' }),
      featureId: FID,
      metadataStillProvisional: true,
    })).toBe(true)
  })

  it('figma_metadata_<KEY>.md changed AND sentinel removed → arrival', () => {
    expect(recognizeCaptureArrival({
      prevManifest: M({ [`context/figma_metadata_${FID}.md`]: 'old' }),
      currManifest: M({ [`context/figma_metadata_${FID}.md`]: 'new' }),
      featureId: FID,
      metadataStillProvisional: false,
    })).toBe(true)
  })

  it('figma_metadata_<KEY>.md changed but sentinel STILL present → NOT arrival', () => {
    expect(recognizeCaptureArrival({
      prevManifest: M({ [`context/figma_metadata_${FID}.md`]: 'old' }),
      currManifest: M({ [`context/figma_metadata_${FID}.md`]: 'new' }),
      featureId: FID,
      metadataStillProvisional: true,
    })).toBe(false)
  })

  it('figma_metadata_<KEY>.md newly created carrying the sentinel → NOT arrival', () => {
    expect(recognizeCaptureArrival({
      prevManifest: M({}),
      currManifest: M({ [`context/figma_metadata_${FID}.md`]: 'new' }),
      featureId: FID,
      metadataStillProvisional: true,
    })).toBe(false)
  })

  it('changed/new non-/figma/i context file → NOT arrival', () => {
    expect(recognizeCaptureArrival({
      prevManifest: M({}),
      currManifest: M({ [`context/jira_issue_${FID}.md`]: 'h' }),
      featureId: FID,
      metadataStillProvisional: true,
    })).toBe(false)
  })

  it('no context change at all → NOT arrival', () => {
    expect(recognizeCaptureArrival({
      prevManifest: M({ [`context/jira_issue_${FID}.md`]: 'h' }),
      currManifest: M({ [`context/jira_issue_${FID}.md`]: 'h' }),
      featureId: FID,
      metadataStillProvisional: true,
    })).toBe(false)
  })

  it('ignores non-context/ diffs (e.g. coverage_spine.json)', () => {
    expect(recognizeCaptureArrival({
      prevManifest: M({}),
      currManifest: M({ 'coverage_spine.json': 'h' }),
      featureId: FID,
      metadataStillProvisional: true,
    })).toBe(false)
  })
})

describe('shouldClearFigmaPending — truth table (AC-8)', () => {
  it('both true → clear', () => {
    expect(shouldClearFigmaPending({ markerPresent: true, captureArrived: true })).toBe(true)
  })
  it('marker present, no arrival → keep', () => {
    expect(shouldClearFigmaPending({ markerPresent: true, captureArrived: false })).toBe(false)
  })
  it('no marker, arrival → keep', () => {
    expect(shouldClearFigmaPending({ markerPresent: false, captureArrived: true })).toBe(false)
  })
  it('neither → keep', () => {
    expect(shouldClearFigmaPending({ markerPresent: false, captureArrived: false })).toBe(false)
  })
})

describe('hasFigmaPendingMarker', () => {
  it('true only for a figma-pending kind', () => {
    expect(hasFigmaPendingMarker({ provisional: [{ kind: 'figma-pending' }] })).toBe(true)
    expect(hasFigmaPendingMarker({ provisional: [{ kind: 'other' }] })).toBe(false)
    expect(hasFigmaPendingMarker({})).toBe(false)
  })
})

describe('contentHasDeferredSentinel (case-insensitive)', () => {
  it('detects the sentinel token regardless of case', () => {
    expect(contentHasDeferredSentinel('… DEFERRED EVIDENCE pending …')).toBe(true)
    expect(contentHasDeferredSentinel('deferred evidence')).toBe(true)
    expect(contentHasDeferredSentinel('no token here')).toBe(false)
    expect(contentHasDeferredSentinel('')).toBe(false)
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd skills/qa-plan-orchestrator && npx vitest run scripts/test/captureArrivalRecognizer.test.mjs`
Expected: FAIL — module `../lib/captureArrivalRecognizer.mjs` does not exist.

- [ ] **Step 3: Create the recognizer module**

Create `skills/qa-plan-orchestrator/scripts/lib/captureArrivalRecognizer.mjs`:

```js
// Pure capture-arrival recognizer for the --refine UX-evidence gate (ADR-0016).
// Browser-free: decides Figma-evidence arrival from a manifest diff over context/ file
// hashes plus, for the metadata file only, a marker-presence flag the I/O edge supplies.
// No fs, no env, no browser here.
import { DEFERRED_EVIDENCE_SENTINEL } from './uxEvidenceSentinel.mjs'

const FIGMA_BASENAME_RE = /figma/i

// Pure: true when task carries a figma-pending provisional marker (the gate's skip key).
export function hasFigmaPendingMarker(task) {
  return Array.isArray(task?.provisional) && task.provisional.some((m) => m && m.kind === 'figma-pending')
}

// Pure: added-or-changed keys between two evidence manifests (adds + edits; deletes are
// irrelevant to arrival). Mirrors buildEvidenceManifest's { hashes } shape (refine.mjs).
function changedKeys(prevManifest, currManifest) {
  const prev = (prevManifest && prevManifest.hashes) || {}
  const curr = (currManifest && currManifest.hashes) || {}
  return Object.keys(curr).filter((k) => prev[k] === undefined || prev[k] !== curr[k])
}

// Pure (AC-3/AC-4): arrival is TRUE iff some new-or-changed context/ file's basename
// matches /figma/i, EXCLUDING context/figma_metadata_<featureId>.md while it is still
// provisional (metadataStillProvisional — its content still carries the deferred-evidence
// sentinel, or it is absent). The I/O edge supplies file list, hashes, and the metadata flag.
export function recognizeCaptureArrival({ prevManifest, currManifest, featureId, metadataStillProvisional }) {
  const metadataName = `figma_metadata_${featureId}.md`
  return changedKeys(prevManifest, currManifest)
    .filter((k) => k.startsWith('context/'))
    .map((k) => k.slice(k.lastIndexOf('/') + 1))
    .some((base) => {
      if (!FIGMA_BASENAME_RE.test(base)) return false
      if (base === metadataName) return !metadataStillProvisional
      return true
    })
}

// Pure (AC-8): the Clear-on-arrival contract (design G4). figma-pending is cleared only
// when it is present AND capture arrival was observed. Every clear routes through here.
export function shouldClearFigmaPending({ markerPresent, captureArrived }) {
  return Boolean(markerPresent) && Boolean(captureArrived)
}

// Pure: true when content still carries the deferred-evidence sentinel (case-insensitive) —
// the token the provisional writer emits verbatim. Keys on the ONE shared constant (AC-11).
export function contentHasDeferredSentinel(content) {
  return String(content || '').toUpperCase().includes(DEFERRED_EVIDENCE_SENTINEL.toUpperCase())
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `cd skills/qa-plan-orchestrator && npx vitest run scripts/test/captureArrivalRecognizer.test.mjs`
Expected: PASS (all 14 assertions).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/captureArrivalRecognizer.mjs skills/qa-plan-orchestrator/scripts/test/captureArrivalRecognizer.test.mjs
git commit -m "feat(qa-plan-orchestrator): pure capture-arrival recognizer + clear predicate (item 001 AC-3/4/8)"
```

---

## Task 3: Extract the shared HALT_UX_PREFLIGHT renderer

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/uxPreflightHalt.mjs`
- Modify: `skills/qa-plan-orchestrator/scripts/lib/runPhase0_5.mjs` (import line ~8; call site line 33; delete private `describeHaltReason` 54-64 and `haltBlock` 66-76)
- Test: `skills/qa-plan-orchestrator/scripts/test/uxPreflightHalt.test.mjs`

**Interfaces:**
- Produces:
  - `describeHaltReason(probe, failure) → string` (verbatim move)
  - `renderUxPreflightHalt({ phaseId, figmaUrl, probe, failure, extraLines = [] }) → string`

- [ ] **Step 1: Write the failing test**

Create `skills/qa-plan-orchestrator/scripts/test/uxPreflightHalt.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { renderUxPreflightHalt, describeHaltReason } from '../lib/uxPreflightHalt.mjs'

describe('renderUxPreflightHalt (AC-12)', () => {
  const figmaUrl = 'https://www.figma.com/design/x/Y'

  it('phase0_5 output is byte-identical to the pre-extraction haltBlock for a capture failure', () => {
    const out = renderUxPreflightHalt({ phaseId: 'phase0_5', figmaUrl, probe: null, failure: 'cdp-unreachable: test' })
    expect(out).toBe([
      'HALT_UX_PREFLIGHT',
      'PHASE: phase0_5',
      `FIGMA_URL: ${figmaUrl}`,
      'REASON: the design was never reached — cdp-unreachable: test. Neither a connected authenticated Chrome'
        + ' (claude-in-chrome MCP) nor a CDP-attached login (playwright-cli) could be verified.',
      'NEXT_ACTION: log into Figma in a reused/CDP Chrome (see',
      '  skills/qa-plan-orchestrator/references/ux-evidence-preflight.md), then re-run with --resume;',
      '  OR re-run with --allow-provisional-ux to finalize a PROVISIONAL plan.',
    ].join('\n'))
  })

  it('refine adds PHASE: refine and appends the extra remediation line(s)', () => {
    const out = renderUxPreflightHalt({
      phaseId: 'refine', figmaUrl, probe: null, failure: 'cdp-unreachable: test',
      extraLines: ['EXPECTED_CAPTURE: land a context/ file matching /figma/i'],
    })
    expect(out).toContain('PHASE: refine')
    expect(out.endsWith('EXPECTED_CAPTURE: land a context/ file matching /figma/i')).toBe(true)
  })

  it('describeHaltReason distinguishes login-wall, capture-failure, and neither', () => {
    expect(describeHaltReason({ pathname: '/login' }, null)).toMatch(/login wall/)
    expect(describeHaltReason(null, 'cdp-unreachable: x')).toMatch(/never reached — cdp-unreachable/)
    expect(describeHaltReason(null, null)).toMatch(/a login wall was detected/)
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd skills/qa-plan-orchestrator && npx vitest run scripts/test/uxPreflightHalt.test.mjs`
Expected: FAIL — module `../lib/uxPreflightHalt.mjs` does not exist.

- [ ] **Step 3: Create the shared renderer module**

Create `skills/qa-plan-orchestrator/scripts/lib/uxPreflightHalt.mjs`:

```js
// Shared pure renderer for the HALT_UX_PREFLIGHT block (AC-12). Extracted verbatim from
// runPhase0_5.mjs so phase 0.5 and the --refine UX gate produce byte-identical shared
// lines; parameterized by phase id and an optional extra-remediation line.

// The REASON line distinguishes a genuine login wall (the probe reached a Figma page but
// showed unauthenticated markers) from a capture failure (the probe never reached a page).
export function describeHaltReason(probe, failure) {
  if (probe) {
    return 'a connected/CDP-attached Chrome reached the design but it showed unauthenticated markers (a login wall).'
  }
  if (failure) {
    return `the design was never reached — ${failure}. Neither a connected authenticated Chrome`
      + ' (claude-in-chrome MCP) nor a CDP-attached login (playwright-cli) could be verified.'
  }
  return 'neither a connected authenticated Chrome (claude-in-chrome MCP) nor a CDP-attached'
    + ' login (playwright-cli) reached the design; a login wall was detected.'
}

export function renderUxPreflightHalt({ phaseId, figmaUrl, probe, failure, extraLines = [] }) {
  return [
    'HALT_UX_PREFLIGHT',
    `PHASE: ${phaseId}`,
    `FIGMA_URL: ${figmaUrl}`,
    `REASON: ${describeHaltReason(probe, failure)}`,
    'NEXT_ACTION: log into Figma in a reused/CDP Chrome (see',
    '  skills/qa-plan-orchestrator/references/ux-evidence-preflight.md), then re-run with --resume;',
    '  OR re-run with --allow-provisional-ux to finalize a PROVISIONAL plan.',
    ...extraLines,
  ].join('\n')
}
```

- [ ] **Step 4: Rewire `runPhase0_5.mjs` to use the shared renderer**

In `runPhase0_5.mjs`, add after line 8 (`import { captureFigmaProbe } from './figmaCapture.mjs'`):

```js
import { renderUxPreflightHalt } from './uxPreflightHalt.mjs'
```

Replace the halt call site (line 33) `console.log(haltBlock(figmaUrl, probe, failure))` with:

```js
    console.log(renderUxPreflightHalt({ phaseId: 'phase0_5', figmaUrl, probe, failure }))
```

Delete the now-dead private helpers — the entire `describeHaltReason` function (lines 54-64, including its leading comment block at 48-53) and the entire `haltBlock` function (lines 66-76). The file ends after `runPhase0_5`'s closing brace (line 46).

- [ ] **Step 5: Run the tests to verify they pass**

Run: `cd skills/qa-plan-orchestrator && npx vitest run scripts/test/uxPreflightHalt.test.mjs scripts/test/runPhase0_5.smoke.test.mjs`
Expected: PASS (the phase0_5 subprocess smoke still sees `HALT_UX_PREFLIGHT`, `cdp-unreachable`, and NOT `a login wall was detected`).

- [ ] **Step 6: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/uxPreflightHalt.mjs skills/qa-plan-orchestrator/scripts/lib/runPhase0_5.mjs skills/qa-plan-orchestrator/scripts/test/uxPreflightHalt.test.mjs
git commit -m "refactor(qa-plan-orchestrator): extract shared HALT_UX_PREFLIGHT renderer (item 001 AC-12)"
```

---

## Task 4: The UX-evidence gate edge module

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/lib/refineUxGate.mjs`
- Test: `skills/qa-plan-orchestrator/scripts/test/refineUxGate.test.mjs`

**Interfaces:**
- Consumes: `recognizeCaptureArrival`, `hasFigmaPendingMarker`, `contentHasDeferredSentinel` (Task 2); `renderUxPreflightHalt` (Task 3); `buildFigmaRecapturePrompt` (Task 1); `captureFigmaProbe` (`figmaCapture.mjs`), `decidePreflight` (`uxPreflight.mjs`), `runSingleAgent` + `OrchestratorSpawnSignal` (`spawnAgents.mjs`), `fileExists` (`lib/json-io.mjs`), `nowCompactTimestamp` (`workflowState.mjs`).
- Produces:
  - `runRefineUxGate({ featureId, runDir, task, run, prevManifest, currManifest }, deps = {}) → Promise<{ action: 'proceed'|'halt', captureArrived: boolean, haltText?: string }>`
  - Injectable `deps`: `{ probeFn, decideFn, dispatchRecapture, metadataStillProvisionalFn, allowProvisional }`.

- [ ] **Step 1: Write the failing test**

Create `skills/qa-plan-orchestrator/scripts/test/refineUxGate.test.mjs`:

```js
import { describe, it, expect } from 'vitest'
import { runRefineUxGate } from '../lib/refineUxGate.mjs'
import { OrchestratorSpawnSignal } from '../lib/spawnAgents.mjs'

const FID = 'BCIN-1'
const withMarker = { seed_figma_url: 'https://www.figma.com/design/x/Y', provisional: [{ kind: 'figma-pending' }] }
const noFigmaDiff = { prevManifest: { hashes: {} }, currManifest: { hashes: { [`context/jira_issue_${FID}.md`]: 'h' } } }

// deps that make the probe leg deterministic (no real CDP / dispatch)
const baseDeps = {
  probeFn: async () => ({ probe: null, failure: 'cdp-unreachable: test' }),
  metadataStillProvisionalFn: async () => true,
}

describe('runRefineUxGate', () => {
  it('AC-2: skips (proceed, no probe) when there is no figma-pending marker', async () => {
    let probed = false
    const res = await runRefineUxGate(
      { featureId: FID, runDir: '/x', task: { seed_figma_url: 'u' }, run: {}, ...noFigmaDiff },
      { ...baseDeps, probeFn: async () => { probed = true; return { probe: null, failure: 'x' } } },
    )
    expect(res).toEqual({ action: 'proceed', captureArrived: false })
    expect(probed).toBe(false)
  })

  it('arrival-before-probe: recognizer arrival → proceed(captureArrived), probe never called', async () => {
    let probed = false
    const res = await runRefineUxGate(
      {
        featureId: FID, runDir: '/x', task: withMarker, run: {},
        prevManifest: { hashes: {} },
        currManifest: { hashes: { [`context/figma_capture_late_${FID}.md`]: 'h1' } },
      },
      { ...baseDeps, probeFn: async () => { probed = true; return { probe: null, failure: 'x' } } },
    )
    expect(res).toEqual({ action: 'proceed', captureArrived: true })
    expect(probed).toBe(false)
  })

  it('AC-6: no arrival + probe unreachable + no flag → halt(exit-3 text)', async () => {
    const res = await runRefineUxGate(
      { featureId: FID, runDir: '/x', task: withMarker, run: {}, ...noFigmaDiff },
      { ...baseDeps, decideFn: () => ({ action: 'halt', marker: 'HALT_UX_PREFLIGHT' }), allowProvisional: false },
    )
    expect(res.action).toBe('halt')
    expect(res.captureArrived).toBe(false)
    expect(res.haltText).toContain('HALT_UX_PREFLIGHT')
    expect(res.haltText).toContain('PHASE: refine')
    expect(res.haltText).toContain('EXPECTED_CAPTURE')
  })

  it('AC-7: no arrival + provisional flag → proceed, marker retained (captureArrived false)', async () => {
    const res = await runRefineUxGate(
      { featureId: FID, runDir: '/x', task: withMarker, run: {}, ...noFigmaDiff },
      { ...baseDeps, decideFn: () => ({ action: 'provisional', marker: null }), allowProvisional: true },
    )
    expect(res).toEqual({ action: 'proceed', captureArrived: false })
  })

  it('AC-5: pass → re-dispatch propagates OrchestratorSpawnSignal (SPAWN_MANIFEST)', async () => {
    await expect(runRefineUxGate(
      { featureId: FID, runDir: '/x', task: withMarker, run: {}, ...noFigmaDiff },
      {
        ...baseDeps,
        decideFn: () => ({ action: 'pass', marker: null }),
        dispatchRecapture: async () => { throw new OrchestratorSpawnSignal('/x/.orch-refine-figma-manifest.json') },
      },
    )).rejects.toBeInstanceOf(OrchestratorSpawnSignal)
  })

  it('AC-5: pass → capture that leaves the sentinel present → halt (capture-failed), never a proceed', async () => {
    const res = await runRefineUxGate(
      { featureId: FID, runDir: '/x', task: withMarker, run: {}, ...noFigmaDiff },
      {
        ...baseDeps,
        decideFn: () => ({ action: 'pass', marker: null }),
        dispatchRecapture: async () => {}, // returns (non-orchestrator bridge) without a real capture
        metadataStillProvisionalFn: async () => true, // still provisional after dispatch
      },
    )
    expect(res.action).toBe('halt')
    expect(res.captureArrived).toBe(false)
    expect(res.haltText).toContain('capture-failed')
  })

  it('AC-5: pass → capture that removes the sentinel → proceed(captureArrived)', async () => {
    let call = 0
    const res = await runRefineUxGate(
      { featureId: FID, runDir: '/x', task: withMarker, run: {}, ...noFigmaDiff },
      {
        ...baseDeps,
        decideFn: () => ({ action: 'pass', marker: null }),
        dispatchRecapture: async () => {},
        metadataStillProvisionalFn: async () => (call++ === 0), // true for recognizer, false after dispatch
      },
    )
    expect(res).toEqual({ action: 'proceed', captureArrived: true })
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd skills/qa-plan-orchestrator && npx vitest run scripts/test/refineUxGate.test.mjs`
Expected: FAIL — module `../lib/refineUxGate.mjs` does not exist.

- [ ] **Step 3: Create the gate edge module**

Create `skills/qa-plan-orchestrator/scripts/lib/refineUxGate.mjs`:

```js
// The --refine step-0.5 UX-evidence gate (ADR-0016). Mirrors runPhase0_5's browser leg,
// but a pure capture-arrival recognizer runs FIRST (arrival-before-probe): an operator's
// own-Chrome capture that already landed as a context/ file satisfies the gate without a
// live CDP session. Only on no-arrival does it fall back to captureFigmaProbe +
// decidePreflight. Never silently degrades: a probe that passes but whose re-dispatched
// capture leg then fails is a halt, never a proceed.
import { readFile, rename } from 'node:fs/promises'
import { join } from 'node:path'
import { fileExists } from '../../../../lib/json-io.mjs'
import { nowCompactTimestamp } from './workflowState.mjs'
import { captureFigmaProbe } from './figmaCapture.mjs'
import { decidePreflight } from './uxPreflight.mjs'
import { renderUxPreflightHalt } from './uxPreflightHalt.mjs'
import { recognizeCaptureArrival, hasFigmaPendingMarker, contentHasDeferredSentinel } from './captureArrivalRecognizer.mjs'
import { runSingleAgent } from './spawnAgents.mjs'
import { buildFigmaRecapturePrompt } from './promptBuilders.mjs'

// Names the expected context/ capture pattern so a misnamed capture is self-diagnosable
// (origin §10 / AC-6).
const EXPECTED_CAPTURE_LINE = 'EXPECTED_CAPTURE: land a file under context/ whose basename matches /figma/i'
  + ' (e.g. figma_capture_late_<KEY>.md), or re-run the authenticated capture so'
  + ' figma_metadata_<KEY>.md is rewritten with the DEFERRED EVIDENCE sentinel removed.'

// I/O: true when context/figma_metadata_<featureId>.md is absent OR still carries the
// deferred-evidence sentinel (i.e. NOT a real, sentinel-free capture). Supplies the
// recognizer's metadataStillProvisional flag and the pass-path capture-failure check.
async function figmaMetadataStillProvisional(runDir, featureId) {
  const path = join(runDir, 'context', `figma_metadata_${featureId}.md`)
  try {
    return contentHasDeferredSentinel(await readFile(path, 'utf8'))
  } catch (err) {
    if (err && err.code === 'ENOENT') return true
    throw err
  }
}

// I/O: re-dispatch the phase-1 Figma evidence leg (non-provisional capture prompt). The
// provisional figma_metadata_<featureId>.md already exists, so runSingleAgent's readiness
// check (readExistingOutputIfReady) would short-circuit dispatch and treat the stale
// provisional file as the capture — archive it OUT of context/ first (to the run-dir root,
// so it is neither re-hashed nor mis-read as arrival) to force a real dispatch. Under
// SPAWN_BRIDGE=orchestrator runSingleAgent throws OrchestratorSpawnSignal (relayed by
// runRefine's main guard as SPAWN_MANIFEST); control returns here only after --resume.
async function defaultDispatchRecapture({ featureId, runDir, task, run }) {
  const figmaOutputPath = join(runDir, 'context', `figma_metadata_${featureId}.md`)
  if (await fileExists(figmaOutputPath)) {
    await rename(figmaOutputPath, join(runDir, `figma_metadata_pre-recapture_${nowCompactTimestamp()}.md`))
  }
  const prompt = buildFigmaRecapturePrompt(featureId, runDir, task, run)
  await runSingleAgent(`refine-figma-${featureId}`, prompt, figmaOutputPath, { phaseId: 'refine' })
}

// Edge (I/O, injectable deps for unit tests). Returns
//   { action: 'proceed', captureArrived } | { action: 'halt', captureArrived: false, haltText }
// runRefine relays a 'halt' as console.log(haltText) + process.exit(3), and threads
// captureArrived into the commit-phase shouldClearFigmaPending call.
export async function runRefineUxGate({ featureId, runDir, task, run, prevManifest, currManifest }, deps = {}) {
  const {
    probeFn = captureFigmaProbe,
    decideFn = decidePreflight,
    dispatchRecapture = defaultDispatchRecapture,
    metadataStillProvisionalFn = figmaMetadataStillProvisional,
    allowProvisional = process.env.FQPO_ALLOW_PROVISIONAL_UX === 'true',
  } = deps

  // AC-2: skip entirely when there is no figma-pending marker.
  if (!hasFigmaPendingMarker(task)) return { action: 'proceed', captureArrived: false }

  // Arrival-before-probe: pure recognizer over the manifest diff (no browser).
  const metadataStillProvisional = await metadataStillProvisionalFn(runDir, featureId)
  if (recognizeCaptureArrival({ prevManifest, currManifest, featureId, metadataStillProvisional })) {
    return { action: 'proceed', captureArrived: true }
  }

  // No arrival → the phase-0.5 browser leg.
  const figmaUrl = String(task.seed_figma_url || '').trim()
  const { probe, failure } = await probeFn(figmaUrl, runDir)
  const decision = decideFn({ figmaUrl, probe, allowProvisional })

  if (decision.action === 'pass') {
    // Re-dispatch the phase-1 Figma leg. Under orchestrator this throws
    // OrchestratorSpawnSignal (relayed as SPAWN_MANIFEST) and never returns here; on
    // --resume the recognizer above will have already seen the sentinel-free rewrite. If
    // dispatchRecapture DOES return (non-orchestrator bridge) and the capture did not land
    // (metadata still provisional), that is a capture failure → halt, never a proceed.
    await dispatchRecapture({ featureId, runDir, task, run })
    if (await metadataStillProvisionalFn(runDir, featureId)) {
      return {
        action: 'halt',
        captureArrived: false,
        haltText: renderUxPreflightHalt({
          phaseId: 'refine',
          figmaUrl,
          probe: null,
          failure: 'capture-failed: the re-dispatched Figma capture did not produce a sentinel-free figma_metadata file',
          extraLines: [EXPECTED_CAPTURE_LINE],
        }),
      }
    }
    return { action: 'proceed', captureArrived: true }
  }

  if (decision.action === 'provisional' || decision.action === 'skip') {
    return { action: 'proceed', captureArrived: false }
  }

  // halt (the default no-arrival, unreachable, no-flag outcome)
  return {
    action: 'halt',
    captureArrived: false,
    haltText: renderUxPreflightHalt({ phaseId: 'refine', figmaUrl, probe, failure, extraLines: [EXPECTED_CAPTURE_LINE] }),
  }
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `cd skills/qa-plan-orchestrator && npx vitest run scripts/test/refineUxGate.test.mjs`
Expected: PASS (7 assertions covering skip, arrival, halt, provisional, pass-dispatch, pass-capture-fail, pass-success).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/refineUxGate.mjs skills/qa-plan-orchestrator/scripts/test/refineUxGate.test.mjs
git commit -m "feat(qa-plan-orchestrator): refine UX-evidence gate edge (recognizer-first, probe fallback) (item 001 AC-5/6)"
```

---

## Task 5: Wire the gate into `runRefine` + conditional marker clear

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/refine.mjs` (imports after line 17; move `loadState` + insert gate at 586-597; conditional-clear rewrite 692-697)
- Test: `skills/qa-plan-orchestrator/scripts/test/refine.runSmoke.test.mjs` (add four subprocess smokes)

**Interfaces:**
- Consumes: `runRefineUxGate` (Task 4); `shouldClearFigmaPending`, `hasFigmaPendingMarker` (Task 2).
- Produces: unchanged `runRefine(featureId, runDir)` signature; new exit-3 UX-halt path.

- [ ] **Step 1: Write the failing subprocess smokes**

In `skills/qa-plan-orchestrator/scripts/test/refine.runSmoke.test.mjs`, append these four describe blocks at the end of the file (after the existing spine-stale block, line 300). They import nothing new — reuse the existing top-of-file imports (`spawnSync`, `createHash`, `mkdtempSync`, `mkdirSync`, `writeFileSync`, `readFileSync`, `readdirSync`, `rmSync`, `existsSync`, `join`, `resolve`, `tmpdir`, `REFINE_BIN`, `hashOf`, `BASELINE_PLAN`). Use a distinct feature id per block so nothing collides.

```js
// ---------------------------------------------------------------------------
// Item 001 (ADR-0016): the UX-evidence gate — four concrete subprocess smokes.
// FQPO_CDP_URL points at a closed port so the probe deterministically resolves to
// cdp-unreachable (same technique as runPhase0_5.smoke.test.mjs) — no live browser.
// ---------------------------------------------------------------------------
const CLOSED_CDP = 'http://127.0.0.1:19222'

describe('runRefine — UX gate smoke (a): hard halt (AC-13)', () => {
  let runDir
  const FID = 'BCIN-9401'
  afterEach(() => { if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined } })

  it('marker + no arrival + probe unreachable + no flag → exit 3, plan untouched, marker retained', () => {
    runDir = mkdtempSync(join(tmpdir(), 'qpo-refine-gate-a-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'context', `jira_issue_${FID}.md`), '# Jira Issue\n\nsummary')
    writeFileSync(join(runDir, 'qa_plan_final.md'), BASELINE_PLAN)
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({
      feature_id: FID,
      seed_figma_url: 'https://www.figma.com/design/x/Y',
      provisional: [{ kind: 'figma-pending', created_at: '2026-01-01T00:00:00.000Z' }],
    }, null, 2))
    // No refine_evidence_manifest.json → prevManifest {} → jira counts as changed evidence,
    // but the gate (before the no-op gate) halts first because no /figma/i file arrived.

    const result = spawnSync(process.execPath, [REFINE_BIN, FID, runDir], {
      encoding: 'utf8',
      env: { ...process.env, SPAWN_BRIDGE: 'orchestrator', FQPO_CDP_URL: CLOSED_CDP },
    })

    expect(result.status).toBe(3)
    expect(`${result.stdout}${result.stderr}`).toMatch(/HALT_UX_PREFLIGHT/)
    expect(readFileSync(join(runDir, 'qa_plan_final.md'), 'utf8')).toBe(BASELINE_PLAN)
    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(task.provisional.some((m) => m.kind === 'figma-pending')).toBe(true)
  })
})

describe('runRefine — UX gate smoke (b): provisional proceed (AC-14)', () => {
  let runDir
  const FID = 'BCIN-9402'
  const BANNER = '> **PROVISIONAL — UX evidence pending.** Figma access failed at preflight; resolve with `--refine` once evidence arrives.'
  const BASELINE_WITH_BANNER = [BANNER, '', ...BASELINE_PLAN.split('\n')].join('\n')
  afterEach(() => { if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined } })

  it('marker + unreachable + --allow-provisional-ux + changed non-figma evidence → REFINE_APPLIED, marker retained, banner preserved', () => {
    runDir = mkdtempSync(join(tmpdir(), 'qpo-refine-gate-b-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'context', `jira_issue_${FID}.md`), '# Jira Issue\n\noperator supplement')
    writeFileSync(join(runDir, 'qa_plan_final.md'), BASELINE_WITH_BANNER)
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({
      feature_id: FID,
      seed_figma_url: 'https://www.figma.com/design/x/Y',
      provisional: [{ kind: 'figma-pending', created_at: '2026-01-01T00:00:00.000Z' }],
    }, null, 2))
    writeFileSync(join(runDir, 'refine_dispositions.json'), JSON.stringify({
      dispositions: [
        { scenario_title: '<P1> Existing scenario A', disposition: 'no-change', reason: 'unchanged' },
        { scenario_title: '<P2> Existing scenario B', disposition: 'no-change', reason: 'unchanged' },
      ],
    }, null, 2))

    const result = spawnSync(process.execPath, [REFINE_BIN, FID, runDir], {
      encoding: 'utf8',
      env: { ...process.env, SPAWN_BRIDGE: 'orchestrator', FQPO_CDP_URL: CLOSED_CDP, FQPO_ALLOW_PROVISIONAL_UX: 'true' },
    })

    expect(result.status, `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`).toBe(0)
    expect(result.stdout).toMatch(/REFINE_APPLIED/)
    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(task.provisional.some((m) => m.kind === 'figma-pending')).toBe(true)
    expect(readFileSync(join(runDir, 'qa_plan_final.md'), 'utf8')).toContain('PROVISIONAL — UX evidence pending')
  })
})

describe('runRefine — UX gate smoke (c): arrival clears (AC-15)', () => {
  let runDir
  const FID = 'BCIN-9403'
  afterEach(() => { if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined } })

  it('marker + a recognizer-conformant /figma/i capture in context/ → REFINE_APPLIED, marker cleared', () => {
    runDir = mkdtempSync(join(tmpdir(), 'qpo-refine-gate-c-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    const jira = '# Jira Issue\n\nsummary'
    writeFileSync(join(runDir, 'context', `jira_issue_${FID}.md`), jira)
    // A late Figma capture (basename matches /figma/i, distinct from the metadata file).
    writeFileSync(join(runDir, 'context', `figma_capture_late_${FID}.md`), 'late figma capture body')
    writeFileSync(join(runDir, 'qa_plan_final.md'), BASELINE_PLAN)
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({
      feature_id: FID,
      seed_figma_url: 'https://www.figma.com/design/x/Y',
      provisional: [{ kind: 'figma-pending', created_at: '2026-01-01T00:00:00.000Z' }],
    }, null, 2))
    // prevManifest knows only the jira file → the figma capture is new /figma/i evidence.
    writeFileSync(join(runDir, 'refine_evidence_manifest.json'),
      JSON.stringify({ hashes: { [`context/jira_issue_${FID}.md`]: hashOf(jira) } }, null, 2))
    writeFileSync(join(runDir, 'refine_dispositions.json'), JSON.stringify({
      dispositions: [
        { scenario_title: '<P1> Existing scenario A', disposition: 'no-change', reason: 'unchanged' },
        { scenario_title: '<P2> Existing scenario B', disposition: 'no-change', reason: 'unchanged' },
      ],
    }, null, 2))

    const result = spawnSync(process.execPath, [REFINE_BIN, FID, runDir], {
      encoding: 'utf8',
      env: { ...process.env, SPAWN_BRIDGE: 'orchestrator', FQPO_CDP_URL: CLOSED_CDP },
    })

    expect(result.status, `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`).toBe(0)
    expect(result.stdout).toMatch(/REFINE_APPLIED/)
    // Arrival satisfied WITHOUT a probe — the closed CDP port was never contacted.
    expect(`${result.stdout}${result.stderr}`).not.toMatch(/\[figmaCapture\]/)
    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(task.provisional).toEqual([])
  })
})

describe('runRefine — UX gate smoke (d): no marker skips (AC-16)', () => {
  let runDir
  const FID = 'BCIN-9404'
  afterEach(() => { if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined } })

  it('no figma-pending marker → gate skipped (no probe), refine applies as before', () => {
    runDir = mkdtempSync(join(tmpdir(), 'qpo-refine-gate-d-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'context', `jira_issue_${FID}.md`), '# Jira Issue\n\nsummary')
    writeFileSync(join(runDir, 'qa_plan_final.md'), BASELINE_PLAN)
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: FID }, null, 2))
    writeFileSync(join(runDir, 'refine_dispositions.json'), JSON.stringify({
      dispositions: [
        { scenario_title: '<P1> Existing scenario A', disposition: 'no-change', reason: 'unchanged' },
        { scenario_title: '<P2> Existing scenario B', disposition: 'no-change', reason: 'unchanged' },
      ],
    }, null, 2))

    const result = spawnSync(process.execPath, [REFINE_BIN, FID, runDir], {
      encoding: 'utf8',
      env: { ...process.env, SPAWN_BRIDGE: 'orchestrator', FQPO_CDP_URL: CLOSED_CDP },
    })

    expect(result.status, `stdout:\n${result.stdout}\nstderr:\n${result.stderr}`).toBe(0)
    expect(result.stdout).toMatch(/REFINE_APPLIED/)
    expect(`${result.stdout}${result.stderr}`).not.toMatch(/HALT_UX_PREFLIGHT/)
    expect(`${result.stdout}${result.stderr}`).not.toMatch(/\[figmaCapture\]/) // probe never attempted
    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect((task.provisional || []).some((m) => m.kind === 'figma-pending')).toBe(false)
  })
})
```

- [ ] **Step 2: Run the smokes to verify they fail**

Run: `cd skills/qa-plan-orchestrator && npx vitest run scripts/test/refine.runSmoke.test.mjs`
Expected: FAIL — smoke (a) exits 0 (dispatches/applies) instead of 3; the gate is not wired yet. (Smokes b/c/d may already pass by coincidence; (a) is the definitive RED.)

- [ ] **Step 3: Add the gate imports to `refine.mjs`**

In `refine.mjs`, after line 17 (`import { validateSpineShape } from './runPhase2_5.mjs'`) add:

```js
import { runRefineUxGate } from './refineUxGate.mjs'
import { shouldClearFigmaPending, hasFigmaPendingMarker } from './captureArrivalRecognizer.mjs'
```

- [ ] **Step 4: Move `loadState` above the no-op gate and insert the gate**

In `runRefine`, replace the block at lines 586-596 (from `const manifestPath` through the `const state = await loadState(...)` line, inclusive of the two-line comment at 594-595):

```js
  const manifestPath = join(runDir, 'refine_evidence_manifest.json')
  const prevManifest = (await readJson(manifestPath, null)) || { hashes: {} }
  const currManifest = await buildRefineEvidenceManifest(runDir)
  if (isRefineNoop(prevManifest, currManifest)) {
    console.log(`REFINE_NOOP: evidence hash set unchanged since the last refine/finalization for ${featureId}; baseline untouched`)
    return
  }

  // Loaded once, reused for the spine-resolve prompt below AND the provisional-marker
  // clear in the commit phase further down (task.json does not change in between).
  const state = await loadState(featureId, runDir)
```

with:

```js
  const manifestPath = join(runDir, 'refine_evidence_manifest.json')
  const prevManifest = (await readJson(manifestPath, null)) || { hashes: {} }
  const currManifest = await buildRefineEvidenceManifest(runDir)

  // Loaded once, reused by the UX-evidence gate below, the spine-resolve prompt, and the
  // provisional-marker clear in the commit phase (task.json does not change in between).
  // Moved ABOVE the no-op gate (ADR-0016 / AC-1): the step-0.5 UX gate needs task.provisional
  // + seed_figma_url and MUST run before the no-op gate so a marker+unreachable case halts
  // even on a no-op evidence set. loadState is a pure snapshot read (defaults a missing
  // run.json) — the move is side-effect-free.
  const state = await loadState(featureId, runDir)

  // Step 0.5 (ADR-0016): UX-evidence gate — strictly after parse-lint (exit 4), strictly
  // before the evidence-hash no-op gate. A pure capture-arrival recognizer satisfies the
  // gate when real Figma evidence has landed; otherwise it reuses the phase-0.5 practice
  // (captureFigmaProbe + decidePreflight + FQPO_ALLOW_PROVISIONAL_UX). 'halt' exits 3 with
  // nothing modified and the marker retained; 'proceed' carries captureArrived to the clear.
  // A pass-path re-dispatch throws OrchestratorSpawnSignal (relayed as SPAWN_MANIFEST).
  const gate = await runRefineUxGate({
    featureId, runDir, task: state.task, run: state.run, prevManifest, currManifest,
  })
  if (gate.action === 'halt') {
    console.log(gate.haltText)
    process.exit(3)
    return
  }
  const captureArrived = gate.captureArrived

  if (isRefineNoop(prevManifest, currManifest)) {
    console.log(`REFINE_NOOP: evidence hash set unchanged since the last refine/finalization for ${featureId}; baseline untouched`)
    return
  }
```

- [ ] **Step 5: Rewrite the unconditional clear (lines 692-697) into the arrival-gated clear**

Replace:

```js
  // Clear any figma-pending provisional marker unconditionally: a successful refine
  // (past the no-op gate) means evidence changed and was actioned, so a leftover
  // figma-pending flag is stale regardless of whether THIS evidence was the figma
  // capture — clearMatchingProvisional is a no-op when the marker is absent.
  state.task = clearMatchingProvisional(state.task, ['figma-pending'])
  await saveState(state)
```

with:

```js
  // Clear-on-arrival contract (ADR-0016 / G4): the figma-pending marker is cleared ONLY
  // when it is present AND capture arrival was observed by the step-0.5 gate (recognizer
  // or a successful pass-path re-dispatch). An operator supplement alone passes the no-op
  // gate while Figma is still unreachable, so an unconditional clear would drop the
  // PROVISIONAL banner with no evidence behind it. Every clear routes through
  // shouldClearFigmaPending, making G4 structural rather than a comment.
  if (shouldClearFigmaPending({ markerPresent: hasFigmaPendingMarker(state.task), captureArrived })) {
    state.task = clearMatchingProvisional(state.task, ['figma-pending'])
  }
  await saveState(state)
```

- [ ] **Step 6: Run the smokes + adjacent refine tests to verify they pass**

Run: `cd skills/qa-plan-orchestrator && npx vitest run scripts/test/refine.runSmoke.test.mjs scripts/test/refine.runNoop.test.mjs scripts/test/refine.apply.test.mjs`
Expected: PASS. Smoke (a) now exits 3 with `HALT_UX_PREFLIGHT`; (b) proceeds with the marker retained + banner preserved; (c) clears the marker via recognizer arrival; (d) skips the gate; the existing add+merge apply smoke and the no-op smoke still pass (the no-op task has no marker so the gate skips, and `loadState`'s missing-`run.json` default keeps REFINE_NOOP green).

- [ ] **Step 7: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/refine.mjs skills/qa-plan-orchestrator/scripts/test/refine.runSmoke.test.mjs
git commit -m "feat(qa-plan-orchestrator): wire refine UX gate + arrival-gated marker clear (item 001 AC-1/2/7/9/13-16)"
```

---

## Task 6: `run.sh` `--refine` arm accepts `--allow-provisional-ux`

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/run.sh` (usage text lines 28-30; the `--refine` arm lines 45-61)
- Test: `tests/qa_plan_refine_arm_flag.sh` (repo root)

**Interfaces:**
- Produces: the `--refine` arm exports `FQPO_ALLOW_PROVISIONAL_UX=true` when the flag is present (any position relative to the issue key) and still resolves the issue key.

- [ ] **Step 1: Write the failing bash test**

Create `tests/qa_plan_refine_arm_flag.sh`:

```bash
#!/usr/bin/env bash
set -Eeuo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RUN_SH="${REPO_ROOT}/skills/qa-plan-orchestrator/scripts/run.sh"

TMP="$(mktemp -d)"
trap 'rm -rf "${TMP}"' EXIT

# Stub `node`: the --refine arm's only node call is refine.mjs. Record the flag env + args.
cat > "${TMP}/node" <<'STUB'
#!/usr/bin/env bash
printf 'ALLOW=%s\n' "${FQPO_ALLOW_PROVISIONAL_UX:-unset}"
printf 'ARGS=%s\n' "$*"
STUB
chmod +x "${TMP}/node"

run_case() { PATH="${TMP}:${PATH}" FQPO_RUN_DIR="${TMP}/rundir" bash "${RUN_SH}" "$@"; }
fail() { printf 'FAIL: %s\n' "$1" >&2; exit 1; }

out1="$(run_case --refine BCIN-1234 --allow-provisional-ux)"
printf '%s\n' "${out1}" | grep -q 'ALLOW=true' || fail 'flag-after-key did not export FQPO_ALLOW_PROVISIONAL_UX'
printf '%s\n' "${out1}" | grep -q 'ARGS=.*BCIN-1234' || fail 'flag-after-key did not resolve the issue key'

out2="$(run_case --refine --allow-provisional-ux BCIN-1234)"
printf '%s\n' "${out2}" | grep -q 'ALLOW=true' || fail 'flag-before-key did not export FQPO_ALLOW_PROVISIONAL_UX'
printf '%s\n' "${out2}" | grep -q 'ARGS=.*BCIN-1234' || fail 'flag-before-key did not resolve the issue key'

out3="$(run_case --refine BCIN-1234)"
printf '%s\n' "${out3}" | grep -q 'ALLOW=unset' || fail 'no-flag case leaked FQPO_ALLOW_PROVISIONAL_UX'
printf '%s\n' "${out3}" | grep -q 'ARGS=.*BCIN-1234' || fail 'no-flag case did not resolve the issue key'

printf 'PASS: refine --allow-provisional-ux arm wiring (3 cases)\n'
```

- [ ] **Step 2: Run the bash test to verify it fails**

Run: `bash tests/qa_plan_refine_arm_flag.sh`
Expected: FAIL — the current arm treats `--allow-provisional-ux` as `${2}` (so the flag-before-key case resolves the wrong key) and never exports the env var.

- [ ] **Step 3: Rewrite the `--refine` arm**

In `run.sh`, replace the arm (lines 45-61):

```bash
if [[ "${1:-}" == "--refine" ]]; then
  REFINE_KEY="${2:-}"
  if [[ -z "${REFINE_KEY}" ]]; then printf 'Error: --refine requires an ISSUE_KEY\n\n' >&2; usage >&2; exit 1; fi
  REFINE_DIR="${FQPO_RUN_DIR:-$(run_dir "${REFINE_KEY}")}"
  # Bracket the capture with set +e/-e (mirrors run_phase()'s own convention below):
  # under `set -Eeuo pipefail`, `out=$(cmd); rc=$?` trips errexit on the ASSIGNMENT
  # itself when cmd exits non-zero, so bash never reaches `rc=$?` or the `printf` —
  # HALT_REFINE_PARSE / REFINE_DISPOSITIONS_INVALID / REFINE_APPLY_* would all exit
  # non-zero with zero output. Always print the captured output before exiting.
  set +e
  out=$(node "${SCRIPT_DIR}/lib/refine.mjs" "${REFINE_KEY}" "${REFINE_DIR}" 2>&1)
  rc=$?
  set -e
  printf '%s\n' "${out}"
  if printf '%s\n' "${out}" | grep -q '^SPAWN_MANIFEST:'; then exit 0; fi
  exit ${rc}
fi
```

with:

```bash
if [[ "${1:-}" == "--refine" ]]; then
  shift  # drop --refine; scan the rest for the issue key + optional flags (any order)
  REFINE_KEY=""
  while [[ $# -gt 0 ]]; do
    case "${1}" in
      --allow-provisional-ux) export FQPO_ALLOW_PROVISIONAL_UX="true" ;;
      --*) printf 'Unknown option: %s\n\n' "${1}" >&2; usage >&2; exit 1 ;;
      *) if [[ -z "${REFINE_KEY}" ]]; then REFINE_KEY="${1}"; fi ;;
    esac
    shift
  done
  if [[ -z "${REFINE_KEY}" ]]; then printf 'Error: --refine requires an ISSUE_KEY\n\n' >&2; usage >&2; exit 1; fi
  REFINE_DIR="${FQPO_RUN_DIR:-$(run_dir "${REFINE_KEY}")}"
  # Bracket the capture with set +e/-e (mirrors run_phase()'s own convention below):
  # under `set -Eeuo pipefail`, `out=$(cmd); rc=$?` trips errexit on the ASSIGNMENT
  # itself when cmd exits non-zero, so bash never reaches `rc=$?` or the `printf` —
  # HALT_REFINE_PARSE / HALT_UX_PREFLIGHT / REFINE_DISPOSITIONS_INVALID / REFINE_APPLY_*
  # would all exit non-zero with zero output. Always print the captured output first.
  set +e
  out=$(node "${SCRIPT_DIR}/lib/refine.mjs" "${REFINE_KEY}" "${REFINE_DIR}" 2>&1)
  rc=$?
  set -e
  printf '%s\n' "${out}"
  if printf '%s\n' "${out}" | grep -q '^SPAWN_MANIFEST:'; then exit 0; fi
  exit ${rc}
fi
```

- [ ] **Step 4: Update the usage text**

In `run.sh`, replace the `--refine` usage block (lines 28-30):

```bash
Usage: bash skills/qa-plan-orchestrator/scripts/run.sh --refine <ISSUE_KEY>

  --refine <ISSUE_KEY>   Diff the hand-edited qa_plan_final.md against new evidence and merge (idempotent).
```

with:

```bash
Usage: bash skills/qa-plan-orchestrator/scripts/run.sh --refine <ISSUE_KEY> [--allow-provisional-ux]

  --refine <ISSUE_KEY>   Diff the hand-edited qa_plan_final.md against new evidence and merge (idempotent).
  --allow-provisional-ux Proceed past the refine UX-evidence gate when Figma is still unreachable (marker retained).
```

- [ ] **Step 5: Run the bash test to verify it passes**

Run: `bash tests/qa_plan_refine_arm_flag.sh`
Expected: `PASS: refine --allow-provisional-ux arm wiring (3 cases)`

- [ ] **Step 6: Commit**

```bash
git add skills/qa-plan-orchestrator/scripts/run.sh tests/qa_plan_refine_arm_flag.sh
git commit -m "feat(qa-plan-orchestrator): --refine arm accepts --allow-provisional-ux (item 001 AC-10)"
```

---

## Task 7: Full-suite regression

**Files:** none (verification only)

- [ ] **Step 1: Run the entire qa-plan-orchestrator vitest suite**

Run: `cd skills/qa-plan-orchestrator && npm test`
Expected: PASS — all existing `refine.*.test.mjs`, `refine.runSmoke.test.mjs`, `runPhase0_5.smoke.test.mjs`, `uxPreflight.test.mjs`, `promptBuilders.figmaGestures.test.mjs`, `finalPlanHeader.test.mjs`, plus the new `captureArrivalRecognizer.test.mjs`, `uxPreflightHalt.test.mjs`, `promptBuilders.figmaSentinel.test.mjs`, `refineUxGate.test.mjs`. Exit-code semantics stay distinct (3 = UX halt, 4 = parse-lint).

- [ ] **Step 2: Run the bash test suite for this skill's arm wiring**

Run: `bash tests/qa_plan_refine_arm_flag.sh`
Expected: `PASS: refine --allow-provisional-ux arm wiring (3 cases)`

- [ ] **Step 3: Confirm no stray `DEFERRED EVIDENCE` literal drifted in**

Run: `cd skills/qa-plan-orchestrator && grep -rn "'DEFERRED EVIDENCE'" scripts/lib | grep -v uxEvidenceSentinel.mjs`
Expected: no output (the raw literal is defined only in `uxEvidenceSentinel.mjs`; every other module uses the identifier).

- [ ] **Step 4: Commit (if any incidental fixups were needed)**

```bash
git add -A
git commit -m "test(qa-plan-orchestrator): full-suite green for refine UX-evidence gate (item 001 AC-17)" || echo "nothing to commit"
```

---

## Self-Review (spec coverage map)

| AC | Where implemented / verified |
| --- | --- |
| AC-1 gate order | Task 5 Step 4 (gate after parse-lint, before no-op); smoke (a) Task 5 Step 1; existing HALT_REFINE_PARSE smoke (unchanged) proves parse-lint still wins |
| AC-2 skip on no marker | `hasFigmaPendingMarker` early return (Task 4 Step 3); smoke (d) Task 5 Step 1 |
| AC-3 recognizer signature | `recognizeCaptureArrival` pure, edge supplies `metadataStillProvisional` (Task 2 Step 3) |
| AC-4 recognizer truth table | `captureArrivalRecognizer.test.mjs` (Task 2 Step 1) |
| AC-5 pass re-dispatch / no silent degrade | `runRefineUxGate` pass branch + `defaultDispatchRecapture` (Task 4 Step 3); tests Task 4 Step 1 |
| AC-6 halt renderer + expected-pattern line | `EXPECTED_CAPTURE_LINE` + `renderUxPreflightHalt({phaseId:'refine',…})` (Task 4 Step 3) |
| AC-7 provisional flag proceeds retained | `runRefineUxGate` provisional branch (Task 4); smoke (b) Task 5 Step 1 |
| AC-8 `shouldClearFigmaPending` truth table | `captureArrivalRecognizer.test.mjs` (Task 2 Step 1) |
| AC-9 marker survives non-arrival commit | conditional clear (Task 5 Step 5); smoke (b) asserts marker retained + banner |
| AC-10 CLI flag parity | Task 6; `tests/qa_plan_refine_arm_flag.sh` |
| AC-11 one shared sentinel | `uxEvidenceSentinel.mjs` (Task 1); `promptBuilders.figmaSentinel.test.mjs` incl. no-second-literal scan |
| AC-12 single halt renderer | `uxPreflightHalt.mjs` (Task 3); byte-identical phase0_5 assertion |
| AC-13 smoke (a) hard halt | Task 5 Step 1 |
| AC-14 smoke (b) provisional proceed | Task 5 Step 1 |
| AC-15 smoke (c) arrival clears | Task 5 Step 1 (reworked from the retained add+merge apply smoke's conforming supplement) |
| AC-16 smoke (d) no marker skips | Task 5 Step 1 |
| AC-17 full suite green | Task 7 |

**Judgment call flagged (spec §"Could not resolve" / open-question b + AC-5):** the spec pins the pass-path re-dispatch output to `figma_metadata_<KEY>.md` with the sentinel removed. Because that provisional file already exists, `runSingleAgent`'s `readExistingOutputIfReady` (`spawnAgents.mjs:102-110`) would short-circuit dispatch and mis-treat the stale file as the capture. This plan resolves that by having `defaultDispatchRecapture` archive the provisional metadata file OUT of `context/` (to the run-dir root, so it is neither re-hashed nor mis-read as `/figma/i` arrival) before dispatching — a mechanism the spec did not spell out. The pass path also cannot reach a real `pass` decision in a hermetic subprocess (no live CDP), so AC-5 is covered by in-process unit tests with injected deps (Task 4) rather than a fifth subprocess smoke; the four required subprocess smokes (a)–(d) all exercise non-pass paths that are deterministic under a closed `FQPO_CDP_URL`.
