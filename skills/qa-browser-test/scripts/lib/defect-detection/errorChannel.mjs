// skills/qa-browser-test/scripts/lib/defect-detection/errorChannel.mjs
// C3 detection logic: cross-channel dedup + expected-failure allowlist + intermittency.
// Pure; no I/O.
import { signalKey } from './errorSignal.mjs'

const signalOrderKey = (signal) => [
  signal.channel, signal.url, signal.status ?? '', signal.message,
].join('\u0000')

const earlierRepresentative = (signal, existing) =>
  signal.ts < existing.ts ||
  (signal.ts === existing.ts && signalOrderKey(signal).localeCompare(signalOrderKey(existing)) < 0)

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
    const representative = earlierRepresentative(sig, existing) ? { ...sig } : {}
    byKey.set(key, {
      ...existing,
      ...representative,
      occurrences: existing.occurrences + 1,
      channels: new Set([...existing.channels, sig.channel].sort()),
    })
  }
  return [...byKey.values()]
}

// Compile a message predicate from a pattern string. Returns () => true when no pattern,
// () => false when the pattern is an invalid regex (malformed rule never matches → signal kept).
function compileMessageTest(pattern) {
  if (!pattern) return () => true
  try {
    const re = new RegExp(pattern)
    return (msg) => re.test(msg || '')
  } catch {
    return () => false // malformed pattern never matches → signal is kept
  }
}

// Conservative, per-entry-scoped suppression. A rule matches when every provided criterion
// (urlPattern and/or messagePattern when present) matches the signal — strict AND semantics.
// Anything not matched is KEPT. Every suppression is returned in the suppressed[] array.
function ruleMatches(rule, signal) {
  const urlOk = rule.urlPattern ? (signal.url || '').includes(rule.urlPattern) : true
  const msgOk = compileMessageTest(rule.messagePattern)(signal.message)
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
      reproByKey.set(key, { ...entry, reproductions: entry.reproductions + 1 })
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
