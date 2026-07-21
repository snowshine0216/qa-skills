// T1 trace-replay harness (Plan D, design §6.10 / §13 T1).
//
// Deterministic, CI-runnable replay of the C1/C2/C3 detection LOGIC against a recorded
// corpus of captures + state sequences — NO live browser. It gates the detection logic
// (each High defect fires on its positive sequence; controls fire nothing). It does NOT
// gate live isolation/recovery (that is T2, blocked on a pinned defective MSTR build).
//
// Pure: every export is deterministic given its inputs. The replay reuses the SAME
// production modules the live executor drives, so a green corpus proves the shipped logic.

import { parseStructuredCapture, normalizeCapture } from '../scripts/lib/defect-detection/captureAdapter.mjs'
import { dedupeSignals, applyAllowlist, classifyIntermittency } from '../scripts/lib/defect-detection/errorChannel.mjs'
import { computeFingerprint } from '../scripts/lib/defect-detection/defectFingerprint.mjs'
import { bindInvariants, evaluateRuntimeGate } from '../scripts/lib/scenario-execution/invariantOracle.mjs'
import { mintInvId } from '../../qa-plan-orchestrator/scripts/lib/xfAudit/xfInvariants.mjs'

// ── C3 — error-channel replay ──────────────────────────────────────────────
// Replay a structured capture through the live-capability adapter + C3 pipeline.
export function replayC3(capture, allowlist = []) {
  const signals = normalizeCapture(parseStructuredCapture(capture))
  const deduped = dedupeSignals(signals)
  const { kept, suppressed } = applyAllowlist(deduped, allowlist)
  return { signals, deduped, kept, suppressed }
}

// ── C1 — invariant oracle replay (the false-positive firewall) ─────────────
// Bind invariants to the scenario by operation_class, gate each on the runtime facts,
// then (only when the gate is OPEN) compare the tracked property pre vs post. A bound +
// gated invariant whose property fails its check is a violation. A bound invariant whose
// gate is CLOSED is NEVER asserted — this is what keeps the lone-selector control clean.
const COMPARATORS = {
  unchanged: (pre, post) => pre !== post,
  expect_false: (_pre, post) => post === true,
  expect_true: (_pre, post) => post !== true,
}

export function replayC1(scenario, invariants, states = {}) {
  const facts = states.runtimeFacts ?? {}
  const pre = states.pre ?? {}
  const post = states.post ?? {}
  const bound = bindInvariants(scenario ?? {}, invariants ?? [])
  const assertions = bound.map((inv) => {
    const gated = evaluateRuntimeGate(inv.runtime_predicate, facts)
    const comparator = COMPARATORS[inv.check] ?? COMPARATORS.unchanged
    const violated = gated ? comparator(pre[inv.property], post[inv.property]) : false
    return {
      inv_id: mintInvId(inv.pattern_id, inv.invariant_index ?? 0),
      pattern_id: inv.pattern_id,
      runtime_predicate: inv.runtime_predicate,
      property: inv.property,
      gated,
      violated,
    }
  })
  return { bound, assertions, violations: assertions.filter((a) => a.violated) }
}

// ── Per-case verdict against the declarative `expect` block ────────────────
function checkExpectation(expect, observed) {
  for (const [key, want] of Object.entries(expect)) {
    const got = observed[key]
    const ok = typeof want === 'number' && typeof got === 'number'
      ? Math.abs(got - want) < 1e-9
      : got === want
    if (!ok) return { ok: false, reason: `expected ${key}=${JSON.stringify(want)}, got ${JSON.stringify(got)}` }
  }
  return { ok: true, reason: null }
}

function evalC3Case(c, allowlist) {
  const r = replayC3(c.capture, allowlist)
  const defects = r.kept.map((s) => ({
    fingerprint: computeFingerprint({ source: s.channel, signal: s, operation: c.operation }),
    channel: s.channel,
    status: s.status,
    message: s.message,
  }))
  const e = c.expect ?? {}
  const observed = {
    fired: defects.length > 0,
    count: defects.length,
    suppressedCount: r.suppressed.length,
    ...(defects[0] ? { channel: defects[0].channel, status: defects[0].status } : {}),
  }
  const want = { ...e }
  const messageMatch = want.messageMatch
  delete want.messageMatch
  const base = checkExpectation(want, observed)
  let reason = base.reason
  let ok = base.ok
  if (ok && messageMatch) {
    const re = new RegExp(messageMatch, 'i')
    if (!defects.some((d) => re.test(d.message || ''))) {
      ok = false
      reason = `no kept signal matched /${messageMatch}/i`
    }
  }
  return { key: c.key, kind: c.kind, severity: c.severity, fired: observed.fired, defects, ok, reason }
}

function evalC1Case(c) {
  const r = replayC1({ operation: c.operation }, c.invariants, c.states)
  const e = c.expect ?? {}
  const fired = r.violations.length > 0
  const want = { ...e }
  const invMatch = want.invMatch
  delete want.invMatch
  const base = checkExpectation(want, { fired })
  let ok = base.ok
  let reason = base.reason
  if (ok && invMatch && !r.violations.some((v) => v.pattern_id === invMatch)) {
    ok = false
    reason = `no violation matched pattern_id '${invMatch}'`
  }
  return { key: c.key, kind: c.kind, severity: c.severity, fired, assertions: r.assertions, violations: r.violations, ok, reason }
}

function evalIntermittencyCase(c) {
  const classified = classifyIntermittency(c.perAttempt ?? [])
  const top = classified[0] ?? null
  const e = c.expect ?? {}
  const observed = {
    fired: classified.length > 0,
    stable: top?.stable,
    reproductions: top?.reproductions,
    attempts: top?.attempts,
    confidence: top?.confidence,
  }
  const { ok, reason } = checkExpectation(e, observed)
  return { key: c.key, kind: c.kind, severity: c.severity, fired: observed.fired, classified, ok, reason }
}

export function evaluateCase(caseDef, { allowlist = [] } = {}) {
  switch (caseDef.kind) {
    case 'c3': return evalC3Case(caseDef, allowlist)
    case 'c1': return evalC1Case(caseDef)
    case 'intermittency': return evalIntermittencyCase(caseDef)
    default:
      return { key: caseDef.key, kind: caseDef.kind, fired: false, ok: false, reason: `unknown case kind: ${caseDef.kind}` }
  }
}

// ── Corpus runner ──────────────────────────────────────────────────────────
export function runT1Corpus(corpus) {
  const allowlist = corpus?.allowlist ?? []
  const cases = corpus?.cases ?? []
  const results = cases.map((c) => evaluateCase(c, { allowlist }))
  const passed = results.filter((r) => r.ok).length
  return {
    pass: results.length > 0 && passed === results.length,
    total: results.length,
    passed,
    failed: results.length - passed,
    results,
  }
}
