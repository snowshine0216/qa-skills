// Failure signals of a Case, each with the console line it came from, plus retry
// consistency as a signal id (`retry-consistent|flaky|single`), so `case.signals`
// keeps the contract shape `[{ id, evidence }]`. Pure.
import { isJobLevelTcId, isResolved } from '../../../../../../lib/qa-review/index.mjs'
import { failedChildren, parseMultijob } from './parse/multijob.mjs'
import { consoleSource } from './parse/lines.mjs'
import { LINE_SIGNALS, findApi5xx, findLineSignal, findNetwork } from './signalPatterns.mjs'
import { caseLines, indexConsole, passedLive } from './signalScope.mjs'
import { normalizeMessage } from './signature.mjs'

export { indexConsole }

export const RETRY_IDS = Object.freeze(['retry-consistent', 'retry-flaky', 'retry-single'])

export const SIGNAL_IDS = Object.freeze([
  'invalid-selector', 'element-not-found', 'stale-element', 'error-dialog', 'api-5xx', 'screenshot-mismatch',
  'assertion-data', 'type-error', 'timeout', 'network', 'trigger-failed', 'npm-install-failed', 'worker-crash',
  'multijob-parent', ...RETRY_IDS,
])

/** 'consistent' (every attempt's normalized first message equal), 'flaky' (a pass, or messages differ), 'single'. */
export const retryConsistency = (attempts, passed = false) => {
  if (passed || attempts.some((a) => a.outcome === 'passed')) return 'flaky'
  if (attempts.length <= 1) return 'single'
  const first = normalizeMessage(attempts[0].message)
  return attempts.every((a) => normalizeMessage(a.message) === first) ? 'consistent' : 'flaky'
}

const baseUrlOf = (kase) => (isResolved(kase.baseUrl) ? kase.baseUrl.value : null)

// A job-level case of a MultiJob whose console lists failed children.
const multijobLine = (kase, index) => {
  if (!isJobLevelTcId(kase.tcId, kase.job)) return null
  return failedChildren(parseMultijob(index.lines).children)[0]?.line ?? null
}

const detectors = (kase, index, lines) => ({
  ...Object.fromEntries(Object.keys(LINE_SIGNALS).map((id) => [id, () => findLineSignal(id, lines)])),
  'api-5xx': () => findApi5xx(lines),
  network: () => findNetwork(lines, baseUrlOf(kase)),
  'multijob-parent': () => multijobLine(kase, index),
})

const retrySignal = (kase, index, lines) => {
  const passed = index ? passedLive(kase, index) : false
  const id = `retry-${retryConsistency(kase.attempts ?? [], passed)}`
  return { id, evidence: lines.length > 0 ? consoleSource(lines[0].line) : 'attempts' }
}

/**
 * Signals of one Case from its own console lines (see signalScope.mjs).
 * @param kase a Case (tcId, job, attempts, baseUrl)
 * @param consoleText the Case's console, or null when it was unreadable
 * @param index optional indexConsole(consoleText), shared across the console's Cases
 * @returns {{ id: string, evidence: string }[]} in SIGNAL_IDS order
 */
export const signalsFor = (kase, consoleText, index = typeof consoleText === 'string' ? indexConsole(consoleText) : null) => {
  if (!index) return [retrySignal(kase, null, [])]
  const lines = caseLines(kase, index)
  const found = Object.entries(detectors(kase, index, lines))
    .map(([id, detect]) => ({ id, line: detect() }))
    .filter((s) => s.line !== null)
    .map((s) => ({ id: s.id, evidence: consoleSource(s.line) }))
  const signals = [...found, retrySignal(kase, index, lines)]
  return signals.toSorted((a, b) => SIGNAL_IDS.indexOf(a.id) - SIGNAL_IDS.indexOf(b.id))
}

/** The Cases of one console with their signals set (new objects; the input is not touched). */
export const withSignals = (cases, consoleText) => {
  const index = typeof consoleText === 'string' ? indexConsole(consoleText) : null
  return cases.map((kase) => ({ ...kase, signals: signalsFor(kase, consoleText, index) }))
}
