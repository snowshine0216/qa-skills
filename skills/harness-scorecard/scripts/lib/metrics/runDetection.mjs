// run.detection per feature (SPEC-nft-authentic §4.4, METRICS-CATALOG `run.detection`). Pure.
// Computed here, on corrected rows, never in settle: owner answers (a finding's verdict, a
// defect's verdict, an escape's state or missed-at step) are applied on read, so settle can't see them.
// - A finding's verdict: the owner's answer, else the run's own, else the genuineness of the Jira
//   defect it names (real → real, not real → false alarm, unconfirmed → pending).
// - Expected defects: one unit per (feature, defect) in the escape population. A defect row has
//   one escapeFeature, so a defect reported by every run of its feature is still one unit.
// Every unit carries a reason code and sentence from REASONS (SPEC-data-accuracy §4.5), and run
// recall lists the escapes it leaves out, each with why.
import { catalogEntry } from './catalog.mjs'
import { buildResult } from './result.mjs'
import { genuineness } from './genuineness.mjs'
import { byLane, unit } from './joins.mjs'
import { ESCAPE_REASONS, aiFoundCode, effectiveEscapeState, inEscapePopulation, notRealCode } from './escape.mjs'
import { OUTSIDE, answerReason, lookup, quoted, reasonFrom, splitLeftOut, standing } from './unitReasons.mjs'
import { STALE_DAYS, askDue, isAskableFinding, isUnfiled, ownerDecides, plusDays } from './findingRoutes.mjs'

const RUN_VERDICTS = ['real', 'duplicate', 'false-alarm']   // 'needs-info' is not a decision
const CONFIRMED = ['real', 'duplicate']
const AS_FINDING = Object.freeze({ real: 'real', 'not-real': 'false-alarm' })   // an owner answer or a defect's genuineness
const NONE = Object.freeze({ verdict: null, source: null })

const keyOf = (defectRow) => defectRow.id.slice('defect:'.length)
export const defectIndex = (rows) => new Map(byLane(rows, 'defect').map((d) => [keyOf(d), d]))

// → { verdict: 'real' | 'duplicate' | 'false-alarm' | null, source: 'owner' | 'run' | 'defect' | null }
export const findingVerdict = (finding, defectByKey) => {
  const owner = lookup(AS_FINDING, finding.verdictOverride)
  if (owner) return { verdict: owner, source: 'owner' }
  if (RUN_VERDICTS.includes(finding.facts.verdict)) return { verdict: finding.facts.verdict, source: 'run' }
  const named = finding.facts.jiraKey ? defectByKey.get(finding.facts.jiraKey) : null
  const verdict = named ? lookup(AS_FINDING, genuineness(named)) : null
  return verdict ? { verdict, source: 'defect' } : NONE
}

// The one table of sentences for run.detection. A finding's builder gets (finding, its defect).
const KEY_SOURCE_TEXT = Object.freeze({ 'issue-file': 'issue file', 'filing-table': 'filing table', owner: 'your match' })
const recurrence = (f) => (f.facts.recurrenceOf ? `same issue as run ${f.facts.recurrenceOf.run} ${f.facts.recurrenceOf.issueId ?? ''}`.trim() : null)
const linked = (f) => {
  const from = f.facts.jiraKeySource === 'earlier-run' ? recurrence(f) : lookup(KEY_SOURCE_TEXT, f.facts.jiraKeySource)
  return `linked ${f.facts.jiraKey}${from ? ` (${from})` : ''}`
}
const ownerWord = (f) => quoted(answerReason(f, ['verdict']))
const REASONS = Object.freeze({
  ...ESCAPE_REASONS,
  'left-out-missed-at-plan': () => 'missed at plan, so the run could not catch it',
  'left-out-missed-at-filing': () => 'missed at filing: the run reported it, so it is not a run miss',
  'left-out-out-of-reach': () => "out of the run's reach, so it is not a run miss",
  'left-out-unknown-step': (r) => `confirmed escape · step "${r.facts.missedAt}" is not one the run owns`,
  'left-out-candidate': () => 'escape candidate not answered yet · outside run recall until answered',
  'confirmed-no-step': () => 'confirmed escape · waiting for the missed-at step',
  'finding-real-owner': (f) => `you answered: real${ownerWord(f)}`,
  'finding-false-alarm-owner': (f) => `you answered: not real${ownerWord(f)}`,
  'finding-real-run': (f) => `the run's verdict: ${f.facts.verdict}`,
  'finding-false-alarm-run': () => "the run's verdict: false alarm",
  'finding-real-defect': (f, d) => `${linked(f)} · real (${standing(d)})`,
  'finding-false-alarm-defect': (f, d) => `${linked(f)} · ${standing(d)} · false alarm`,
  'pending-no-key': (f, d, due) => `no Jira key and no filing decision · asked in Needs your input from ${due} ("Which Jira defect is this?")`,
  'pending-unfiled': (f, d, due) => `${f.facts.issueKind}, not filed · asked in Needs your input from ${due}`,
  'pending-owner-decides': (f, d, due) => `the run left it to you${quoted(f.facts.filing?.text)} · in Needs your input since ${due}`,
  'pending-run-open': (f, d, due) => `the run is still running · asked once it finishes or pauses · stuck if still running on ${due}`,
  'pending-key-no-defect': (f, d, due) => `${linked(f)} · not in the Jira read · asked in Needs your input from ${due}`,
  'pending-defect-unconfirmed': (f, d) => `${linked(f)} · ${standing(d)} with a merged PR or verify label · real or not unknown`,
})

