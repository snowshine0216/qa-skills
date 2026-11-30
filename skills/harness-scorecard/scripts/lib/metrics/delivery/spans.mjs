// A feature's spans and loop-backs (SPEC-feature-delivery §5, METRICS-CATALOG "Feature delivery").
// Pure. Facts are a delivery-feature row's facts (readers/delivery/features.mjs). A span is measured
// from the recorded instants only, never estimated: { status: 'measured', days, reason } |
// { status: 'pending' | 'left-out', reason }, reason = { code, text }.
const DAY_MS = 86400000

const lower = (name) => (typeof name === 'string' ? name.trim().toLowerCase() : '')

// from / to: the facts fields of the span's two ends; the names are the reason's words.
export const LEAD = Object.freeze({ id: 'lead', from: 'firstInProgress', to: 'firstDoneOrValidated', fromName: 'In Progress', toName: 'Done or Validated' })
export const STAGES = Object.freeze([
  { id: 'dev', from: 'firstInProgress', to: 'firstReadyForValidation', fromName: 'In Progress', toName: 'Ready For Validation' },
  { id: 'wait', from: 'firstReadyForValidation', to: 'firstValidationInProgress', fromName: 'Ready For Validation', toName: 'Validation In Progress' },
  { id: 'validation', from: 'firstValidationInProgress', to: 'firstDoneOrValidated', fromName: 'Validation In Progress', toName: 'Done or Validated' },
].map(Object.freeze))

export const daysBetween = (from, to) => (Date.parse(to) - Date.parse(from)) / DAY_MS
const day = (instant) => instant.slice(0, 10)

// The status a feature entered at an instant (Done or Validated), else the span's own word.
const nameAt = (transitions, at, fallback) => transitions.find((t) => t.at === at)?.to ?? fallback

const reason = (code, text) => ({ code, text })
const leftOut = (code, text) => ({ status: 'left-out', reason: reason(code, text) })
const pending = (text) => ({ status: 'pending', reason: reason('not-reached', text) })

export const isRejected = (facts) => lower(facts.status) === 'rejected'
export const unreadableReason = (facts) => reason('unreadable', `transitions unreadable (${facts.transitionsReason ?? 'not read'})`)

// A span whose end is missing: pending while the feature is open; left out once it was delivered
// without passing that status. Lead time's end is delivery itself, so it is always pending here.
const missingEnd = (facts, span) => {
  if (!facts.firstDoneOrValidated) {
    const what = span === LEAD ? 'not Done or Validated yet' : `no ${span.toName} yet`
    return pending(`${what} (status ${facts.status ?? 'unknown'})`)
  }
  return leftOut('no-end', `delivered without a ${span.toName} transition`)
}

const measured = (facts, span, from, to) => {
  const days = daysBetween(from, to)
  const toName = nameAt(facts.transitions, to, span.toName)
  return { status: 'measured', days, reason: reason('measured', `${span.fromName} ${day(from)} → ${toName} ${day(to)}: ${days.toFixed(1)} days`) }
}

export const spanOf = (facts, span) => {
  if (!Array.isArray(facts.transitions)) return { status: 'left-out', reason: unreadableReason(facts) }
  if (isRejected(facts)) return leftOut('rejected', 'rejected, not delivered')
  const [from, to] = [facts[span.from], facts[span.to]]
  if (!to) return missingEnd(facts, span)
  if (!from) return leftOut('no-start', `no ${span.fromName} transition`)
  if (Date.parse(to) < Date.parse(from)) return leftOut('reversed', `${nameAt(facts.transitions, to, span.toName)} ${day(to)} before ${span.fromName} ${day(from)}`)
  return measured(facts, span, from, to)
}

const VALIDATION = new Set(['ready for validation', 'validation in progress'])
const BACK = new Set(['in progress', 'to do'])

// A validation status (Ready For Validation / Validation In Progress), in any case.
export const isValidationStatus = (name) => VALIDATION.has(lower(name))

// Moves from a validation status back to In Progress or To Do, oldest first.
export const loopBacks = (transitions) => (transitions ?? []).filter((t) => isValidationStatus(t.from) && BACK.has(lower(t.to)))
