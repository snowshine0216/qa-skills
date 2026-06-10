# qa-browser-test Phase 1 — Defect Detection Core Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the pure detection + product-defect core for qa-browser-test's C3 error channel — schema/validator, deterministic fingerprint + evidence redaction, cross-channel dedup, expected-failure allowlist, intermittency classification, and the JSONL store — all as pure, unit-tested modules with no browser or parallelism dependency.

**Architecture:** Five small ESM modules under `skills/qa-browser-test/scripts/lib/`, each a single responsibility, pure functions with I/O isolated to the store. They consume a **normalized error-signal** shape (defined in Task 1) that a later capability-adapter plan will produce from `playwright-cli console`/`network`. This plan deliberately stops at the boundary: it never touches a browser.

**Tech Stack:** Node 22+ ESM (`.mjs`), vitest, `node:crypto` for hashing, `node:fs/promises` for the store. No external deps.

**Spec:** `docs/superpowers/specs/2026-06-10-qa-browser-test-parallel-exploratory-design.md` §6.4 (C3), §6.6 (product-defect pipeline). This plan covers the **pure-logic** parts of those sections; the live capability adapter, executor wiring, parallel sessions, and `finding_id` re-key are separate Phase-1 plans (see "Sibling plans" at the end).

---

## Decomposition note (scope check)

Phase 1 of the spec is four independently-testable subsystems. This plan is **Plan A** of four:

- **Plan A (this doc):** product-defect + C3 detection pure-logic. No browser, no parallelism.
- **Plan B:** parallel-safety contracts — per-scenario artifact ownership, `finding_id` re-key (keeping `captured_at` as sort key), fenced recovery, `flock` single-writer commit.
- **Plan C:** per-lane sessions + round-robin scheduler + Stage-5.5 preflight + C3/C2 executor wiring (incl. the live capability adapter that records the `playwright-cli console`/`network` shape as its first task).
- **Plan D:** T1 trace-replay eval harness (replaces the stub `benchmarks/adapter.mjs`).

Each produces working, testable software on its own. Plan A has zero dependencies on B/C/D and is the foundation they consume.

---

## File structure

| File | Responsibility |
|---|---|
| `skills/qa-browser-test/scripts/lib/errorSignal.mjs` | The normalized `ErrorSignal` shape + `signalKey()` canonical identity (Task 1) |
| `skills/qa-browser-test/scripts/lib/productDefect.mjs` | Product-defect schema, severity enum, `validateProductDefect()` (Task 2) |
| `skills/qa-browser-test/scripts/lib/defectFingerprint.mjs` | Deterministic `computeFingerprint()` + `redactEvidence()` (Task 3) |
| `skills/qa-browser-test/scripts/lib/errorChannel.mjs` | `dedupeSignals()`, `applyAllowlist()`, `classifyIntermittency()` (Tasks 4–5) |
| `skills/qa-browser-test/scripts/lib/productDefectStore.mjs` | `appendDefect()` / `readDefects()` JSONL I/O (Task 6) |
| `skills/qa-browser-test/scripts/test/*.test.mjs` | One test file per module |

All modules are pure except `productDefectStore.mjs` (the single I/O edge).

---

### Task 1: Normalized error signal + canonical identity

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/errorSignal.mjs`
- Test: `skills/qa-browser-test/scripts/test/errorSignal.test.mjs`

The `ErrorSignal` is the internal shape the live adapter (Plan C) maps `playwright-cli` output into. `signalKey()` is the cross-channel identity: a console "Failed to load .../api/x 500" and a network 500 to `/api/x` must collapse to the **same** key so dedup (Task 4) treats them as one failure.

- [ ] **Step 1: Write the failing test**

```javascript
// skills/qa-browser-test/scripts/test/errorSignal.test.mjs
import { describe, it, expect } from 'vitest'
import { signalKey } from '../lib/errorSignal.mjs'