// Run recall's code per escape. Won't Fix wins over a confirmed escape (SPEC-data-accuracy §4.2):
// not real → left out, unconfirmed → pending. Escapes missed at plan, filing or out of reach are not
// the run's misses; a confirmed escape with no step yet is pending until the owner gives the step
// (the same test as the queue's escape-reason card). Unanswered candidates stay outside.
const RUN_STEP_CODE = Object.freeze({
  run: 'confirmed-at-run', misclassified: 'confirmed-misclassified',
  plan: 'left-out-missed-at-plan', filing: 'left-out-missed-at-filing', 'out-of-reach': 'left-out-out-of-reach',
})
const confirmedCode = (row) => {
  const verdict = genuineness(row)
  if (verdict === 'not-real') return notRealCode(row)
  const step = row.facts.missedAt ? lookup(RUN_STEP_CODE, row.facts.missedAt) ?? 'left-out-unknown-step' : 'confirmed-no-step'
  if (step.startsWith('left-out-')) return step
  return verdict === 'unconfirmed' ? 'confirmed-unconfirmed' : step
}
const OTHER_STATE_CODE = Object.freeze({ candidate: 'left-out-candidate', rejected: 'left-out-rejected' })
const recallCode = (row) => {
  if (!inEscapePopulation(row)) return null
  const state = effectiveEscapeState(row)
  if (state === 'ai-found') return aiFoundCode(row)
  if (state === 'confirmed') return confirmedCode(row)
  return lookup(OTHER_STATE_CODE, state)
}

// → 'found' | 'missed' | 'misclassified' | 'pending', or null when the defect is not in the metric.
const CODE_OUTCOME = Object.freeze({
  'ai-found-real': 'found', 'confirmed-at-run': 'missed', 'confirmed-misclassified': 'misclassified',
  'ai-found-unconfirmed': 'pending', 'confirmed-no-step': 'pending', 'confirmed-unconfirmed': 'pending',
})
export const expectedOutcome = (row) => lookup(CODE_OUTCOME, recallCode(row))

const findings = (rows) => byLane(rows, 'run-finding').filter((r) => r.facts.kind === 'finding')

const FINDING_CODE = Object.freeze({
  owner: ['finding-real-owner', 'finding-false-alarm-owner'],
  run: ['finding-real-run', 'finding-false-alarm-run'],
  defect: ['finding-real-defect', 'finding-false-alarm-defect'],
})
// A pending finding's code names what settles it (SPEC-no-silent-pending §3): its defect, the run,
// or a card on a known day (findingRoutes.mjs, the same rules the queue uses).
const pendingCode = (f, defects) => {
  if (f.facts.jiraKey && defects.has(f.facts.jiraKey)) return 'pending-defect-unconfirmed'
  if (!isAskableFinding(f)) return 'pending-run-open'
  if (f.facts.jiraKey) return 'pending-key-no-defect'
  if (ownerDecides(f)) return 'pending-owner-decides'
  return isUnfiled(f) ? 'pending-unfiled' : 'pending-no-key'
}
const findingCode = (f, defects) => {
  const { verdict, source } = findingVerdict(f, defects)
  return verdict ? FINDING_CODE[source][CONFIRMED.includes(verdict) ? 0 : 1] : pendingCode(f, defects)
}
const CARD_CODES = ['pending-no-key', 'pending-unfiled', 'pending-owner-decides', 'pending-key-no-defect']
const dueOf = (f, code) => {
  if (CARD_CODES.includes(code)) return askDue(f)
  return code === 'pending-run-open' ? plusDays(f.date, STALE_DAYS) : null
}
const findingReason = (f, code, defects) => {
  const due = dueOf(f, code)
  const reason = reasonFrom(REASONS, code, f, defects.get(f.facts.jiraKey), due)
  return due ? { ...reason, due } : reason
}

// Each hit rule also runs on the row before corrections (unit's hitOf), so "corrected" means the
// answer changed the outcome. The finding's named defect is read corrected either way.
const precisionUnits = (rows) => {
  const defects = defectIndex(rows)
  const hitOf = (r) => {
    const { verdict } = findingVerdict(r, defects)
    return verdict ? CONFIRMED.includes(verdict) : null
  }
  const reasonOf = (r) => findingReason(r, findingCode(r, defects), defects)
  return findings(rows).map((r) => unit(r, hitOf(r), hitOf, reasonOf(r)))
}

// The hit on any row, corrected or not: OUTSIDE when it is not a unit (unit's hitOf).
const OUTCOME_HIT = Object.freeze({ found: true, missed: false, misclassified: false, pending: null })
const recallHit = (row) => {
  const outcome = expectedOutcome(row)
  return outcome ? OUTCOME_HIT[outcome] : OUTSIDE
}
const recallUnits = (rows) => splitLeftOut(byLane(rows, 'defect').flatMap((r) => {
  const code = recallCode(r)
  return code ? [unit(r, recallHit(r), recallHit, reasonFrom(REASONS, code, r))] : []
}))

const recallMetric = (rows, ctx) => {
  const { units, leftOut } = recallUnits(rows)
  return buildResult(catalogEntry('run.detection.recall-observed'), units, ctx, leftOut)
}

export const RUN_DETECTION_METRICS = Object.freeze({
  'run.detection.precision': (rows, ctx) => buildResult(catalogEntry('run.detection.precision'), precisionUnits(rows), ctx),
  'run.detection.recall-observed': recallMetric,
})
