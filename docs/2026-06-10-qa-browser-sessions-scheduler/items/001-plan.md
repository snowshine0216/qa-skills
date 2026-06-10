# qa-browser-test Phase 1 — Plan C (sessions + scheduler + executor wiring + live capability adapter) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Wire the already-merged Plan-A detection core and Plan-B parallel-safety primitives into the live `qa-browser-test` path so the skill can run up to 5 concurrent per-lane sessions on one shared dashboard `/edit` (race-free, fenced recovery) and detect product defects at runtime via a C3 error channel + simple C2 probes — headlined by a pure live-capability adapter that turns real `playwright-cli` `page.on` events into the `ErrorSignal` shape.

**Architecture:** Pure functions everywhere except thin I/O edges. The capture adapter, the per-lane session derivation, the scheduler selection, the Stage-5.5 preflight decision logic, and the redaction/persistence helpers are all pure (input → transform → output). The only I/O touched is at `runStage.mjs` command wiring (env reads, command builders) and the existing `productDefectStore` read edge. Everything new is flag-gated (`QA_BROWSER_LANES`, `QA_BROWSER_C3`, `QA_BROWSER_PARALLEL`) so default serial / no-C3 runs are byte-identical.

**Tech Stack:** Node 22+ ESM (`.nvmrc`=22; host node may be 20 — every test command sources nvm first), vitest 3.x, `playwright-cli` (structured `run-code`/`page.on` path), Plan-B primitives (`commitLock`/`unitContainer`/`laneRecovery`/`findingId`), `skills/ci-batch-report/scripts/sliding-semaphore.mjs`.

---

## House rules (apply to EVERY task)

- **Pure functions:** `const` by default, never mutate args, spread/`map`/`filter`/`reduce` — no `push`/`splice`. New modules < 200 lines. I/O only at edges (`runStage.mjs`, `productDefectStore.mjs`).
- **TDD:** write the red test → run it → confirm it fails → write the minimal implementation → run it → confirm green → commit. Never write impl before a failing test.
- **Tests NOT colocated:** tests live in `skills/qa-browser-test/scripts/test/*.test.mjs` mirroring source. Cross-skill `lib/strategy-test` tests (none needed in this plan — all Plan C changes are inside qa-browser-test) would go in `lib/strategy-test/tests/`.
- **Node sourcing — prefix EVERY test command with this** (host node is 20, repo minimum is 22):
  ```bash
  export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh" && nvm use
  ```
  Then run the single-file invocation `npx vitest run <relative-path-from-repo-root>` from the repo root `/Users/xuyin/Documents/Repository/qa-skills`. The repo's full suite is `npm run test:vitest` (= `vitest run`).
- **Plan-B primitives are CONSUMED, not modified:** `laneRecovery.mjs`, `unitContainer.mjs`, `commitLock.mjs`, `findingId.mjs`. Do not edit them. `commitLock` is non-reentrant → pass `{ locked: true }` to anything appended/reconciled while the lock is held. Do not re-key `finding_id` (already wired into `syncFindings`/`finalizeRun`).
- **Adapter source of truth = structured `page.on` via `run-code`, NOT CLI text-parsing.** `ts` is stamped from capture-order index. `requestfailed → status: null` (never `0`). Network `level` inferred from `status>=400`/`requestfailed`; success/info network events are filtered, NOT emitted as error signals.

---

## File map (what each touched/created file is responsible for)