describe('signalKey', () => {
  it('keys console and network signals for the same failed url+status identically', () => {
    const consoleSig = {
      channel: 'console', level: 'error', url: 'https://h.example/api/x',
      status: 500, message: 'Failed to load resource: 500 (Internal Server Error) https://h.example/api/x', ts: 10,
    }
    const networkSig = {
      channel: 'network', level: 'error', url: 'https://h.example/api/x',
      status: 500, message: 'Internal Server Error', ts: 12,
    }
    expect(signalKey(consoleSig)).toBe(signalKey(networkSig))
  })

  it('ignores query-string ordering and trailing slashes in the url', () => {
    const a = { channel: 'network', level: 'error', url: 'https://h/api?b=2&a=1', status: 400, message: 'x', ts: 1 }
    const b = { channel: 'network', level: 'error', url: 'https://h/api/?a=1&b=2', status: 400, message: 'y', ts: 2 }
    expect(signalKey(a)).toBe(signalKey(b))
  })

  it('distinguishes different statuses on the same url', () => {
    const a = { channel: 'network', level: 'error', url: 'https://h/api', status: 400, message: 'x', ts: 1 }
    const b = { channel: 'network', level: 'error', url: 'https://h/api', status: 500, message: 'x', ts: 2 }
    expect(signalKey(a)).not.toBe(signalKey(b))
  })

  it('keys console-only errors (no url/status) by normalized message', () => {
    const a = { channel: 'console', level: 'error', url: '', status: null, message: 'AG.getFilterType is not a function', ts: 1 }
    const b = { channel: 'console', level: 'error', url: '', status: null, message: '  AG.getFilterType is not a function  ', ts: 9 }
    expect(signalKey(a)).toBe(signalKey(b))
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/errorSignal.test.mjs`
Expected: FAIL — `Failed to resolve import "../lib/errorSignal.mjs"`.

- [ ] **Step 3: Write minimal implementation**

```javascript
// skills/qa-browser-test/scripts/lib/errorSignal.mjs
// The normalized error-signal shape consumed by the C3 detection logic.
// A live capability adapter (Plan C) maps playwright-cli console/network output into this shape.
//
// ErrorSignal = {
//   channel: 'console' | 'network',
//   level:   'error' | 'warning' | 'info',
//   url:     string,            // request url (network) or source url (console); '' if none
//   status:  number | null,     // HTTP status (network) or null (console)
//   message: string,            // console text or network failure text
//   ts:      number,            // millisecond timestamp / monotonic order
// }

function canonicalUrl(rawUrl) {
  if (!rawUrl) return ''
  let parsed
  try {
    parsed = new URL(rawUrl)
  } catch {
    return rawUrl.trim().replace(/\/+$/, '')
  }
  const params = [...parsed.searchParams.entries()].sort(([a], [b]) => a.localeCompare(b))
  const query = params.map(([k, v]) => `${k}=${v}`).join('&')
  const path = parsed.pathname.replace(/\/+$/, '')
  return `${parsed.origin}${path}${query ? `?${query}` : ''}`
}

function normalizeMessage(message) {
  return (message || '').trim().replace(/\s+/g, ' ').toLowerCase()
}

// Canonical cross-channel identity. When a url+status pair is present it dominates
// (so console and network reports of the same failed request collapse). Otherwise
// fall back to the normalized message (console-only JS exceptions).
export function signalKey(signal) {
  const url = canonicalUrl(signal.url)
  if (url && signal.status != null) {
    return `req:${url}:${signal.status}`
  }
  if (url) return `req:${url}:na`
  return `msg:${normalizeMessage(signal.message)}`
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/errorSignal.test.mjs`
Expected: PASS (4 passed).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/errorSignal.mjs skills/qa-browser-test/scripts/test/errorSignal.test.mjs
git commit -m "feat(qa-browser-test): normalized error-signal shape + canonical signalKey (Phase 1 C3)"
```

---

### Task 2: Product-defect schema + validator

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/productDefect.mjs`
- Test: `skills/qa-browser-test/scripts/test/productDefect.test.mjs`

A product defect is a first-class, validated record (spec §6.6) — distinct from a knowledge finding. The validator enforces required fields, the severity enum, and a non-empty fingerprint, and defaults `triage_state` to `new`.

- [ ] **Step 1: Write the failing test**

```javascript
// skills/qa-browser-test/scripts/test/productDefect.test.mjs
import { describe, it, expect } from 'vitest'
import { validateProductDefect, SEVERITIES, TRIAGE_STATES } from '../lib/productDefect.mjs'

const base = {
  detected_at: '2026-06-10T00:00:00.000Z',
  scenario_id: 'scenario-001',
  severity: 'high',
  title: 'JS error on copy with filter',
  fingerprint: 'abc123',
  source: 'console',
  observed: 'AG.getFilterType is not a function',
  expected: 'no console error',
  evidence: { screenshots: [], console: ['AG.getFilterType is not a function'], network: [] },
}

describe('validateProductDefect', () => {
  it('accepts a complete record and defaults triage_state to new', () => {
    const out = validateProductDefect(base)
    expect(out.triage_state).toBe('new')
    expect(out.scenario_id).toBe('scenario-001')
  })

  it('throws on a missing required field', () => {
    const { title, ...noTitle } = base
    expect(() => validateProductDefect(noTitle)).toThrow(/title/)
  })

  it('throws on an invalid severity', () => {
    expect(() => validateProductDefect({ ...base, severity: 'urgent' })).toThrow(/severity/)
  })

  it('throws on an empty fingerprint', () => {
    expect(() => validateProductDefect({ ...base, fingerprint: '' })).toThrow(/fingerprint/)
  })

  it('rejects an invalid explicit triage_state', () => {
    expect(() => validateProductDefect({ ...base, triage_state: 'maybe' })).toThrow(/triage_state/)
  })

  it('exposes the enums', () => {
    expect(SEVERITIES).toContain('high')
    expect(TRIAGE_STATES).toContain('new')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/productDefect.test.mjs`
Expected: FAIL — cannot resolve `../lib/productDefect.mjs`.

- [ ] **Step 3: Write minimal implementation**

```javascript
// skills/qa-browser-test/scripts/lib/productDefect.mjs
// Product-defect record schema + validator (spec §6.6). Pure; no I/O.

export const SEVERITIES = Object.freeze(['critical', 'high', 'medium', 'low'])
export const TRIAGE_STATES = Object.freeze(['new', 'confirmed', 'duplicate', 'filed', 'dismissed'])

const REQUIRED_FIELDS = Object.freeze([
  'detected_at', 'scenario_id', 'severity', 'title',
  'fingerprint', 'source', 'observed', 'expected', 'evidence',
])

function fail(field, reason) {
  const err = new Error(`invalid product defect: ${field} ${reason}`)
  err.code = 'INVALID_PRODUCT_DEFECT'
  err.field = field
  return err
}

export function validateProductDefect(raw) {
  const input = raw && typeof raw === 'object' ? raw : {}
  for (const field of REQUIRED_FIELDS) {
    const value = input[field]
    const empty = value == null
      || (typeof value === 'string' && value.trim() === '')
    if (empty) throw fail(field, 'is required')
  }
  if (!SEVERITIES.includes(input.severity)) {
    throw fail('severity', `must be one of ${SEVERITIES.join(', ')}`)
  }
  const triage = input.triage_state ?? 'new'
  if (!TRIAGE_STATES.includes(triage)) {
    throw fail('triage_state', `must be one of ${TRIAGE_STATES.join(', ')}`)
  }
  return { ...input, triage_state: triage }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/productDefect.test.mjs`
Expected: PASS (6 passed).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/productDefect.mjs skills/qa-browser-test/scripts/test/productDefect.test.mjs
git commit -m "feat(qa-browser-test): product-defect schema + validator (Phase 1 C4)"
```

---

### Task 3: Deterministic fingerprint + evidence redaction

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/defectFingerprint.mjs`
- Test: `skills/qa-browser-test/scripts/test/defectFingerprint.test.mjs`

`computeFingerprint` must be deterministic (same inputs → same hash) for in-run dedup and dedup-against-defect-report-at-triage. `redactEvidence` strips credentials/session tokens/internal hostnames before a defect is persisted. `invId` is optional (only present for Phase-2 C1 invariant defects); when absent it must not change the hash basis arbitrarily.

- [ ] **Step 1: Write the failing test**

```javascript
// skills/qa-browser-test/scripts/test/defectFingerprint.test.mjs
import { describe, it, expect } from 'vitest'
import { computeFingerprint, redactEvidence } from '../lib/defectFingerprint.mjs'

describe('computeFingerprint', () => {
  const signal = { channel: 'network', level: 'error', url: 'https://h/api', status: 500, message: 'boom', ts: 1 }

  it('is deterministic for identical inputs', () => {
    const a = computeFingerprint({ source: 'network', signal, operation: 'Copy To' })
    const b = computeFingerprint({ source: 'network', signal, operation: 'Copy To' })
    expect(a).toBe(b)
  })

  it('ignores signal timestamp (ts) so re-observation does not change identity', () => {
    const a = computeFingerprint({ source: 'network', signal: { ...signal, ts: 1 }, operation: 'Copy To' })
    const b = computeFingerprint({ source: 'network', signal: { ...signal, ts: 999 }, operation: 'Copy To' })
    expect(a).toBe(b)
  })

  it('differs when operation differs', () => {
    const a = computeFingerprint({ source: 'network', signal, operation: 'Copy To' })
    const b = computeFingerprint({ source: 'network', signal, operation: 'Move To' })
    expect(a).not.toBe(b)
  })

  it('incorporates invId when present', () => {
    const a = computeFingerprint({ source: 'invariant', signal, operation: 'Copy To' })
    const b = computeFingerprint({ source: 'invariant', signal, operation: 'Copy To', invId: 'INV-7' })
    expect(a).not.toBe(b)
  })
})

describe('redactEvidence', () => {
  it('redacts password query params', () => {
    expect(redactEvidence('GET /login?user=a&password=secret123 200')).not.toContain('secret123')
  })

  it('redacts internal lab hostnames', () => {
    const out = redactEvidence('failed https://tec-l-1183620.labs.microstrategy.com/api 500')
    expect(out).not.toContain('tec-l-1183620.labs.microstrategy.com')
    expect(out).toContain('[REDACTED_HOST]')
  })

  it('redacts bearer/session tokens', () => {
    expect(redactEvidence('authorization: Bearer abc.def.ghi')).not.toContain('abc.def.ghi')
  })

  it('leaves benign text unchanged', () => {
    expect(redactEvidence('AG.getFilterType is not a function')).toBe('AG.getFilterType is not a function')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/defectFingerprint.test.mjs`
Expected: FAIL — cannot resolve `../lib/defectFingerprint.mjs`.

- [ ] **Step 3: Write minimal implementation**

```javascript
// skills/qa-browser-test/scripts/lib/defectFingerprint.mjs
// Deterministic defect fingerprint + evidence redaction. Pure; no I/O.
import { createHash } from 'node:crypto'
import { signalKey } from './errorSignal.mjs'

// Stable identity of a defect: source + the signal's canonical key + operation [+ invId].
// Deliberately excludes ts and free-text message wording so re-observation / minor
// wording drift does not fork the fingerprint.
export function computeFingerprint({ source, signal, operation, invId }) {
  const basis = JSON.stringify({
    source: source ?? '',
    signal: signal ? signalKey(signal) : '',
    operation: operation ?? '',
    invId: invId ?? '',
  })
  return createHash('sha1').update(basis).digest('hex')
}

const REDACTIONS = [
  // password / pass / pwd query params or key=value
  [/\b(pass(?:word)?|pwd)=[^&\s"']+/gi, '$1=[REDACTED]'],
  // bearer / authorization tokens
  [/\bBearer\s+[A-Za-z0-9._~+/-]+=*/g, 'Bearer [REDACTED]'],
  [/\b(authorization|x-mstr-authtoken|cookie)\s*:\s*[^\s,;]+/gi, '$1: [REDACTED]'],
  // internal lab hostnames (e.g. tec-l-1183620.labs.microstrategy.com)
  [/\b[\w-]+\.labs\.microstrategy\.com\b/gi, '[REDACTED_HOST]'],
  // bare internal IPv4 (10.x / 192.168.x)
  [/\b(?:10|192\.168)(?:\.\d{1,3}){2,3}\b/g, '[REDACTED_IP]'],
]

export function redactEvidence(text) {
  if (typeof text !== 'string') return text
  return REDACTIONS.reduce((acc, [re, repl]) => acc.replace(re, repl), text)
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/defectFingerprint.test.mjs`
Expected: PASS (8 passed).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/defectFingerprint.mjs skills/qa-browser-test/scripts/test/defectFingerprint.test.mjs
git commit -m "feat(qa-browser-test): deterministic defect fingerprint + evidence redaction (Phase 1)"
```

---

### Task 4: Cross-channel dedup + expected-failure allowlist

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/errorChannel.mjs`
- Test: `skills/qa-browser-test/scripts/test/errorChannel.test.mjs`

`dedupeSignals` collapses signals sharing a `signalKey` into one, tallying `occurrences` and the set of `channels`. `applyAllowlist` suppresses signals matching a conservative, **per-entry-scoped** rule and returns the kept signals plus an auditable `suppressed` log (matched rule + raw signal); unknown → kept (spec §6.4).

- [ ] **Step 1: Write the failing test**

```javascript
// skills/qa-browser-test/scripts/test/errorChannel.test.mjs
import { describe, it, expect } from 'vitest'
import { dedupeSignals, applyAllowlist } from '../lib/errorChannel.mjs'

const netErr = { channel: 'network', level: 'error', url: 'https://h/api/x', status: 500, message: 'boom', ts: 5 }
const consoleEcho = { channel: 'console', level: 'error', url: 'https://h/api/x', status: 500, message: 'Failed to load 500', ts: 6 }
const jsErr = { channel: 'console', level: 'error', url: '', status: null, message: 'AG.getFilterType is not a function', ts: 7 }

describe('dedupeSignals', () => {
  it('collapses the same failure seen in console and network into one, tallying channels', () => {
    const out = dedupeSignals([netErr, consoleEcho, jsErr])
    expect(out).toHaveLength(2)
    const collapsed = out.find((s) => s.url === 'https://h/api/x')
    expect(collapsed.occurrences).toBe(2)
    expect([...collapsed.channels].sort()).toEqual(['console', 'network'])
  })

  it('keeps the earliest ts as the representative', () => {
    const [first] = dedupeSignals([{ ...netErr, ts: 9 }, { ...netErr, ts: 2 }])
    expect(first.ts).toBe(2)
  })
})

describe('applyAllowlist', () => {
  const allow = [
    { id: 'telemetry', urlPattern: '/telemetry/', reason: 'known analytics beacon' },
  ]

  it('suppresses a matching signal and logs the matched rule + raw signal', () => {
    const beacon = { channel: 'network', level: 'error', url: 'https://h/telemetry/collect', status: 503, message: 'x', ts: 1 }
    const { kept, suppressed } = applyAllowlist([beacon, jsErr], allow)
    expect(kept).toHaveLength(1)
    expect(kept[0].message).toContain('AG.getFilterType')
    expect(suppressed).toHaveLength(1)
    expect(suppressed[0].rule.id).toBe('telemetry')
    expect(suppressed[0].signal.url).toContain('/telemetry/')
  })

  it('keeps unknown signals (unknown is never suppressed)', () => {
    const { kept, suppressed } = applyAllowlist([jsErr], allow)
    expect(kept).toHaveLength(1)
    expect(suppressed).toHaveLength(0)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/errorChannel.test.mjs`
Expected: FAIL — cannot resolve `../lib/errorChannel.mjs`.

- [ ] **Step 3: Write minimal implementation**

```javascript
// skills/qa-browser-test/scripts/lib/errorChannel.mjs
// C3 detection logic: cross-channel dedup + expected-failure allowlist + intermittency.
// Pure; no I/O.
import { signalKey } from './errorSignal.mjs'

// Collapse signals that share a canonical key into one representative (earliest ts),
// tallying how many raw signals and which channels reported it.
export function dedupeSignals(signals) {
  const byKey = new Map()
  for (const sig of signals) {
    const key = signalKey(sig)
    const existing = byKey.get(key)
    if (!existing) {
      byKey.set(key, { ...sig, occurrences: 1, channels: new Set([sig.channel]) })
      continue
    }
    const representative = sig.ts < existing.ts ? { ...sig } : {}
    byKey.set(key, {
      ...existing,
      ...representative,
      occurrences: existing.occurrences + 1,
      channels: new Set([...existing.channels, sig.channel]),
    })
  }
  return [...byKey.values()]
}

// Conservative, per-entry-scoped suppression. A rule matches if the signal url includes
// rule.urlPattern (when given) AND/OR the message matches rule.messagePattern (when given).
// Anything not matched is KEPT. Every suppression is logged with the matched rule + raw signal.
function ruleMatches(rule, signal) {
  const urlOk = rule.urlPattern ? (signal.url || '').includes(rule.urlPattern) : true
  const msgOk = rule.messagePattern ? new RegExp(rule.messagePattern).test(signal.message || '') : true
  const hasCriterion = rule.urlPattern != null || rule.messagePattern != null
  return hasCriterion && urlOk && msgOk
}

export function applyAllowlist(signals, allowlist = []) {
  const kept = []
  const suppressed = []
  for (const sig of signals) {
    const rule = allowlist.find((r) => ruleMatches(r, sig))
    if (rule) suppressed.push({ rule, signal: sig })
    else kept.push(sig)
  }
  return { kept, suppressed }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/errorChannel.test.mjs`
Expected: PASS (4 passed).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/errorChannel.mjs skills/qa-browser-test/scripts/test/errorChannel.test.mjs
git commit -m "feat(qa-browser-test): cross-channel dedup + auditable allowlist (Phase 1 C3)"
```

---

### Task 5: Intermittency classifier

**Files:**
- Modify: `skills/qa-browser-test/scripts/lib/errorChannel.mjs` (add `classifyIntermittency`)
- Modify: `skills/qa-browser-test/scripts/test/errorChannel.test.mjs` (add a describe block)

Transients must be **retained**, not dropped (spec §6.4): given per-attempt signal sets across N retries, a signal seen in fewer than N attempts becomes an intermittent candidate with `{reproductions, attempts, confidence}`; seen in all N → `stable`.

- [ ] **Step 1: Write the failing test (append to the existing file)**

```javascript
// append to skills/qa-browser-test/scripts/test/errorChannel.test.mjs
import { classifyIntermittency } from '../lib/errorChannel.mjs'

describe('classifyIntermittency', () => {
  const mk = (url) => ({ channel: 'network', level: 'error', url, status: 500, message: 'x', ts: 1 })

  it('marks a failure seen in every attempt as stable (confidence 1)', () => {
    const out = classifyIntermittency([[mk('https://h/a')], [mk('https://h/a')], [mk('https://h/a')]])
    expect(out).toHaveLength(1)
    expect(out[0].stable).toBe(true)
    expect(out[0].attempts).toBe(3)
    expect(out[0].reproductions).toBe(3)
    expect(out[0].confidence).toBeCloseTo(1)
  })

  it('marks a failure seen in some attempts as an intermittent candidate', () => {
    const out = classifyIntermittency([[mk('https://h/b')], [], [mk('https://h/b')]])
    expect(out).toHaveLength(1)
    expect(out[0].stable).toBe(false)
    expect(out[0].reproductions).toBe(2)
    expect(out[0].attempts).toBe(3)
    expect(out[0].confidence).toBeCloseTo(2 / 3)
  })

  it('returns nothing when no attempt produced a signal', () => {
    expect(classifyIntermittency([[], [], []])).toEqual([])
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/errorChannel.test.mjs`
Expected: FAIL — `classifyIntermittency is not a function`.

- [ ] **Step 3: Add the implementation (append to errorChannel.mjs)**

```javascript
// append to skills/qa-browser-test/scripts/lib/errorChannel.mjs

// Given an array of per-attempt signal arrays (one entry per retry), classify each distinct
// failure by how reproducibly it appeared. Retained, never dropped: a < all-attempts signal
// is an intermittent candidate with a confidence ratio.
export function classifyIntermittency(perAttemptSignals) {
  const attempts = perAttemptSignals.length
  if (attempts === 0) return []
  const reproByKey = new Map()
  for (const attemptSignals of perAttemptSignals) {
    const seenThisAttempt = new Set()
    for (const sig of dedupeSignals(attemptSignals)) {
      const key = signalKey(sig)
      if (seenThisAttempt.has(key)) continue
      seenThisAttempt.add(key)
      const entry = reproByKey.get(key) ?? { signal: sig, reproductions: 0 }
      entry.reproductions += 1
      reproByKey.set(key, entry)
    }
  }
  return [...reproByKey.values()].map(({ signal, reproductions }) => ({
    signal,
    attempts,
    reproductions,
    confidence: reproductions / attempts,
    stable: reproductions === attempts,
  }))
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/errorChannel.test.mjs`
Expected: PASS (7 passed — 4 prior + 3 new).

- [ ] **Step 5: Commit**

```bash
git add skills/qa-browser-test/scripts/lib/errorChannel.mjs skills/qa-browser-test/scripts/test/errorChannel.test.mjs
git commit -m "feat(qa-browser-test): retain transients as intermittent candidates (Phase 1 C3)"
```

---

### Task 6: Product-defect JSONL store (the I/O edge)

**Files:**
- Create: `skills/qa-browser-test/scripts/lib/productDefectStore.mjs`
- Test: `skills/qa-browser-test/scripts/test/productDefectStore.test.mjs`

The only I/O module. `appendDefect` validates then appends one JSON line (creating the file/dir if needed). `readDefects` parses all lines. Uses a real temp dir in the test (per CLAUDE.md: integration at I/O boundaries may use `mkdtempSync`, not mocks).

- [ ] **Step 1: Write the failing test**

```javascript
// skills/qa-browser-test/scripts/test/productDefectStore.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { appendDefect, readDefects } from '../lib/productDefectStore.mjs'

let dir
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'pd-')) })
afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

const base = {
  detected_at: '2026-06-10T00:00:00.000Z', scenario_id: 'scenario-001', severity: 'high',
  title: 'JS error', fingerprint: 'fp1', source: 'console', observed: 'boom', expected: 'no error',
  evidence: { screenshots: [], console: ['boom'], network: [] },
}

describe('productDefectStore', () => {
  it('appends validated records and reads them back', async () => {
    const file = join(dir, 'nested', 'product_defects.jsonl')
    await appendDefect(file, base)
    await appendDefect(file, { ...base, fingerprint: 'fp2', title: 'second' })
    const records = await readDefects(file)
    expect(records).toHaveLength(2)
    expect(records[0].triage_state).toBe('new')
    expect(records[1].title).toBe('second')
  })

  it('throws (and writes nothing) on an invalid record', async () => {
    const file = join(dir, 'product_defects.jsonl')
    await expect(appendDefect(file, { ...base, severity: 'nope' })).rejects.toThrow(/severity/)
    expect(await readDefects(file)).toEqual([])
  })

  it('readDefects returns [] for a missing file', async () => {
    expect(await readDefects(join(dir, 'absent.jsonl'))).toEqual([])
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run skills/qa-browser-test/scripts/test/productDefectStore.test.mjs`
Expected: FAIL — cannot resolve `../lib/productDefectStore.mjs`.

- [ ] **Step 3: Write minimal implementation**

```javascript
// skills/qa-browser-test/scripts/lib/productDefectStore.mjs
// The single I/O edge for product defects: append-validated / read-all JSONL.
import { appendFile, readFile, mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'
import { validateProductDefect } from './productDefect.mjs'

export async function appendDefect(filePath, record) {
  const validated = validateProductDefect(record) // throws before any write
  await mkdir(dirname(filePath), { recursive: true })
  await appendFile(filePath, `${JSON.stringify(validated)}\n`, 'utf8')
  return validated
}

export async function readDefects(filePath) {
  let raw
  try {
    raw = await readFile(filePath, 'utf8')
  } catch (err) {
    if (err.code === 'ENOENT') return []
    throw err
  }
  return raw.split('\n').filter((line) => line.trim()).map((line) => JSON.parse(line))
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run skills/qa-browser-test/scripts/test/productDefectStore.test.mjs`
Expected: PASS (3 passed).

- [ ] **Step 5: Run the whole module suite + commit**

Run: `npx vitest run skills/qa-browser-test/scripts/test/errorSignal.test.mjs skills/qa-browser-test/scripts/test/productDefect.test.mjs skills/qa-browser-test/scripts/test/defectFingerprint.test.mjs skills/qa-browser-test/scripts/test/errorChannel.test.mjs skills/qa-browser-test/scripts/test/productDefectStore.test.mjs`
Expected: PASS (all 5 files, 25 tests).

```bash
git add skills/qa-browser-test/scripts/lib/productDefectStore.mjs skills/qa-browser-test/scripts/test/productDefectStore.test.mjs
git commit -m "feat(qa-browser-test): product-defect JSONL store (Phase 1 C4)"
```

---

## Self-review

**Spec coverage (§6.4 / §6.6 pure-logic):**
- Capability-adapter normalized shape → `errorSignal.mjs` (Task 1). *The live adapter that maps `playwright-cli console`/`network` into this shape is Plan C (needs a browser to record the real output).*
- Cross-channel dedup → Task 4. Expected-failure allowlist (conservative, per-entry-scoped, audited `suppressed` log, unknown→kept) → Task 4. Transients retained as intermittent candidates → Task 5.
- Product-defect schema/validator/severity/triage → Task 2. Deterministic fingerprint (excludes ts/wording) → Task 3. Evidence redaction → Task 3. JSONL artifact → Task 6.
- **Out of this plan (by design):** the live console/network read loop, executor wiring, `finding_id` re-key, per-lane sessions, the `--file-defects` Stage-9 path, and defect-report dedup-at-triage (Plan B/C + a Stage-9 plan).

**Placeholder scan:** none — every step has complete code + exact run command + expected result.

**Type consistency:** `signalKey` (Task 1) is imported by Tasks 3, 4, 5. The `ErrorSignal` field set (`channel/level/url/status/message/ts`) is identical across all tasks. `computeFingerprint({source, signal, operation, invId})` (Task 3) matches the defect record's `source`/`fingerprint`/`inv_id` fields (Task 2). `validateProductDefect` (Task 2) is the single validator called by `appendDefect` (Task 6). `dedupeSignals` is reused by `classifyIntermittency` (Task 5).

---

## Sibling plans (Phase 1, written next on request)
- **Plan B — parallel-safety contracts:** per-scenario artifact ownership under `attempts/<gen>/`; `finding_id` re-key across `findingSchema`/`consolidator`/`findingsSync`/`sessionRunner.finalizeRun` (keep `captured_at` as sort key) + back-fill; fenced recovery (`close`+verify, generation); `flock` single-writer commit.
- **Plan C — sessions + scheduler + executor wiring:** Stage-5.5 lane preflight (N editors + 2 concurrent scratch Save-As); per-lane sessions; round-robin (keep prerequisite gate); the **live capability adapter** (first task: record real `playwright-cli console`/`network` JSON, then write the normalizer into `ErrorSignal`); C3 + simple-C2 (undo/residual/config) executor-prompt wiring.
- **Plan D — eval harness:** replace the stub `benchmarks/adapter.mjs`; state-sequenced T1 trace-replay over the Plan-A detection logic; live-golden + holdout scaffolding.

---

## Execution Handoff

Plan complete and saved to `docs/superpowers/plans/2026-06-10-qa-browser-test-phase1-defect-detection.md`. Two execution options:

1. **Subagent-Driven (recommended)** — a fresh subagent per task, review between tasks, fast iteration.
2. **Inline Execution** — execute tasks in this session with checkpoints for review.

Which approach?