| File | Create/Modify | Responsibility |
|---|---|---|
| `skills/qa-browser-test/scripts/lib/captureAdapter.mjs` | **Create** | Pure: parse the double-encoded structured capture JSON; map `page.on` events → `ErrorSignal[]`; Amendment-A status reconciliation; capability-probe decision. <200 lines. |
| `skills/qa-browser-test/scripts/lib/defectFingerprint.mjs` | Modify | Add Amendment-B `authToken`/`token` query-param REDACTION; add pure `redactEvidenceObject` (nit #3). |
| `skills/qa-browser-test/scripts/lib/errorChannel.mjs` | Modify | Add pure `serializeDedupedSignal` (nit #5 — `channels` Set → Array). |
| `skills/qa-browser-test/scripts/lib/productDefectStore.mjs` | Modify | `readDefects` resilient to one corrupt JSONL line (nit #4). |
| `skills/qa-browser-test/scripts/lib/sessionName.mjs` | Modify | Add pure `deriveLaneSessionName(runDir, k)` and `laneSessionNames(runDir, n)`. |
| `skills/qa-browser-test/scripts/lib/subObjectV1.mjs` | Modify | `isScenarioUnblocked` gains a 5th arg `opts.dropChapterOrdering` to skip the chapter-asc branch while keeping prerequisites. |
| `skills/qa-browser-test/scripts/lib/scenarioRunner.mjs` | Modify | `selectNextUnblockedScenario` passthrough of `dropChapterOrdering`; `buildScenarioManifest` per-lane session + attempt dir; `buildScenarioPrompt` C3/C2 blocks under flag. |
| `skills/qa-browser-test/scripts/lib/laneScheduler.mjs` | **Create** | Pure: round-robin lane assignment + `runWithSlidingWindow` dispatch-task builder. <120 lines. |
| `skills/qa-browser-test/scripts/lib/lanePreflight.mjs` | **Create** | Pure: Stage-5.5 preflight command builders + `decidePreflightOutcome` (N-editor / Save-As fallback). <140 lines. |
| `skills/qa-browser-test/scripts/lib/screenshotAuditor.mjs` | Modify | `auditScreenshots(runDir, currentUnit, opts)` skips repo-root sweep when `opts.parallel`. |
| `skills/qa-browser-test/scripts/lib/executorProbes.mjs` | **Create** | Pure: render the C3 read-loop block + C2 probe block strings. <120 lines. |
| `skills/qa-browser-test/SKILL.md` | Modify | Update the `:324` "STRICT CONTRACT: sequential" disclaimer to describe the flag-gated parallel contract. |

Test files (one per source file with logic) under `skills/qa-browser-test/scripts/test/`:
`captureAdapter.test.mjs`, `captureAdapterFixture.test.mjs` (Amendment-A real-fixture collapse), `defectFingerprint.test.mjs` (extend), `errorChannel.test.mjs` (extend), `productDefectStore.test.mjs` (extend), `sessionName.test.mjs` (extend), `subObjectV1.test.mjs` (extend), `scenarioRunnerGate.test.mjs` (rewrite chapter-gate expectations), `laneScheduler.test.mjs`, `lanePreflight.test.mjs`, `screenshotAuditor.test.mjs` (extend), `executorProbes.test.mjs`, `scenarioRunner.test.mjs` (extend for prompt wiring).

**Sequencing rationale (matches spec groups A→E, recommended order):** the live adapter (Group A) is first — it is the headline and fully testable against the committed real fixture; it has zero dependencies on later tasks. Group B nits are independent pure edits and can land in any order; they are sequenced second so the persistence/redaction path is correct before the executor wiring (Group D) references it. Group C (sessions/scheduler) depends only on Plan-B primitives. Group D (executor prompt) depends on the C3 logic existing. Group E (SKILL.md + suite) is last. This order keeps every task independently shippable.

---

## AMENDMENT-A DECISION (recorded once, applied in Task 3)

**Chosen option: (b) — drop the console "Failed to load resource …" resource-error duplicates and trust the network channel.**

**Why:** The verdict (Q2) calls (b) "cleaner". The structured capture proves every HTTP failure that produces a console "Failed to load resource …" line *also* produces a `requestfinished`/`requestfailed` network event carrying the authoritative numeric `status` (404, 500) or `null` (refused). Parsing `status of (\d{3})` out of English prose (option a) is locale/wording-fragile and re-introduces text-parsing — the exact trap the verdict told us to avoid. Dropping the console resource-error echo and trusting `request.url()` + `resp.status()` gives a single authoritative signal per request with no regex on prose. User-authored console echoes (`request failed: /api/missing returned 404`) are **not** "Failed to load resource …" lines — they key off the page URL and stay distinct, exactly as the verdict requires.

**Verifiable bar (Task 4):** replaying the committed fixture through `normalizeCapture` → `dedupeSignals` collapses the **3 HTTP-failure requests** to their canonical `req:` keys (the refused `:1/dead:na`, the `404 /api/missing`, the `500 /api/boom`) — the verdict's "collapsed keys = 3", vs the naive adapter's 1. NOTE (validated against the real fixture before writing this plan): there is **also a 4th `req:` key** — `req:http://127.0.0.1:8791:na` — produced by the three *user-authored* console echoes (`request failed: … returned 404/500`) whose console `url` is the **page** URL with `status:null`. The verdict (Q2) explicitly says these "key off the page URL … so they remain distinct signals — correct and expected." So Task 4 asserts the 3 cross-channel-collapsed failure keys by membership AND asserts the total `req:` key count is **4** (3 failures + 1 page-echo). Do NOT "fix" the adapter to fold the page echo into the request keys — that would be wrong per the verdict.

---

## Task 1: Capture adapter — parse + console/network event mapping (no Amendment-A yet)

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/captureAdapter.mjs`
- Test: `skills/qa-browser-test/scripts/test/captureAdapter.test.mjs`

- [ ] **Step 1: Write the failing test**

Create `skills/qa-browser-test/scripts/test/captureAdapter.test.mjs`:

```javascript
// skills/qa-browser-test/scripts/test/captureAdapter.test.mjs
import { describe, it, expect } from 'vitest'
import { parseStructuredCapture, normalizeCapture } from '../lib/captureAdapter.mjs'

describe('parseStructuredCapture', () => {
  it('parses a double-encoded JSON string (playwright-cli --raw run-code output)', () => {
    const doubleEncoded = JSON.stringify(JSON.stringify({ consoleEvents: [], networkEvents: [] }))
    const parsed = parseStructuredCapture(doubleEncoded)
    expect(parsed).toEqual({ consoleEvents: [], networkEvents: [] })
  })

  it('parses a single-encoded object passed straight through', () => {
    const obj = { consoleEvents: [], networkEvents: [] }
    expect(parseStructuredCapture(JSON.stringify(obj))).toEqual(obj)
  })

  it('throws a contextual error on non-JSON', () => {
    expect(() => parseStructuredCapture('not json {')).toThrow(/parseStructuredCapture/)
  })
})

describe('normalizeCapture — per-event mapping', () => {
  it('maps a pageerror to a console error with empty url and null status', () => {
    const cap = { consoleEvents: [{ kind: 'pageerror', type: 'error', text: 'Error: boom', name: 'Error' }], networkEvents: [] }
    const [sig] = normalizeCapture(cap)
    expect(sig).toMatchObject({ channel: 'console', level: 'error', url: '', status: null, message: 'Error: boom' })
    expect(sig.ts).toBe(0)
  })

  it('maps a console error/warning to its type as level, location url, null status', () => {
    const cap = {
      consoleEvents: [
        { kind: 'console', type: 'error', text: 'js err', url: 'http://h/', lineNumber: 4 },
        { kind: 'console', type: 'warning', text: 'deprecation', url: 'http://h/', lineNumber: 6 },
      ],
      networkEvents: [],
    }
    const out = normalizeCapture(cap)
    expect(out[0]).toMatchObject({ channel: 'console', level: 'error', url: 'http://h/', status: null, message: 'js err' })
    expect(out[1]).toMatchObject({ channel: 'console', level: 'warning', url: 'http://h/', status: null, message: 'deprecation' })
  })

  it('maps network requestfinished status>=400 to a network error signal with numeric status', () => {
    const cap = { consoleEvents: [], networkEvents: [{ kind: 'requestfinished', method: 'GET', url: 'http://h/api/missing', status: 404, statusText: 'Not Found' }] }
    const [sig] = normalizeCapture(cap)
    expect(sig).toMatchObject({ channel: 'network', level: 'error', url: 'http://h/api/missing', status: 404 })
  })

  it('does NOT emit a signal for a successful (status<400) network request', () => {
    const cap = { consoleEvents: [], networkEvents: [{ kind: 'requestfinished', method: 'GET', url: 'http://h/', status: 200, statusText: 'OK' }] }
    expect(normalizeCapture(cap)).toEqual([])
  })

  it('maps requestfailed (connection refused) to status:null (never 0), level error, failure message', () => {
    const cap = { consoleEvents: [], networkEvents: [{ kind: 'requestfailed', method: 'GET', url: 'http://h:1/dead', status: null, failure: 'net::ERR_UNSAFE_PORT' }] }
    const [sig] = normalizeCapture(cap)
    expect(sig).toMatchObject({ channel: 'network', level: 'error', url: 'http://h:1/dead', status: null, message: 'net::ERR_UNSAFE_PORT' })
    expect(sig.status).not.toBe(0)
  })

  it('stamps ts from capture order across both channels (console first, then network)', () => {
    const cap = {
      consoleEvents: [{ kind: 'console', type: 'error', text: 'a', url: 'http://h/', lineNumber: 1 }],
      networkEvents: [{ kind: 'requestfinished', method: 'GET', url: 'http://h/api', status: 500, statusText: 'x' }],
    }
    const out = normalizeCapture(cap)
    expect(out.map((s) => s.ts)).toEqual([0, 1])
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run:
```bash
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh" && nvm use && npx vitest run skills/qa-browser-test/scripts/test/captureAdapter.test.mjs
```
Expected: FAIL — `Failed to resolve import "../lib/captureAdapter.mjs"` / "normalizeCapture is not a function".

- [ ] **Step 3: Write the minimal implementation**

Create `skills/qa-browser-test/scripts/lib/captureAdapter.mjs`:

```javascript
// skills/qa-browser-test/scripts/lib/captureAdapter.mjs
// Pure live-capability adapter. Maps the structured playwright-cli page.on capture
// ({ consoleEvents[], networkEvents[] }) into the ErrorSignal shape consumed by the
// C3 detection logic (see errorSignal.mjs). No I/O.
//
// Source of truth = structured run-code / page.on path, NOT CLI text-parsing:
//   - ts is stamped from capture-order index (deterministic).
//   - requestfailed -> status: null (never 0).
//   - network level inferred from status>=400 / requestfailed; success/info filtered.
//   - console "Failed to load resource ..." resource-error echoes are dropped
//     (Amendment A, option b: trust the network channel) — applied in Task 3.

// Pure: tolerate the playwright-cli `--raw run-code` double-encoding. The fixture is a
// JSON *string* whose payload is itself JSON. Parse once; if the result is still a
// string, parse again. Single-encoded input passes straight through.
export function parseStructuredCapture(raw) {
  try {
    const once = typeof raw === 'string' ? JSON.parse(raw) : raw
    return typeof once === 'string' ? JSON.parse(once) : once
  } catch (err) {
    throw new Error(`parseStructuredCapture: not valid (double-encoded) JSON: ${err.message}`)
  }
}

// Pure: console event -> ErrorSignal. pageerror has no url/location.
function consoleSignal(ev, ts) {
  if (ev.kind === 'pageerror') {
    return { channel: 'console', level: 'error', url: '', status: null, message: ev.text ?? '', ts }
  }
  return {
    channel: 'console',
    level: ev.type === 'warning' ? 'warning' : 'error',
    url: ev.url ?? '',
    status: null,
    message: ev.text ?? '',
    ts,
  }
}

// Pure: network event -> ErrorSignal | null. Only failures are emitted as signals.
// requestfailed -> status:null, level error. requestfinished status>=400 -> level error.
// status<400 -> null (success/info network noise is filtered, not defected).
function networkSignal(ev, ts) {
  if (ev.kind === 'requestfailed') {
    return { channel: 'network', level: 'error', url: ev.url ?? '', status: null, message: ev.failure ?? '', ts }
  }
  const status = typeof ev.status === 'number' ? ev.status : null
  if (status != null && status >= 400) {
    return { channel: 'network', level: 'error', url: ev.url ?? '', status, message: ev.statusText ?? `HTTP ${status}`, ts }
  }
  return null
}

// Pure: normalize a parsed capture into ErrorSignal[]. ts is the global capture-order
// index: console events first (0..c-1), then network events (c..c+n-1). Deterministic.
export function normalizeCapture(capture, _opts = {}) {
  const consoleEvents = capture?.consoleEvents ?? []
  const networkEvents = capture?.networkEvents ?? []
  const consoleSignals = consoleEvents.map((ev, i) => consoleSignal(ev, i))
  const base = consoleEvents.length
  const networkSignals = networkEvents
    .map((ev, i) => networkSignal(ev, base + i))
    .filter((s) => s !== null)
  return [...consoleSignals, ...networkSignals]
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run:
```bash
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh" && nvm use && npx vitest run skills/qa-browser-test/scripts/test/captureAdapter.test.mjs
```
Expected: PASS (all 9 cases).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/captureAdapter.mjs skills/qa-browser-test/scripts/test/captureAdapter.test.mjs
git commit -m "feat(qa-browser-test): capture adapter — parse + page.on event mapping (Plan C A1)"
```

---

## Task 2: Capability probe — version pin + C3-disable decision (Amendment A.5 / spec criterion 5)

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/captureAdapter.mjs`
- Test: `skills/qa-browser-test/scripts/test/captureAdapter.test.mjs` (extend)

- [ ] **Step 1: Write the failing test (append to the existing describe blocks)**

Append to `skills/qa-browser-test/scripts/test/captureAdapter.test.mjs`:

```javascript
import { decideCaptureCapability } from '../lib/captureAdapter.mjs'

describe('decideCaptureCapability', () => {
  it('enables C3 when both console and network channels are available', () => {
    const out = decideCaptureCapability({ cliVersion: '1.52.0', channels: { console: true, network: true } })
    expect(out).toEqual({ c3Enabled: true, cliVersion: '1.52.0', channels: { console: true, network: true }, reason: null })
  })

  it('disables C3 and reports when a channel is missing (never silent)', () => {
    const out = decideCaptureCapability({ cliVersion: '1.40.0', channels: { console: true, network: false } })
    expect(out.c3Enabled).toBe(false)
    expect(out.reason).toMatch(/network/)
  })

  it('disables C3 when the cli version is unknown', () => {
    const out = decideCaptureCapability({ cliVersion: null, channels: { console: true, network: true } })
    expect(out.c3Enabled).toBe(false)
    expect(out.reason).toMatch(/version/)
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run:
```bash
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh" && nvm use && npx vitest run skills/qa-browser-test/scripts/test/captureAdapter.test.mjs
```
Expected: FAIL — "decideCaptureCapability is not a function".

- [ ] **Step 3: Write the minimal implementation (append to `captureAdapter.mjs`)**

Append to `skills/qa-browser-test/scripts/lib/captureAdapter.mjs`:

```javascript
// Pure: decide whether C3 can run. Records the CLI version into run.json (caller's job)
// and disables C3 — never silently — when a required channel or the version is absent.
// (§6.4 / §8: "CLI lacks console/network -> C3 disabled; reported.")
export function decideCaptureCapability({ cliVersion, channels }) {
  const ch = channels ?? {}
  if (!cliVersion) {
    return { c3Enabled: false, cliVersion: cliVersion ?? null, channels: ch, reason: 'playwright-cli version unknown — C3 disabled' }
  }
  const missing = ['console', 'network'].filter((k) => !ch[k])
  if (missing.length > 0) {
    return { c3Enabled: false, cliVersion, channels: ch, reason: `capture channel(s) unavailable: ${missing.join(', ')} — C3 disabled` }
  }
  return { c3Enabled: true, cliVersion, channels: ch, reason: null }
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run:
```bash
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh" && nvm use && npx vitest run skills/qa-browser-test/scripts/test/captureAdapter.test.mjs
```
Expected: PASS (12 cases).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/captureAdapter.mjs skills/qa-browser-test/scripts/test/captureAdapter.test.mjs
git commit -m "feat(qa-browser-test): capability probe — version pin + C3-disable decision (Plan C A5)"
```

---

## Task 3: Amendment A — drop console resource-error echoes (cross-channel collapse)

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/captureAdapter.mjs`
- Test: `skills/qa-browser-test/scripts/test/captureAdapter.test.mjs` (extend)

- [ ] **Step 1: Write the failing test (append)**

Append to `skills/qa-browser-test/scripts/test/captureAdapter.test.mjs`:

```javascript
describe('normalizeCapture — Amendment A (drop console resource-error echoes)', () => {
  it('drops a console "Failed to load resource ..." echo so the network signal is authoritative', () => {
    const cap = {
      consoleEvents: [
        { kind: 'console', type: 'error', text: 'Failed to load resource: the server responded with a status of 404 (Not Found)', url: 'http://h/api/missing', lineNumber: 0 },
      ],
      networkEvents: [
        { kind: 'requestfinished', method: 'GET', url: 'http://h/api/missing', status: 404, statusText: 'Not Found' },
      ],
    }
    const out = normalizeCapture(cap)
    expect(out).toHaveLength(1)
    expect(out[0]).toMatchObject({ channel: 'network', status: 404, url: 'http://h/api/missing' })
  })

  it('keeps a user-authored console echo (not a "Failed to load resource" line) as distinct', () => {
    const cap = {
      consoleEvents: [
        { kind: 'console', type: 'error', text: 'request failed: /api/missing returned 404', url: 'http://h/', lineNumber: 8 },
      ],
      networkEvents: [
        { kind: 'requestfinished', method: 'GET', url: 'http://h/api/missing', status: 404, statusText: 'Not Found' },
      ],
    }
    const out = normalizeCapture(cap)
    expect(out).toHaveLength(2)
    expect(out.some((s) => s.channel === 'console' && s.message.includes('request failed'))).toBe(true)
  })

  it('drops a "Failed to load resource: net::..." refused echo too', () => {
    const cap = {
      consoleEvents: [
        { kind: 'console', type: 'error', text: 'Failed to load resource: net::ERR_UNSAFE_PORT', url: 'http://h:1/dead', lineNumber: 0 },
      ],
      networkEvents: [
        { kind: 'requestfailed', method: 'GET', url: 'http://h:1/dead', status: null, failure: 'net::ERR_UNSAFE_PORT' },
      ],
    }
    const out = normalizeCapture(cap)
    expect(out).toHaveLength(1)
    expect(out[0].channel).toBe('network')
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run:
```bash
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh" && nvm use && npx vitest run skills/qa-browser-test/scripts/test/captureAdapter.test.mjs
```
Expected: FAIL — the two "drops" cases get length 2 / 2 instead of 1 / 1 (the echo is not yet dropped).

- [ ] **Step 3: Write the minimal implementation**

In `skills/qa-browser-test/scripts/lib/captureAdapter.mjs`, add the predicate above `normalizeCapture` and a filter inside `normalizeCapture`.

Add this predicate after `consoleSignal`:

```javascript
// Pure: a console "Failed to load resource ..." line is a redundant echo of a network
// event (Amendment A, option b). Drop it and trust the network channel, which carries
// the authoritative numeric status (or null for refused). Matches Chromium's exact prose.
function isResourceLoadEcho(ev) {
  return ev.kind === 'console' && /^Failed to load resource:/i.test(ev.text ?? '')
}
```

Then change `normalizeCapture`'s console mapping to filter — replace:

```javascript
  const consoleSignals = consoleEvents.map((ev, i) => consoleSignal(ev, i))
```

with:

```javascript
  const consoleSignals = consoleEvents
    .map((ev, i) => (isResourceLoadEcho(ev) ? null : consoleSignal(ev, i)))
    .filter((s) => s !== null)
```

(The `ts` index still advances over the dropped echoes — capture order is preserved; only the signal is suppressed.)

- [ ] **Step 4: Run the test to verify it passes**

Run:
```bash
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh" && nvm use && npx vitest run skills/qa-browser-test/scripts/test/captureAdapter.test.mjs
```
Expected: PASS (15 cases).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/captureAdapter.mjs skills/qa-browser-test/scripts/test/captureAdapter.test.mjs
git commit -m "feat(qa-browser-test): Amendment A — drop console resource-error echoes (Plan C A4)"
```

---

## Task 4: Real-fixture golden test — 3 collapsed keys via normalize → dedupeSignals (the Amendment-A bar)

**Files:**
- Create: `skills/qa-browser-test/scripts/test/captureAdapterFixture.test.mjs`
- (No source change — this is the spec's verifiable bar against the committed real trace.)

- [ ] **Step 1: Write the failing test**

Create `skills/qa-browser-test/scripts/test/captureAdapterFixture.test.mjs`:

```javascript
// skills/qa-browser-test/scripts/test/captureAdapterFixture.test.mjs
// The Amendment-A "verifiable bar": replay the committed REAL playwright-cli trace
// through normalizeCapture -> dedupeSignals and assert the CORRECTED collapse
// (3 request-keyed signals, not the naive 1). Fixture is a JSON *string* (double-encoded).
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import { parseStructuredCapture, normalizeCapture } from '../lib/captureAdapter.mjs'
import { dedupeSignals } from '../lib/errorChannel.mjs'
import { signalKey } from '../lib/errorSignal.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const FIXTURE = resolve(
  HERE,
  '../../../../docs/2026-06-10-qa-browser-defect-detection/verification/fixtures/structured-capture.json',
)

describe('captureAdapter against the committed real-trace fixture', () => {
  const raw = readFileSync(FIXTURE, 'utf8')
  const capture = parseStructuredCapture(raw)
  const signals = normalizeCapture(capture)

  it('parses the double-encoded fixture into console+network arrays', () => {
    expect(Array.isArray(capture.consoleEvents)).toBe(true)
    expect(Array.isArray(capture.networkEvents)).toBe(true)
    expect(capture.consoleEvents.length).toBe(9)
    expect(capture.networkEvents.length).toBe(4)
  })

  it('produces 9 signals: 6 console (2 JS msgs + 3 user echoes + 1 pageerror) + 3 network failures', () => {
    // Dropped by Amendment A: the three "Failed to load resource" echoes (consoleEvents had 9,
    // 3 are resource echoes -> 6 console signals survive). Filtered: the 200 success network event.
    expect(signals).toHaveLength(9)
    const networkSigs = signals.filter((s) => s.channel === 'network')
    expect(networkSigs).toHaveLength(3)
    expect(networkSigs.map((s) => s.status)).toEqual(expect.arrayContaining([404, 500, null]))
    // No console signal carries the "Failed to load resource" prose (echoes dropped).
    expect(signals.some((s) => /Failed to load resource/i.test(s.message))).toBe(false)
    // No network signal for the 200 success.
    expect(networkSigs.some((s) => s.status === 200)).toBe(false)
  })

  it('CORRECTED cross-channel collapse: the 3 HTTP-failure requests collapse to their req: keys (not the naive 1)', () => {
    const deduped = dedupeSignals(signals)
    const reqKeys = deduped.map(signalKey).filter((k) => k.startsWith('req:'))
    // The three request FAILURES collapse cross-channel to exactly these keys
    // (the verdict's "collapsed keys = 3", vs the naive adapter's 1):
    expect(reqKeys.some((k) => k.includes('/dead') && k.endsWith(':na'))).toBe(true)
    expect(reqKeys.some((k) => k.includes('/api/missing') && k.endsWith(':404'))).toBe(true)
    expect(reqKeys.some((k) => k.includes('/api/boom') && k.endsWith(':500'))).toBe(true)
    // Plus ONE extra page-URL req: key from the user-authored console echoes
    // ("request failed: ... returned 404/500" key off the PAGE url, status null) — the verdict
    // (Q2) says these "remain distinct signals — correct and expected". So total req: keys = 4,
    // of which the 3 above are the cross-channel-collapsed HTTP failures.
    expect(reqKeys).toHaveLength(4)
    const pageEchoKey = reqKeys.find(
      (k) => !k.includes('/dead') && !k.includes('/api/missing') && !k.includes('/api/boom'),
    )
    expect(pageEchoKey).toMatch(/^req:http:\/\/127\.0\.0\.1:8791:na$/)
  })
})
```

- [ ] **Step 2: Run the test (it should PASS — this is a regression-lock against the real trace)**

Run:
```bash
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh" && nvm use && npx vitest run skills/qa-browser-test/scripts/test/captureAdapterFixture.test.mjs
```
Expected: PASS (Tasks 1–3 already implement the behavior; this test LOCKS the real-fixture contract). The exact counts were validated against the fixture before this plan was written: 9 consoleEvents (3 "Failed to load resource" echoes dropped + 2 JS msgs + 3 user echoes + 1 pageerror → 6 console signals), 4 networkEvents (one 200 filtered → 3 network signals), 9 total signals, and **4** `req:` keys after dedupe (3 cross-channel HTTP-failure collapses + 1 page-URL user-echo key). If any assertion fails, fix the adapter — NOT the test — unless the failure is the 4-vs-3 `req:` count, in which case re-read the AMENDMENT-A DECISION note above (4 is correct).

- [ ] **Step 3: (no implementation — assertion-only regression-lock task)**

If Step 2 failed due to a genuine adapter gap, fix `captureAdapter.mjs` and re-run. Otherwise proceed.

- [ ] **Step 4: Confirm green**

Run the same command; Expected: PASS (3 cases).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/test/captureAdapterFixture.test.mjs
git commit -m "test(qa-browser-test): real-fixture Amendment-A collapse bar — 3 keys not 1 (Plan C A2/A4)"
```

---

## Task 5: Amendment B — redact authToken/token URL query param

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/defectFingerprint.mjs:19-29` (the `REDACTIONS` array)
- Test: `skills/qa-browser-test/scripts/test/defectFingerprint.test.mjs` (extend)

- [ ] **Step 1: Write the failing test (append to the `redactEvidence` describe block)**

Append inside the existing `describe('redactEvidence', ...)` block in `skills/qa-browser-test/scripts/test/defectFingerprint.test.mjs`:

```javascript
  it('redacts BOTH authToken= and pwd= in a realistic MSTR URL (Amendment B)', () => {
    const url = 'https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary/api/documents/ABC?authToken=secret123&pwd=hunter2'
    const out = redactEvidence(url)
    expect(out).not.toContain('secret123')
    expect(out).not.toContain('hunter2')
    expect(out).toContain('authToken=[REDACTED]')
  })

  it('redacts auth_token and bare token query params', () => {
    expect(redactEvidence('GET /api?auth_token=abc123 200')).not.toContain('abc123')
    expect(redactEvidence('GET /api?token=xyz789 200')).not.toContain('xyz789')
  })
```

- [ ] **Step 2: Run the test to verify it fails**

Run:
```bash
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh" && nvm use && npx vitest run skills/qa-browser-test/scripts/test/defectFingerprint.test.mjs
```
Expected: FAIL — `authToken=secret123` survives (today only `pwd=` is redacted).

- [ ] **Step 3: Write the minimal implementation**

In `skills/qa-browser-test/scripts/lib/defectFingerprint.mjs`, add a query-param rule to `REDACTIONS`. Replace the first rule comment block — change:

```javascript
const REDACTIONS = [
  // password / pass / pwd query params or key=value
  [/\b(pass(?:word)?|pwd)=[^&\s"']+/gi, '$1=[REDACTED]'],
```

to:

```javascript
const REDACTIONS = [
  // password / pass / pwd query params or key=value
  [/\b(pass(?:word)?|pwd)=[^&\s"']+/gi, '$1=[REDACTED]'],
  // session/auth tokens carried as URL query params (MSTR ?authToken=...). Amendment B:
  // matched in addition to the header form below, which only catches `key: value`.
  [/\b(authToken|auth_token|token)=[^&\s"']+/gi, '$1=[REDACTED]'],
```

- [ ] **Step 4: Run the test to verify it passes**

Run:
```bash
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh" && nvm use && npx vitest run skills/qa-browser-test/scripts/test/defectFingerprint.test.mjs
```
Expected: PASS (all cases — including the existing `password` ones, since `pwd`/`password` still match their own rule).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/defectFingerprint.mjs skills/qa-browser-test/scripts/test/defectFingerprint.test.mjs
git commit -m "fix(qa-browser-test): Amendment B — redact authToken/token URL query param (Plan C B6)"
```

---

## Task 6: Nit #3 — `redactEvidenceObject` deep-maps nested evidence strings

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/defectFingerprint.mjs`
- Test: `skills/qa-browser-test/scripts/test/defectFingerprint.test.mjs` (extend)

- [ ] **Step 1: Write the failing test (append a new describe block)**

Append to `skills/qa-browser-test/scripts/test/defectFingerprint.test.mjs`:

```javascript
import { redactEvidenceObject } from '../lib/defectFingerprint.mjs'

describe('redactEvidenceObject', () => {
  it('redacts string fields inside the structured evidence object (nit #3)', () => {
    const evidence = {
      screenshots: ['scenarios/s1/screenshots/001.png'],
      console: ['authorization: Bearer abc.def.ghi'],
      network: ['GET https://tec-l-1183620.labs.microstrategy.com/api?authToken=secret123 500'],
    }
    const out = redactEvidenceObject(evidence)
    expect(out.console[0]).not.toContain('abc.def.ghi')
    expect(out.network[0]).not.toContain('secret123')
    expect(out.network[0]).toContain('[REDACTED_HOST]')
    // screenshots are paths, not secrets — left intact but still mapped (no crash on non-secret strings)
    expect(out.screenshots[0]).toBe('scenarios/s1/screenshots/001.png')
  })

  it('returns a NEW object (does not mutate the input)', () => {
    const evidence = { console: ['pwd=hunter2'], network: [], screenshots: [] }
    const out = redactEvidenceObject(evidence)
    expect(out).not.toBe(evidence)
    expect(evidence.console[0]).toBe('pwd=hunter2') // original untouched
    expect(out.console[0]).not.toContain('hunter2')
  })

  it('passes through non-object / nullish input unchanged', () => {
    expect(redactEvidenceObject(null)).toBe(null)
    expect(redactEvidenceObject('a string')).toBe('a string')
  })

  it('redacts string values nested inside non-array object fields too', () => {
    const out = redactEvidenceObject({ note: 'token=xyz789', meta: { url: 'pwd=p' } })
    expect(out.note).not.toContain('xyz789')
    expect(out.meta.url).not.toContain('=p')
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run:
```bash
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh" && nvm use && npx vitest run skills/qa-browser-test/scripts/test/defectFingerprint.test.mjs
```
Expected: FAIL — "redactEvidenceObject is not a function".

- [ ] **Step 3: Write the minimal implementation (append to `defectFingerprint.mjs`)**

Append to `skills/qa-browser-test/scripts/lib/defectFingerprint.mjs`:

```javascript
// Pure: deep-map redactEvidence over every string in a structured evidence object.
// Nit #3: redactEvidence(object) silently returns the same object ref unredacted; the
// persistence path must map it over each nested string field. Returns a NEW value;
// never mutates the input. Arrays and nested objects are recursed; non-strings pass through.
export function redactEvidenceObject(value) {
  if (typeof value === 'string') return redactEvidence(value)
  if (Array.isArray(value)) return value.map((v) => redactEvidenceObject(v))
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, redactEvidenceObject(v)]))
  }
  return value
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run:
```bash
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh" && nvm use && npx vitest run skills/qa-browser-test/scripts/test/defectFingerprint.test.mjs
```
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/defectFingerprint.mjs skills/qa-browser-test/scripts/test/defectFingerprint.test.mjs
git commit -m "fix(qa-browser-test): nit #3 — redactEvidenceObject deep-maps evidence strings (Plan C B7)"
```

---

## Task 7: Nit #5 — serialize `channels` Set → Array before persisting

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/errorChannel.mjs`
- Test: `skills/qa-browser-test/scripts/test/errorChannel.test.mjs` (extend)

- [ ] **Step 1: Write the failing test (append a new describe block)**

Append to `skills/qa-browser-test/scripts/test/errorChannel.test.mjs`:

```javascript
import { serializeDedupedSignal } from '../lib/errorChannel.mjs'

describe('serializeDedupedSignal (nit #5)', () => {
  it('converts the channels Set to an array so JSON.stringify keeps cross-channel evidence', () => {
    const [collapsed] = dedupeSignals([netErr, consoleEcho]) // both share req key -> one entry, 2 channels
    expect(collapsed.channels instanceof Set).toBe(true)
    const serial = serializeDedupedSignal(collapsed)
    expect(Array.isArray(serial.channels)).toBe(true)
    expect(serial.channels.sort()).toEqual(['console', 'network'])
    const roundTripped = JSON.parse(JSON.stringify(serial))
    expect(roundTripped.channels.sort()).toEqual(['console', 'network'])
  })

  it('returns a new object and leaves a signal without a channels Set unchanged', () => {
    const plain = { channel: 'console', message: 'x', occurrences: 1 }
    const out = serializeDedupedSignal(plain)
    expect(out).not.toBe(plain)
    expect(out.channels).toBeUndefined()
  })
})
```

Note: `netErr`/`consoleEcho` in the existing fixture share the same `url`+`status` (`https://h/api/x`, `500`) so they collapse to one entry with both channels — that is what makes the Set non-trivial.

- [ ] **Step 2: Run the test to verify it fails**

Run:
```bash
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh" && nvm use && npx vitest run skills/qa-browser-test/scripts/test/errorChannel.test.mjs
```
Expected: FAIL — "serializeDedupedSignal is not a function".

- [ ] **Step 3: Write the minimal implementation (append to `errorChannel.mjs`)**

Append to `skills/qa-browser-test/scripts/lib/errorChannel.mjs`:

```javascript
// Pure: prepare a deduped signal for JSON persistence. Nit #5: a deduped signal's
// `channels` is a Set, which JSON.stringify serializes to `{}` — losing the
// cross-channel evidence (which channels saw the failure). Convert to an Array.
// Returns a NEW object; non-Set channels (or absent) pass through untouched.
export function serializeDedupedSignal(signal) {
  if (signal?.channels instanceof Set) {
    return { ...signal, channels: Array.from(signal.channels) }
  }
  return { ...signal }
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run:
```bash
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh" && nvm use && npx vitest run skills/qa-browser-test/scripts/test/errorChannel.test.mjs
```
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/errorChannel.mjs skills/qa-browser-test/scripts/test/errorChannel.test.mjs
git commit -m "fix(qa-browser-test): nit #5 — serialize channels Set to Array for persistence (Plan C B8)"
```

---

## Task 8: Nit #4 — `readDefects` resilient to one corrupt JSONL line

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/productDefectStore.mjs:14-23`
- Test: `skills/qa-browser-test/scripts/test/productDefectStore.test.mjs` (extend)

- [ ] **Step 1: Write the failing test (append inside the `describe('productDefectStore', ...)` block)**

Append inside the existing `describe('productDefectStore', ...)` block in `skills/qa-browser-test/scripts/test/productDefectStore.test.mjs` (it already imports `mkdtempSync`/`join`/`appendDefect`/`readDefects` and uses `dir` from `beforeEach`):

```javascript
  it('does not abort the whole read on one malformed line; skips it with context', async () => {
    const { writeFileSync } = await import('node:fs')
    const file = join(dir, 'product_defects.jsonl')
    const good = JSON.stringify({ ...base, fingerprint: 'fpA', triage_state: 'new' })
    writeFileSync(file, `${good}\n{ this is not json\n${good.replace('fpA', 'fpB')}\n`, 'utf8')
    const records = await readDefects(file)
    expect(records).toHaveLength(2)
    expect(records.map((r) => r.fingerprint).sort()).toEqual(['fpA', 'fpB'])
  })
```

- [ ] **Step 2: Run the test to verify it fails**

Run:
```bash
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh" && nvm use && npx vitest run skills/qa-browser-test/scripts/test/productDefectStore.test.mjs
```
Expected: FAIL — `JSON.parse` throws a `SyntaxError` on the malformed middle line, aborting the whole read.

- [ ] **Step 3: Write the minimal implementation**

In `skills/qa-browser-test/scripts/lib/productDefectStore.mjs`, replace the final `return` of `readDefects`. Change:

```javascript
  return raw.split('\n').filter((line) => line.trim()).map((line) => JSON.parse(line))
```

to:

```javascript
  // Nit #4: skip a malformed line with file+line context rather than aborting the whole
  // read. A single corrupt JSONL line (partial write, manual edit) must not lose every
  // valid defect already persisted.
  return raw
    .split('\n')
    .map((line, i) => ({ line, lineNo: i + 1 }))
    .filter(({ line }) => line.trim())
    .flatMap(({ line, lineNo }) => {
      try {
        return [JSON.parse(line)]
      } catch (err) {
        console.warn(`[productDefectStore] readDefects: skipping malformed line ${lineNo} of ${filePath}: ${err.message}`)
        return []
      }
    })
```

(The `console.warn` is the I/O-edge boundary — `readDefects` is already an I/O function, so logging here is consistent with the module's role.)

- [ ] **Step 4: Run the test to verify it passes**

Run:
```bash
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh" && nvm use && npx vitest run skills/qa-browser-test/scripts/test/productDefectStore.test.mjs
```
Expected: PASS (existing 3 cases + the new one).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/productDefectStore.mjs skills/qa-browser-test/scripts/test/productDefectStore.test.mjs
git commit -m "fix(qa-browser-test): nit #4 — readDefects skips one corrupt JSONL line with context (Plan C B9)"
```

> **Nit #2 (relative-URL fallback):** confirmed latent — adapter URLs are absolute (verdict Q3). NO implementation in this plan (spec criterion 10). No task.

---

## Task 9: Per-lane session-name derivation

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/sessionName.mjs`
- Test: `skills/qa-browser-test/scripts/test/sessionName.test.mjs` (extend)

- [ ] **Step 1: Write the failing test (append new describe blocks)**

Append to `skills/qa-browser-test/scripts/test/sessionName.test.mjs`:

```javascript
import { deriveLaneSessionName, laneSessionNames, DEFAULT_LANES, MAX_LANES } from '../lib/sessionName.mjs'

describe('deriveLaneSessionName', () => {
  it('returns qa-<run>-w<k> for a lane index', () => {
    expect(deriveLaneSessionName('/runs/qa-browser-test/BCED-4819', 1)).toBe('qa-BCED-4819-w1')
    expect(deriveLaneSessionName('/runs/qa-browser-test/BCED-4819', 5)).toBe('qa-BCED-4819-w5')
  })

  it('produces a safe shell token even from a messy run dir', () => {
    expect(deriveLaneSessionName('/runs/A B@C', 2)).toBe('qa-A-B-C-w2')
  })

  it('throws on a non-positive-integer lane index', () => {
    expect(() => deriveLaneSessionName('/runs/r', 0)).toThrow(/lane/)
    expect(() => deriveLaneSessionName('/runs/r', 1.5)).toThrow(/lane/)
  })
})

describe('laneSessionNames', () => {
  it('returns N lane names w1..wN', () => {
    expect(laneSessionNames('/runs/r', 3)).toEqual(['qa-r-w1', 'qa-r-w2', 'qa-r-w3'])
  })

  it('defaults to DEFAULT_LANES (4) when n is missing', () => {
    expect(laneSessionNames('/runs/r')).toHaveLength(DEFAULT_LANES)
    expect(DEFAULT_LANES).toBe(4)
  })

  it('caps at MAX_LANES (5)', () => {
    expect(laneSessionNames('/runs/r', 99)).toHaveLength(MAX_LANES)
    expect(MAX_LANES).toBe(5)
  })

  it('clamps n below 1 up to 1 lane', () => {
    expect(laneSessionNames('/runs/r', 0)).toEqual(['qa-r-w1'])
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run:
```bash
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh" && nvm use && npx vitest run skills/qa-browser-test/scripts/test/sessionName.test.mjs
```
Expected: FAIL — "deriveLaneSessionName is not a function".

- [ ] **Step 3: Write the minimal implementation (append to `sessionName.mjs`)**

Append to `skills/qa-browser-test/scripts/lib/sessionName.mjs`:

```javascript
export const DEFAULT_LANES = 4
export const MAX_LANES = 5

// Pure: a per-lane session name `qa-<run>-w<k>` built on top of deriveSessionName so the
// base token stays shell-safe. k is a 1-based lane index.
export function deriveLaneSessionName(runDir, k) {
  if (!Number.isInteger(k) || k < 1) {
    throw new Error(`deriveLaneSessionName: lane index must be a positive integer, got ${k}`)
  }
  return `${deriveSessionName(runDir)}-w${k}`
}

// Pure: the lane session names for a run, clamped to [1, MAX_LANES].
export function laneSessionNames(runDir, n = DEFAULT_LANES) {
  const count = Math.max(1, Math.min(MAX_LANES, Number.isFinite(n) ? Math.floor(n) : DEFAULT_LANES))
  return Array.from({ length: count }, (_, i) => deriveLaneSessionName(runDir, i + 1))
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run:
```bash
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh" && nvm use && npx vitest run skills/qa-browser-test/scripts/test/sessionName.test.mjs
```
Expected: PASS (existing 5 + new 8 cases).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/sessionName.mjs skills/qa-browser-test/scripts/test/sessionName.test.mjs
git commit -m "feat(qa-browser-test): per-lane session names qa-<run>-w<k> (Plan C C11)"
```

---

## Task 10: Scheduler — drop chapter-asc ordering, keep prerequisite gate (flag-gated)

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/subObjectV1.mjs:156-169` (`isScenarioUnblocked`)
- Modify: `skills/qa-browser-test/scripts/lib/scenarioRunner.mjs:321-332` (`selectNextUnblockedScenario`)
- Test: `skills/qa-browser-test/scripts/test/subObjectV1.test.mjs` (extend)
- Test: `skills/qa-browser-test/scripts/test/scenarioRunnerGate.test.mjs` (rewrite expectations)

- [ ] **Step 1: Write the failing test — `subObjectV1.test.mjs`**

Append to `skills/qa-browser-test/scripts/test/subObjectV1.test.mjs`. That file already imports `isScenarioUnblocked`, `parseMatrix`, `scenariosFromMatrix` and exposes `matrix = () => readFixture('matrix.json')` (lines 19-22); each test builds its model via `parseMatrix(matrix())`. The committed `matrix.json` fixture has chapters 1–8 and both `auto` + `freeform-layout` pages (verified). The prerequisite gate only blocks when the prerequisite `name` is NOT in `KNOWN_VERIFIED_KINDS` — `freeform-layout-authoring` IS verified, so a real freeform page is NOT blocked by default. To prove the prereq gate still fires under `dropChapterOrdering`, mirror the existing pattern at `subObjectV1.test.mjs:271-276` (a `noPrereqModel` with a `made-up-recipe` prerequisite). Add:

```javascript
describe('isScenarioUnblocked — dropChapterOrdering option (Plan C)', () => {
  it('with default opts (chapter-asc), a chapter-2 scenario is blocked while chapter-1 is unpassed', () => {
    const model = parseMatrix(matrix())
    const scenarios = scenariosFromMatrix(model)
    const ch2 = scenarios.find((s) => s.chapter === 2)
    expect(isScenarioUnblocked(ch2, new Set(), model, scenarios)).toBe(false)
  })

  it('with dropChapterOrdering=true, the same chapter-2 scenario is NOT blocked by chapter order', () => {
    const model = parseMatrix(matrix())
    const scenarios = scenariosFromMatrix(model)
    const ch2 = scenarios.find((s) => s.chapter === 2)
    expect(isScenarioUnblocked(ch2, new Set(), model, scenarios, { dropChapterOrdering: true })).toBe(true)
  })

  it('with dropChapterOrdering=true, the prerequisite-capability gate STILL blocks an unverified-recipe layout', () => {
    const model = parseMatrix(matrix())
    // Same construction as the existing :271-276 test: an unverified prerequisite recipe.
    const noPrereqModel = { ...model, gate: { type: 'chapter-asc', prerequisites: [{ name: 'made-up-recipe', blocksLayout: 'freeform-layout' }] } }
    const scenarios = scenariosFromMatrix(model)
    const ff = scenarios.find((s) => s.page === '1.3') // chapter-1 freeform page
    expect(ff.layout).toBe('freeform-layout')
    expect(isScenarioUnblocked(ff, new Set(), noPrereqModel, scenarios, { dropChapterOrdering: true })).toBe(false)
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run:
```bash
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh" && nvm use && npx vitest run skills/qa-browser-test/scripts/test/subObjectV1.test.mjs
```
Expected: FAIL — the `dropChapterOrdering=true` case returns `false` (the 5th arg is ignored; chapter-asc still fires).

- [ ] **Step 3: Write the minimal implementation — `subObjectV1.mjs`**

Replace the `isScenarioUnblocked` signature and chapter-asc branch (lines 156-161). Change:

```javascript
export function isScenarioUnblocked(scenario, passedSet, model, allScenarios) {
  if (model.gate?.type === 'chapter-asc') {
    const scenarios = allScenarios ?? scenariosFromMatrix(model)
    const lower = scenarios.filter((s) => s.chapter < scenario.chapter)
    if (!lower.every((s) => passedSet.has(s.id))) return false
  }
```

to:

```javascript
export function isScenarioUnblocked(scenario, passedSet, model, allScenarios, opts = {}) {
  // Plan C: under parallel dispatch, per-lane sessions give full per-scenario isolation
  // (no shared mutable state), so the chapter-asc *ordering* is dropped. The
  // prerequisite-capability gate below is KEPT — it blocks a scenario whose layout needs
  // an unverified recipe regardless of ordering.
  if (!opts.dropChapterOrdering && model.gate?.type === 'chapter-asc') {
    const scenarios = allScenarios ?? scenariosFromMatrix(model)
    const lower = scenarios.filter((s) => s.chapter < scenario.chapter)
    if (!lower.every((s) => passedSet.has(s.id))) return false
  }
```

(The prerequisites loop at lines 162-167 is untouched.)

- [ ] **Step 4: Write the failing test — `scenarioRunner.mjs` passthrough**

Append to `skills/qa-browser-test/scripts/test/scenarioRunnerGate.test.mjs`:

The file already defines `const model = () => parseMatrix(JSON.parse(readFileSync(join(HERE, 'fixtures', 'subObjectV1', 'matrix.json'), 'utf8')))` at line 9. Add:

```javascript
describe('selectNextUnblockedScenario — dropChapterOrdering passthrough (Plan C)', () => {
  it('default: still returns a chapter-1 scenario first (back-compat)', () => {
    const m = model()
    const scenarios = scenariosFromMatrix(m)
    const taskScenarios = scenarios.map((s) => ({ id: s.id, status: 'pending' }))
    expect(selectNextUnblockedScenario(scenarios, taskScenarios, m).chapter).toBe(1)
  })

  it('default: with all scenarios pending it does NOT return a chapter-2 scenario', () => {
    const m = model()
    const scenarios = scenariosFromMatrix(m)
    const taskScenarios = scenarios.map((s) => ({ id: s.id, status: 'pending' }))
    expect(selectNextUnblockedScenario(scenarios, taskScenarios, m).chapter).not.toBe(2)
  })

  it('with { dropChapterOrdering: true } and all pending, it may return a chapter>1 scenario (ordering not forced)', () => {
    const m = model()
    const scenarios = scenariosFromMatrix(m)
    const taskScenarios = scenarios.map((s) => ({ id: s.id, status: 'pending' }))
    // With ordering dropped, the FIRST eligible candidate in scenarios[] is returned regardless
    // of chapter. The selection still skips prereq-blocked layouts. Assert it is no longer
    // constrained to chapter 1: the returned scenario is simply the first non-prereq-blocked one.
    const next = selectNextUnblockedScenario(scenarios, taskScenarios, m, { dropChapterOrdering: true })
    expect(next).not.toBeNull()
    // The default path (above) is forced to chapter 1; the dropped-ordering path returns the
    // same first scenario only because scenarios[] is chapter-sorted — so to PROVE the branch is
    // taken, also assert a higher-chapter scenario becomes directly eligible:
    const ch2auto = scenarios.find((s) => s.chapter === 2 && s.layout === 'auto')
    const onlyCh2Pending = scenarios.map((s) => ({ id: s.id, status: s.id === ch2auto.id ? 'pending' : 'pass' }))
    // Default path would ALSO return ch2auto here (everything else passed), so compare against a
    // case the default path WOULD block: a ch2 scenario pending while a ch1 scenario is also pending.
    const ch1auto = scenarios.find((s) => s.chapter === 1 && s.layout === 'auto')
    const mixed = scenarios.map((s) => ({
      id: s.id,
      status: (s.id === ch2auto.id || s.id === ch1auto.id) ? 'pending' : 'pass',
    }))
    // default: blocked from ch2 (ch1 still pending) -> returns the ch1 candidate
    expect(selectNextUnblockedScenario(scenarios, mixed, m).chapter).toBe(1)
    // dropOrdering: ch2auto is eligible; whichever comes first in scenarios[] (ch1) is returned,
    // but ch2auto is now ALSO unblocked — prove it by removing ch1auto from pending:
    const dropResult = selectNextUnblockedScenario(scenarios, onlyCh2Pending, m, { dropChapterOrdering: true })
    expect(dropResult.id).toBe(ch2auto.id)
  })
})
```

> The existing tests in `scenarioRunnerGate.test.mjs:11-34` assert default chapter-asc behavior and MUST stay green unchanged (the default path is byte-identical). Do not delete or modify them — they prove back-compat. Only ADD the new describe block above. If the impl agent finds the `onlyCh2Pending`/`mixed` distinction over-engineered, the minimum required assertions are: (1) default with all-pending returns chapter 1; (2) `dropChapterOrdering:true` with only a chapter-2 scenario pending returns that chapter-2 scenario (which the default path also would — the distinguishing case is the `mixed` assertion proving default stays at chapter 1).

- [ ] **Step 5: Write the minimal implementation — `scenarioRunner.mjs`**

Replace `selectNextUnblockedScenario` (lines 321-332). Change the signature and the `isScenarioUnblocked` call:

```javascript
export function selectNextUnblockedScenario(scenarios, taskScenarios, model) {
  const statusById = new Map((taskScenarios || []).map((s) => [s.id, s.status]))
  const passedSet = new Set((taskScenarios || []).filter((s) => s.status === 'pass').map((s) => s.id))
  // Precompute the full scenario list once so isScenarioUnblocked doesn't rebuild it per candidate.
  const allScenarios = scenariosFromMatrix(model)
  for (const scenario of scenarios) {
    const status = statusById.get(scenario.id) || 'pending'
    if (status !== 'pending' && status !== 'error') continue
    if (isScenarioUnblocked(scenario, passedSet, model, allScenarios)) return scenario
  }
  return null
}
```

to:

```javascript
export function selectNextUnblockedScenario(scenarios, taskScenarios, model, opts = {}) {
  const statusById = new Map((taskScenarios || []).map((s) => [s.id, s.status]))
  const passedSet = new Set((taskScenarios || []).filter((s) => s.status === 'pass').map((s) => s.id))
  // Precompute the full scenario list once so isScenarioUnblocked doesn't rebuild it per candidate.
  const allScenarios = scenariosFromMatrix(model)
  for (const scenario of scenarios) {
    const status = statusById.get(scenario.id) || 'pending'
    if (status !== 'pending' && status !== 'error') continue
    if (isScenarioUnblocked(scenario, passedSet, model, allScenarios, opts)) return scenario
  }
  return null
}
```

- [ ] **Step 6: Run both test files to verify green**

Run:
```bash
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh" && nvm use && npx vitest run skills/qa-browser-test/scripts/test/subObjectV1.test.mjs skills/qa-browser-test/scripts/test/scenarioRunnerGate.test.mjs
```
Expected: PASS (existing chapter-gate cases + new dropChapterOrdering cases).

- [ ] **Step 7: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/subObjectV1.mjs skills/qa-browser-test/scripts/lib/scenarioRunner.mjs skills/qa-browser-test/scripts/test/subObjectV1.test.mjs skills/qa-browser-test/scripts/test/scenarioRunnerGate.test.mjs
git commit -m "feat(qa-browser-test): scheduler drops chapter-asc ordering, keeps prereq gate (flag-gated) (Plan C C12)"
```

---

## Task 11: Lane scheduler — round-robin assignment + sliding-window dispatch builder

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/laneScheduler.mjs`
- Test: `skills/qa-browser-test/scripts/test/laneScheduler.test.mjs`

- [ ] **Step 1: Write the failing test**

Create `skills/qa-browser-test/scripts/test/laneScheduler.test.mjs`:

```javascript
// skills/qa-browser-test/scripts/test/laneScheduler.test.mjs
import { describe, it, expect } from 'vitest'
import { assignLanes, buildDispatchTasks } from '../lib/laneScheduler.mjs'
import { runWithSlidingWindow } from '../../../ci-batch-report/scripts/sliding-semaphore.mjs'

describe('assignLanes', () => {
  it('round-robins scenario ids across N lanes', () => {
    const out = assignLanes(['s1', 's2', 's3', 's4', 's5'], 2)
    expect(out).toEqual([
      { id: 's1', lane: 1 },
      { id: 's2', lane: 2 },
      { id: 's3', lane: 1 },
      { id: 's4', lane: 2 },
      { id: 's5', lane: 1 },
    ])
  })

  it('clamps lanes to >= 1', () => {
    expect(assignLanes(['a', 'b'], 0)).toEqual([{ id: 'a', lane: 1 }, { id: 'b', lane: 1 }])
  })

  it('returns [] for no scenarios', () => {
    expect(assignLanes([], 4)).toEqual([])
  })
})

describe('buildDispatchTasks', () => {
  it('builds one thunk per scenario that calls the injected dispatcher with id + lane session', async () => {
    const calls = []
    const dispatch = async ({ id, laneSession, generation }) => {
      calls.push({ id, laneSession, generation })
      return { id, status: 'pass' }
    }
    const tasks = buildDispatchTasks({
      assignments: [{ id: 's1', lane: 1 }, { id: 's2', lane: 2 }],
      laneSessions: ['qa-r-w1', 'qa-r-w2'],
      dispatch,
    })
    expect(tasks).toHaveLength(2)
    const results = await Promise.all(tasks.map((t) => t()))
    expect(results).toEqual([{ id: 's1', status: 'pass' }, { id: 's2', status: 'pass' }])
    expect(calls).toEqual([
      { id: 's1', laneSession: 'qa-r-w1', generation: 1 },
      { id: 's2', laneSession: 'qa-r-w2', generation: 1 },
    ])
  })

  it('passes the generation through when provided per-assignment', async () => {
    const seen = []
    const dispatch = async (arg) => { seen.push(arg.generation); return null }
    const tasks = buildDispatchTasks({
      assignments: [{ id: 's1', lane: 1, generation: 3 }],
      laneSessions: ['qa-r-w1'],
      dispatch,
    })
    await tasks[0]()
    expect(seen).toEqual([3])
  })

  it('feeds the thunks to runWithSlidingWindow with a concurrency cap (the §6.1 fan-out reuse)', async () => {
    let live = 0
    let maxLive = 0
    const dispatch = async () => {
      live += 1
      maxLive = Math.max(maxLive, live)
      await new Promise((r) => setTimeout(r, 5))
      live -= 1
      return 'ok'
    }
    const assignments = assignLanes(['a', 'b', 'c', 'd', 'e'], 2)
    const tasks = buildDispatchTasks({ assignments, laneSessions: ['qa-r-w1', 'qa-r-w2'], dispatch })
    const results = await runWithSlidingWindow(tasks, 2)
    expect(results).toEqual(['ok', 'ok', 'ok', 'ok', 'ok'])
    expect(maxLive).toBeLessThanOrEqual(2) // fan-out capped at the lane count
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run:
```bash
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh" && nvm use && npx vitest run skills/qa-browser-test/scripts/test/laneScheduler.test.mjs
```
Expected: FAIL — module not found.

- [ ] **Step 3: Write the minimal implementation**

Create `skills/qa-browser-test/scripts/lib/laneScheduler.mjs`:

```javascript
// skills/qa-browser-test/scripts/lib/laneScheduler.mjs
// Pure round-robin lane assignment + dispatch-task builder. The actual fan-out cap is
// applied by skills/ci-batch-report/scripts/sliding-semaphore.mjs (runWithSlidingWindow)
// at the I/O edge (runStage.mjs) — this module only builds the thunks. No I/O here.
import { MAX_LANES } from './sessionName.mjs'

// Pure: assign each scenario id to a lane (1-based) round-robin across N lanes.
export function assignLanes(scenarioIds, laneCount) {
  const lanes = Math.max(1, Math.min(MAX_LANES, Number.isFinite(laneCount) ? Math.floor(laneCount) : 1))
  return scenarioIds.map((id, i) => ({ id, lane: (i % lanes) + 1 }))
}

// Pure: build one async thunk per assignment. Each thunk invokes the injected `dispatch`
// effect with { id, lane, laneSession, generation }. The lane session is looked up from
// laneSessions[lane-1]. generation defaults to 1 (Plan-B fenced redispatch bumps it).
export function buildDispatchTasks({ assignments, laneSessions, dispatch }) {
  return assignments.map((a) => () =>
    dispatch({
      id: a.id,
      lane: a.lane,
      laneSession: laneSessions[a.lane - 1],
      generation: a.generation ?? 1,
    }))
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run:
```bash
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh" && nvm use && npx vitest run skills/qa-browser-test/scripts/test/laneScheduler.test.mjs
```
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/laneScheduler.mjs skills/qa-browser-test/scripts/test/laneScheduler.test.mjs
git commit -m "feat(qa-browser-test): lane scheduler — round-robin + dispatch-task builder (Plan C C12)"
```

---

## Task 12: Per-lane manifest — attempt dir + lane session + screenshot pin (fenced redispatch)

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/scenarioRunner.mjs:276-300` (`buildScenarioManifest`)
- Test: `skills/qa-browser-test/scripts/test/scenarioRunner.test.mjs` (extend)

- [ ] **Step 1: Write the failing test (append a new describe block)**

Append to `skills/qa-browser-test/scripts/test/scenarioRunner.test.mjs` (import the helpers it needs at the top — `buildScenarioManifest` is already exported from `scenarioRunner.mjs`; add `attemptDir`/`attemptResultPath`/`attemptScreenshotsDir` from `unitContainer.mjs` and `deriveLaneSessionName` from `sessionName.mjs`):

```javascript
import { attemptResultPath, attemptScreenshotsDir } from '../lib/unitContainer.mjs'
import { deriveLaneSessionName } from '../lib/sessionName.mjs'

describe('buildScenarioManifest — per-lane fenced redispatch (Plan C)', () => {
  const scenario = { id: 'scenario-01', title: 'one', priority: 'P1' }

  it('default (no lane opts): writes to the canonical container + shared session (back-compat)', () => {
    const m = buildScenarioManifest('/runs/r', scenario)
    const req = m.requests[0].openclaw
    expect(req.args.output_file).toBe('/runs/r/scenarios/scenario-01/result.json')
    expect(req.env.QA_BROWSER_PW_SESSION).toBe('qa-r')
    expect(req.env.QA_BROWSER_SCREENSHOT_DIR).toBe('/runs/r/scenarios/scenario-01/screenshots')
  })

  it('with { laneSession, generation }: writes to attempts/<gen>/ and pins the lane session', () => {
    const m = buildScenarioManifest('/runs/r', scenario, undefined, {
      laneSession: deriveLaneSessionName('/runs/r', 2),
      generation: 3,
    })
    const req = m.requests[0].openclaw
    expect(req.args.output_file).toBe(attemptResultPath('/runs/r', 'scenario', 'scenario-01', 3))
    expect(req.env.QA_BROWSER_PW_SESSION).toBe('qa-r-w2')
    expect(req.env.QA_BROWSER_SCREENSHOT_DIR).toBe(attemptScreenshotsDir('/runs/r', 'scenario', 'scenario-01', 3))
  })
})
```

> Note the new signature: `buildScenarioManifest(runDir, scenario, prompt, opts)`. The current call sites pass `(runDir, scenario, prompt)` — the new 4th arg is optional and defaults to `{}`, so existing callers are unaffected. The `prompt` arg is currently the 3rd positional in the manifest's `args.task` (the current source builds the manifest with `prompt` passed in at call site — verify the current call in `runStage.mjs` and keep it). If the current `buildScenarioManifest(runDir, scenario, prompt)` already exists, only ADD `opts`. **Verify the current arity first:** the source at `scenarioRunner.mjs:277` is `buildScenarioManifest(runDir, scenario, prompt)`.

- [ ] **Step 2: Run the test to verify it fails**

Run:
```bash
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh" && nvm use && npx vitest run skills/qa-browser-test/scripts/test/scenarioRunner.test.mjs
```
Expected: FAIL — lane case still writes to the canonical container + shared session.

- [ ] **Step 3: Write the minimal implementation**

In `skills/qa-browser-test/scripts/lib/scenarioRunner.mjs`:

First add imports at the top alongside the existing `unitContainer` import — change:

```javascript
import { scenarioContainerDir, unitResultPath, unitUsagePath, unitScreenshotsDir } from './unitContainer.mjs'
```

to:

```javascript
import { scenarioContainerDir, unitResultPath, unitUsagePath, unitScreenshotsDir, attemptResultPath, attemptScreenshotsDir, attemptDir } from './unitContainer.mjs'
```

Then replace `buildScenarioManifest` (lines 276-300):

```javascript
// Pure: build spawn manifest for one scenario.
export function buildScenarioManifest(runDir, scenario, prompt) {
  const containerDir = scenarioContainerDir(runDir, scenario.id)
  return {
    requests: [
      {
        openclaw: {
          agentName: 'qa-scenario-executor',
          args: {
            label: `execute-${scenario.id}`,
            task: prompt,
            output_file: unitResultPath(containerDir),
            output_format: 'json',
          },
          env: {
            QA_BROWSER_SCREENSHOT_DIR: unitScreenshotsDir(containerDir),
            QA_BROWSER_USAGE_PATH: unitUsagePath(containerDir),
            QA_BROWSER_UNIT_ID: scenario.id,
            QA_BROWSER_PW_SESSION: deriveSessionName(runDir),
          },
        },
      },
    ],
  }
}
```

with:

```javascript
// Pure: build spawn manifest for one scenario.
// Plan C: when opts.laneSession is set, route this (re)dispatch to a per-lane session and
// write only to scenarios/<id>/attempts/<gen>/ (Plan-B fenced container). Default (no opts)
// keeps the canonical container + shared session — byte-identical to the serial path.
export function buildScenarioManifest(runDir, scenario, prompt, opts = {}) {
  const { laneSession, generation } = opts
  const parallel = typeof laneSession === 'string' && laneSession.length > 0
  const containerDir = scenarioContainerDir(runDir, scenario.id)
  const gen = generation ?? 1
  const outputFile = parallel
    ? attemptResultPath(runDir, 'scenario', scenario.id, gen)
    : unitResultPath(containerDir)
  const screenshotDir = parallel
    ? attemptScreenshotsDir(runDir, 'scenario', scenario.id, gen)
    : unitScreenshotsDir(containerDir)
  const usagePath = parallel
    ? join(attemptDir(runDir, 'scenario', scenario.id, gen), 'usage.json')
    : unitUsagePath(containerDir)
  return {
    requests: [
      {
        openclaw: {
          agentName: 'qa-scenario-executor',
          args: {
            label: `execute-${scenario.id}`,
            task: prompt,
            output_file: outputFile,
            output_format: 'json',
          },
          env: {
            QA_BROWSER_SCREENSHOT_DIR: screenshotDir,
            QA_BROWSER_USAGE_PATH: usagePath,
            QA_BROWSER_UNIT_ID: scenario.id,
            QA_BROWSER_PW_SESSION: parallel ? laneSession : deriveSessionName(runDir),
          },
        },
      },
    ],
  }
}
```

(`join` is already imported at the top of `scenarioRunner.mjs:12`.)

- [ ] **Step 4: Run the test to verify it passes**

Run:
```bash
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh" && nvm use && npx vitest run skills/qa-browser-test/scripts/test/scenarioRunner.test.mjs
```
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/scenarioRunner.mjs skills/qa-browser-test/scripts/test/scenarioRunner.test.mjs
git commit -m "feat(qa-browser-test): per-lane manifest — attempt dir + lane session + screenshot pin (Plan C C13)"
```

---

## Task 13: Stage-5.5 lane preflight — command builders + fallback decision

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/lanePreflight.mjs`
- Test: `skills/qa-browser-test/scripts/test/lanePreflight.test.mjs`

- [ ] **Step 1: Write the failing test**

Create `skills/qa-browser-test/scripts/test/lanePreflight.test.mjs`:

```javascript
// skills/qa-browser-test/scripts/test/lanePreflight.test.mjs
import { describe, it, expect } from 'vitest'
import { buildEditorOpenCommands, buildSaveAsProbeCommands, decidePreflightOutcome } from '../lib/lanePreflight.mjs'

describe('buildEditorOpenCommands', () => {
  it('builds one open-on-/edit command per lane session', () => {
    const cmds = buildEditorOpenCommands(['qa-r-w1', 'qa-r-w2'], 'https://h/app/edit')
    expect(cmds).toEqual([
      ['playwright-cli', '-s=qa-r-w1', 'open', 'https://h/app/edit'],
      ['playwright-cli', '-s=qa-r-w2', 'open', 'https://h/app/edit'],
    ])
  })
})

describe('buildSaveAsProbeCommands', () => {
  it('builds exactly 2 concurrent scratch Save-As probe commands on the first 2 lanes', () => {
    const cmds = buildSaveAsProbeCommands(['qa-r-w1', 'qa-r-w2', 'qa-r-w3'])
    expect(cmds).toHaveLength(2)
    expect(cmds[0][1]).toBe('-s=qa-r-w1')
    expect(cmds[1][1]).toBe('-s=qa-r-w2')
  })
})

describe('decidePreflightOutcome', () => {
  it('full pass: N lanes confirmed + Save-As ok -> requested lanes, persistence probe enabled', () => {
    const out = decidePreflightOutcome({ requestedLanes: 4, editorsConfirmed: 4, saveAsConfirmed: 2 })
    expect(out).toEqual({ lanes: 4, persistenceProbeEnabled: true, degraded: false, reason: null })
  })

  it('fewer editors than requested -> falls back to the confirmed count, reported', () => {
    const out = decidePreflightOutcome({ requestedLanes: 4, editorsConfirmed: 2, saveAsConfirmed: 2 })
    expect(out.lanes).toBe(2)
    expect(out.degraded).toBe(true)
    expect(out.reason).toMatch(/editor/)
  })

  it('zero editors confirmed -> serial (1 lane), reported', () => {
    const out = decidePreflightOutcome({ requestedLanes: 4, editorsConfirmed: 0, saveAsConfirmed: 0 })
    expect(out.lanes).toBe(1)
    expect(out.degraded).toBe(true)
  })

  it('Save-As fails -> persistence probe disabled, lanes unaffected, reported', () => {
    const out = decidePreflightOutcome({ requestedLanes: 4, editorsConfirmed: 4, saveAsConfirmed: 0 })
    expect(out.lanes).toBe(4)
    expect(out.persistenceProbeEnabled).toBe(false)
    expect(out.degraded).toBe(true)
    expect(out.reason).toMatch(/Save-As/)
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run:
```bash
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh" && nvm use && npx vitest run skills/qa-browser-test/scripts/test/lanePreflight.test.mjs
```
Expected: FAIL — module not found.

- [ ] **Step 3: Write the minimal implementation**

Create `skills/qa-browser-test/scripts/lib/lanePreflight.mjs`:

```javascript
// skills/qa-browser-test/scripts/lib/lanePreflight.mjs
// Pure Stage-5.5 lane-preflight command builders + fallback decision. The orchestrator
// (live-golden run) executes the commands; this module only builds them and decides the
// outcome from observed confirmations. No I/O. (§6.1 / §8.)

// Pure: open each lane session on the one canonical /edit url.
export function buildEditorOpenCommands(laneSessions, editUrl) {
  return laneSessions.map((s) => ['playwright-cli', `-s=${s}`, 'open', editUrl])
}

// Pure: 2 concurrent scratch Save-As probes on the first two lanes (the §6.1 (b) check).
// The actual Save-As keystrokes are driven by the executor; here we only target the first
// two lane sessions for the orchestrator to run concurrently.
export function buildSaveAsProbeCommands(laneSessions) {
  return laneSessions.slice(0, 2).map((s) => ['playwright-cli', `-s=${s}`, 'eval', '/* scratch Save-As probe */'])
}

// Pure: decide the lane count + persistence-probe flag from observed confirmations.
//   - editorsConfirmed < requestedLanes -> fall back to max(1, editorsConfirmed), reported
//   - saveAsConfirmed < 2               -> persistence probe disabled, reported
// Never silent: a degraded outcome always carries a reason.
export function decidePreflightOutcome({ requestedLanes, editorsConfirmed, saveAsConfirmed }) {
  const lanes = Math.max(1, Math.min(requestedLanes, editorsConfirmed))
  const editorDegraded = editorsConfirmed < requestedLanes
  const persistenceProbeEnabled = saveAsConfirmed >= 2
  const reasons = [
    editorDegraded ? `only ${editorsConfirmed}/${requestedLanes} concurrent editors confirmed — falling back to ${lanes} lane(s)` : null,
    !persistenceProbeEnabled ? `only ${saveAsConfirmed}/2 concurrent Save-As confirmed — Phase-2 persistence probe disabled` : null,
  ].filter(Boolean)
  return {
    lanes,
    persistenceProbeEnabled,
    degraded: reasons.length > 0,
    reason: reasons.length > 0 ? reasons.join('; ') : null,
  }
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run:
```bash
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh" && nvm use && npx vitest run skills/qa-browser-test/scripts/test/lanePreflight.test.mjs
```
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/lanePreflight.mjs skills/qa-browser-test/scripts/test/lanePreflight.test.mjs
git commit -m "feat(qa-browser-test): Stage-5.5 lane preflight command builders + fallback decision (Plan C C14)"
```

---

## Task 14: Disable the repo-root cross-lane screenshot sweep under parallel

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/screenshotAuditor.mjs:117-152` (`auditScreenshots`)
- Test: `skills/qa-browser-test/scripts/test/screenshotAuditor.test.mjs` (extend)

- [ ] **Step 1: Write the failing test (append a new describe block)**

Append to `skills/qa-browser-test/scripts/test/screenshotAuditor.test.mjs` (it uses `mkdtempSync` temp dirs; mirror the existing setup at the top of that file). Add:

```javascript
import { mkdtempSync, rmSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'

describe('auditScreenshots — parallel flag disables the repo-root sweep (Plan C)', () => {
  it('with { parallel: true } it does NOT sweep allow-listed repo-root strays', async () => {
    const { auditScreenshots } = await import('../lib/screenshotAuditor.mjs')
    // runDir is a child of a fake repo root that has an allow-listed stray PNG.
    const repoRoot = mkdtempSync(join(tmpdir(), 'repo-'))
    const runDir = join(repoRoot, 'output', 'qa-browser-test', 'R')
    mkdirSync(runDir, { recursive: true })
    writeFileSync(join(repoRoot, '001-stray.png'), 'x') // allow-listed repo-root stray
    const before = readdirSync(repoRoot).filter((f) => f.endsWith('.png'))
    expect(before).toContain('001-stray.png')
    await auditScreenshots(runDir, { kind: 'scenario', name: 'scenario-01' }, { parallel: true })
    const after = readdirSync(repoRoot).filter((f) => f.endsWith('.png'))
    expect(after).toContain('001-stray.png') // NOT swept under parallel
    rmSync(repoRoot, { recursive: true, force: true })
  })
})
```

> The existing serial-default tests in `screenshotAuditor.test.mjs` must stay green (they exercise `auditScreenshots(runDir, currentUnit)` with no 3rd arg). If the existing tests rely on `resolveRepoRoot()` returning the real repo, leave them untouched — the new test isolates its own fake repo root and only asserts the parallel branch.

- [ ] **Step 2: Run the test to verify it fails**

Run:
```bash
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh" && nvm use && npx vitest run skills/qa-browser-test/scripts/test/screenshotAuditor.test.mjs
```
Expected: FAIL — `auditScreenshots` ignores the 3rd arg and still sweeps the repo-root stray. (If `resolveRepoRoot()` happens to return a different dir in the test env, the assertion may not fire — to make the test deterministic, the implementation reads `opts.parallel` BEFORE calling `resolveRepoRoot`/`sweepRepoRootStrays`, so the sweep is skipped regardless of repo root. Confirm the FAIL is due to the stray being moved; if `resolveRepoRoot` returns elsewhere, the new test still asserts the parallel branch is taken by spying — keep the assertion on the stray surviving.)

- [ ] **Step 3: Write the minimal implementation**

In `skills/qa-browser-test/scripts/lib/screenshotAuditor.mjs`, change the `auditScreenshots` signature (line 117) and guard the sweep (lines 147-149). Change:

```javascript
export async function auditScreenshots(runDir, currentUnit) {
```

to:

```javascript
export async function auditScreenshots(runDir, currentUnit, opts = {}) {
```

Then change (lines 147-149):

```javascript
  // Sweep allow-listed strays from repo root
  const repoRoot = resolveRepoRoot()
  const swept = await sweepRepoRootStrays(repoRoot, runDir, screenshotsDir)
```

to:

```javascript
  // Plan C: under parallel lanes the repo-root sweep misattributes strays across lanes
  // (the existing comment at the top of this branch documents this). Skip it when parallel.
  let swept = 0
  if (!opts.parallel) {
    const repoRoot = resolveRepoRoot()
    swept = await sweepRepoRootStrays(repoRoot, runDir, screenshotsDir)
  }
```

- [ ] **Step 4: Run the test to verify it passes**

Run:
```bash
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh" && nvm use && npx vitest run skills/qa-browser-test/scripts/test/screenshotAuditor.test.mjs
```
Expected: PASS (existing serial tests + the new parallel-skip test).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/screenshotAuditor.mjs skills/qa-browser-test/scripts/test/screenshotAuditor.test.mjs
git commit -m "feat(qa-browser-test): disable repo-root screenshot sweep under parallel flag (Plan C C15)"
```

---

## Task 15: Executor-prompt C3 read loop + simple-C2 probe blocks (pure renderers)

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/executorProbes.mjs`
- Test: `skills/qa-browser-test/scripts/test/executorProbes.test.mjs`

- [ ] **Step 1: Write the failing test**

Create `skills/qa-browser-test/scripts/test/executorProbes.test.mjs`:

```javascript
// skills/qa-browser-test/scripts/test/executorProbes.test.mjs
import { describe, it, expect } from 'vitest'
import { renderC3ReadLoopBlock, renderC2ProbesBlock } from '../lib/executorProbes.mjs'

describe('renderC3ReadLoopBlock', () => {
  it('instructs a ts watermark -> act -> read console+network with ts>watermark via page.on (no --clear)', () => {
    const block = renderC3ReadLoopBlock()
    expect(block).toMatch(/watermark/i)
    expect(block).toMatch(/page\.on/)
    expect(block).toMatch(/console/i)
    expect(block).toMatch(/network/i)
    // The verified reality: there is no console/network --clear; watermark only.
    expect(block).toMatch(/no .*--clear|watermark only/i)
  })
})

describe('renderC2ProbesBlock', () => {
  it('describes undo/redo-then-assert-restore, residual sweep, and config-dialog survival', () => {
    const block = renderC2ProbesBlock()
    expect(block).toMatch(/undo/i)
    expect(block).toMatch(/redo/i)
    expect(block).toMatch(/residual/i)
    expect(block).toMatch(/config/i)
    // The known-gaps split: keep affordance suppression, remove the global confirm-and-STOP.
    expect(block).toMatch(/affordance/i)
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run:
```bash
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh" && nvm use && npx vitest run skills/qa-browser-test/scripts/test/executorProbes.test.mjs
```
Expected: FAIL — module not found.

- [ ] **Step 3: Write the minimal implementation**

Create `skills/qa-browser-test/scripts/lib/executorProbes.mjs`:

```javascript
// skills/qa-browser-test/scripts/lib/executorProbes.mjs
// Pure renderers for the Phase-1 C3 error-channel read loop and the simple C2 adversarial
// probes injected into the Stage-6 executor prompt under a flag. No I/O. (§6.4 / §6.5.)

// Pure: the C3 console/network read loop. Reality (verified): there is NO console/network
// `--clear` — only a ts high-water-mark. Record watermark -> act -> read entries with
// ts > watermark via the structured page.on path; cross-channel dups collapse downstream.
export function renderC3ReadLoopBlock() {
  return `## C3 — Error-channel capture (record runtime console/network errors)

For each scenario step that performs an action:
1. **Record a \`ts\` watermark** before the action (capture the current count of console/network
   events). There is **no console/network \`--clear\`** in playwright-cli — use the watermark only.
2. **Perform the action.**
3. **Read** console errors + network entries that arrived after the watermark, via the structured
   \`page.on('console'|'pageerror'|'requestfinished'|'requestfailed')\` capture (NOT CLI text-parsing).
4. Emit any surviving error as a **product-defect candidate** (report-only; never STOP here).
   A console JS exception → \`source: "console"\`; a network \`status>=400\` or refused request →
   \`source: "network"\`. Do not dedup during capture — dedup happens only at Stage 8/9 triage.`
}

// Pure: the simple C2 adversarial probes (no oracle needed). Known-gaps split: keep the
// affordance suppression, remove the global "confirm and STOP".
export function renderC2ProbesBlock() {
  return `## C2 — Simple adversarial probes (run after the scenario's primary operation)

- **Undo / redo then assert restore** (→ defect 5987): after the operation, Undo then Redo and
  assert the dashboard is fully restored to the pre-operation state. A mismatch is a candidate.
- **Residual sweep of the source** (→ defects 5989 / 5988): after a move/delete, sweep the SOURCE
  location and assert no residual copy of the moved/deleted object remains.
- **Config-dialog survival** (→ config half of defect 5982): open the copied widget's config dialog
  and assert it opens AND saves without error.

**Known-gaps handling (split):** KEEP the affordance suppression — if the operation matches a
catalogued Known Product Gap, run only that gap's \`confirm_hint\` check. REMOVE the global
"confirm and STOP": after confirming a gap, continue the C2 probes above; do not halt the scenario.`
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run:
```bash
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh" && nvm use && npx vitest run skills/qa-browser-test/scripts/test/executorProbes.test.mjs
```
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/executorProbes.mjs skills/qa-browser-test/scripts/test/executorProbes.test.mjs
git commit -m "feat(qa-browser-test): C3 read-loop + simple-C2 probe prompt renderers (Plan C D16)"
```

---

## Task 16: Wire the C3/C2 blocks into `buildScenarioPrompt` under a flag

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/scenarioRunner.mjs:159-274` (`buildScenarioPrompt`)
- Test: `skills/qa-browser-test/scripts/test/scenarioRunner.test.mjs` (extend)

- [ ] **Step 1: Write the failing test (append a new describe block)**

Append to `skills/qa-browser-test/scripts/test/scenarioRunner.test.mjs`:

```javascript
import { buildScenarioPrompt } from '../lib/scenarioRunner.mjs'

describe('buildScenarioPrompt — C3/C2 flag wiring (Plan C)', () => {
  const scenario = { id: 'scenario-01', title: 'one', priority: 'P1', steps: [] }
  const envInfo = { url: 'https://h', user: 'u', project: 'p' }
  const opts = { strategyTestRunDir: '/runs/st' }

  it('OFF by default: prompt contains neither the C3 read loop nor the C2 probes (back-compat)', () => {
    const prompt = buildScenarioPrompt(scenario, envInfo, '', true, '', opts)
    expect(prompt).not.toMatch(/C3 — Error-channel capture/)
    expect(prompt).not.toMatch(/C2 — Simple adversarial probes/)
  })

  it('ON: with opts.c3Enabled it injects the C3 read loop and the C2 probes', () => {
    const prompt = buildScenarioPrompt(scenario, envInfo, '', true, '', { ...opts, c3Enabled: true })
    expect(prompt).toMatch(/C3 — Error-channel capture/)
    expect(prompt).toMatch(/C2 — Simple adversarial probes/)
    expect(prompt).toMatch(/watermark/i)
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run:
```bash
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh" && nvm use && npx vitest run skills/qa-browser-test/scripts/test/scenarioRunner.test.mjs
```
Expected: FAIL — the C3/C2 blocks are absent when `c3Enabled` is true.

- [ ] **Step 3: Write the minimal implementation**

In `skills/qa-browser-test/scripts/lib/scenarioRunner.mjs`:

Add the import near the other lib imports (after the `knownProductGaps` import on line 17):

```javascript
import { renderC3ReadLoopBlock, renderC2ProbesBlock } from './executorProbes.mjs'
```

Then in `buildScenarioPrompt`, destructure the new opt — change line 160:

```javascript
  const { strategyTestRunDir } = opts
```

to:

```javascript
  const { strategyTestRunDir, c3Enabled = false } = opts
```

Build the optional block after `renderKnownGapsBlock()` is available. Add this `const` just before the `return` (after the `envBlock` assignment, around line 183):

```javascript
  const probesSection = c3Enabled
    ? `\n${renderC3ReadLoopBlock()}\n\n${renderC2ProbesBlock()}\n`
    : ''
```

Then inject `probesSection` into the returned template — change:

```javascript
${renderKnownGapsBlock()}
${transientErrorsBlock()}
```

to:

```javascript
${renderKnownGapsBlock()}
${probesSection}${transientErrorsBlock()}
```

- [ ] **Step 4: Run the test to verify it passes**

Run:
```bash
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh" && nvm use && npx vitest run skills/qa-browser-test/scripts/test/scenarioRunner.test.mjs
```
Expected: PASS. Also run the playwrightSkillRef / transient tests to confirm no prompt regression:
```bash
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh" && nvm use && npx vitest run skills/qa-browser-test/scripts/test/scenarioRunnerTransient.test.mjs skills/qa-browser-test/scripts/test/playwrightSkillRef.test.mjs
```
Expected: PASS (the default-off path leaves these byte-identical).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/scenarioRunner.mjs skills/qa-browser-test/scripts/test/scenarioRunner.test.mjs
git commit -m "feat(qa-browser-test): inject C3/C2 blocks into executor prompt under c3Enabled flag (Plan C D16)"
```

---

## Task 17: SKILL.md — update the sequential STRICT CONTRACT disclaimer

**Files:**
- Modify: `skills/qa-browser-test/SKILL.md:324`
- Test: (doc-only; verified by the full suite + a grep assertion below — no vitest test)

- [ ] **Step 1: Replace the disclaimer**

In `skills/qa-browser-test/SKILL.md`, replace the line at `:324` (the blockquote starting `> **Sequential dispatch (STRICT CONTRACT):**`). Change:

```markdown
> **Sequential dispatch (STRICT CONTRACT):** Stage 5 and Stage 6 each dispatch subagents one at a time. There is no contention on the shared session because only one subagent runs at a time. **Do NOT parallelize Stage 6 without re-evaluating this contract end-to-end.** The shared session is not safe for concurrent access — parallel lanes would produce interleaved navigation state, corrupted editor edits, and conflicting findings. The BCED-4819 parallel run was operator-driven OUTSIDE this skill; it is NOT the model here.
```

to:

```markdown
> **Dispatch contract:** By default (no `QA_BROWSER_LANES`/`QA_BROWSER_PARALLEL`) Stage 5 and Stage 6 dispatch subagents **one at a time** on the single shared session — the safe, byte-identical legacy path. **Stage 6 may run up to N concurrent per-lane sessions (`qa-<run>-w1..wN`, default 4, cap 5)** when parallel lanes are enabled, gated on the **Stage-5.5 lane preflight** (N concurrent editors + 2 concurrent scratch Save-As). Each lane is a **separate browser** on the one shared dashboard `/edit`; no lane saves to the canonical object, so lanes share no mutable state. Per-lane isolation is enforced by Plan-B primitives: each (re)dispatch writes only to `scenarios/<id>/attempts/<gen>/`, pins `QA_BROWSER_SCREENSHOT_DIR` to that attempt dir, and the commit path is single-writer (`commitLock`). On dispatch timeout the orchestrator runs `closeAndVerifyGone` (`close` + `list`, **never `kill-all`**), increments `generation`, and redispatches into a fresh attempt. If the preflight fails, lanes fall back to fewer/serial (reported). The BCED-4819 operator-driven parallel run is superseded by this in-skill contract.
```

- [ ] **Step 2: Verify the edit**

Run:
```bash
grep -n "QA_BROWSER_LANES\|closeAndVerifyGone\|attempts/<gen>" /Users/xuyin/Documents/Repository/qa-skills/skills/qa-browser-test/SKILL.md
```
Expected: matches the new blockquote text; the old "STRICT CONTRACT: sequential" / "Do NOT parallelize" sentence is gone:
```bash
grep -c "Do NOT parallelize Stage 6" /Users/xuyin/Documents/Repository/qa-skills/skills/qa-browser-test/SKILL.md
```
Expected: `0`.

- [ ] **Step 3: Commit**

```bash
git add skills/qa-browser-test/SKILL.md
git commit -m "docs(qa-browser-test): update SKILL.md dispatch contract for flag-gated parallel lanes (Plan C C/E)"
```

---

## Task 18: Full suite — confirm no regression to the 4854 baseline

**Files:** none (verification task).

- [ ] **Step 1: Run the full vitest suite**

Run:
```bash
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh" && nvm use && npm run test:vitest
```
Expected: all tests PASS, with the new Plan C tests added on top of the 4854 baseline (count rises by the new cases; **zero failures**). The pre-existing `tests/bash/eks-env-doctor.bats` cases 4–5 are unrelated to this skill and fail on `main` too — do NOT treat them as a regression (they are in the bash suite, not vitest).

- [ ] **Step 2: Targeted re-run of every touched test file (fast confirmation)**

Run:
```bash
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh" && nvm use && npx vitest run \
  skills/qa-browser-test/scripts/test/captureAdapter.test.mjs \
  skills/qa-browser-test/scripts/test/captureAdapterFixture.test.mjs \
  skills/qa-browser-test/scripts/test/defectFingerprint.test.mjs \
  skills/qa-browser-test/scripts/test/errorChannel.test.mjs \
  skills/qa-browser-test/scripts/test/productDefectStore.test.mjs \
  skills/qa-browser-test/scripts/test/sessionName.test.mjs \
  skills/qa-browser-test/scripts/test/subObjectV1.test.mjs \
  skills/qa-browser-test/scripts/test/scenarioRunnerGate.test.mjs \
  skills/qa-browser-test/scripts/test/laneScheduler.test.mjs \
  skills/qa-browser-test/scripts/test/lanePreflight.test.mjs \
  skills/qa-browser-test/scripts/test/screenshotAuditor.test.mjs \
  skills/qa-browser-test/scripts/test/executorProbes.test.mjs \
  skills/qa-browser-test/scripts/test/scenarioRunner.test.mjs
```
Expected: PASS, all files green.

- [ ] **Step 3: Commit (only if any incidental fixups were needed)**

If Step 1/2 were already green with no edits, skip. Otherwise:
```bash
git add -A && git commit -m "test(qa-browser-test): Plan C full-suite green (Plan C E17)"
```

---

## Notes on out-of-scope items (do NOT implement — Non-goals)

- **Live-golden T2 run / 5-lane==1-lane equivalence / catch-rate vs BCED-4819** — blocked on a pinned defective MSTR build + BCED-4819 report + Library creds (verdict item #5). This plan delivers code + logic tests + subprocess/structural tests only. The live preflight EXECUTION and live concurrency are exercised only in a live-golden run.
- **C1 invariant oracle + persistence probe** (Phase 2, §6.7/§6.8).
- **Plan D eval harness** (`benchmarks/adapter.mjs`, trace-replay corpus).
- **Stage-9 `--file-defects`** — report-only is the Phase-1 default.
- **Incremental `commitUnit`** — carry-forward; only required before raising the lane cap or N≫72.
- **QPO `operation_class` / `invariants.json`** — Phase 2 (C1) only.
- **Nit #2 (relative-URL fallback)** — confirmed latent; no speculative code (criterion 10).

## Subprocess-smoke-test note (criterion 17)

All Plan C logic introduced here is pure (modules with no `main` guard / CLI entry point of their own — they are imported by `runStage.mjs`, which already has subprocess smoke coverage via `runStageMarkDispatched.test.mjs` et al.). There is therefore no NEW CLI entry point requiring a dedicated `spawnSync(process.execPath, …)` smoke test in this plan. The existing `runStage` subprocess tests continue to exercise the main guard; the per-lane manifest / scheduler wiring is covered by the pure unit tests above. If the impl agent adds a `runStage` subcommand to drive parallel dispatch (e.g. `mark-lane-dispatched`), add a subprocess smoke test mirroring `runStageMarkDispatched.test.mjs` (`spawnSync(process.execPath, [RUNSTAGE, 'mark-lane-dispatched', runDir, …])`) asserting exit 0 and the expected events.jsonl append under `{ locked: true }`.

---

## Plan-B invariant checklist (must hold after implementation)

- `buildScenarioManifest` parallel branch writes to `attempts/<gen>/` (consumes `attemptResultPath`/`attemptScreenshotsDir`/`attemptDir`) — does NOT modify `unitContainer.mjs`. ✓
- Redispatch on timeout uses `laneRecovery.closeAndVerifyGone` (`close` + `list`, never `kill-all`) and bumps `generation` — the manifest builder accepts the bumped `generation`; the orchestrator (runStage wiring, out of this plan's pure scope) calls `closeAndVerifyGone`. ✓
- `commitLock` is non-reentrant: any append/reconcile reachable while the lock is held must receive `{ locked: true }`. The new pure modules do NOT append under the lock; if the impl agent wires a lock-held append (e.g. a lane-dispatch event), it MUST pass `{ locked: true }` (HANDOFF.md open-nit: `appendStartEvent` etc. lack the passthrough — add it there if used under the lock). ✓ (flagged, not triggered by this plan)
- Lock `maxAge`/`timeout` (35 min) ≥ longest in-lock subprocess — Plan C adds nothing slower inside the lock, so `commitLock.mjs` constants are unchanged. ✓
- `finding_id` is NOT re-keyed (already wired into `syncFindings`/`finalizeRun`). ✓
