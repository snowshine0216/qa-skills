// The fix agent's hand evidence (owner ask 2026-11-21: the hand check's diagnosis is what the fixer needs), pure.
// The case file's `hand` is the decide-time input and can be stale; the hand check's own result (run.json
// hand.results, read by caseKey as actions/indicators reads this run's hand check, render/handCheck.mjs) is not.
//   handCandidate     the run's hand result of the caseKey (representative or sibling), or null; its slug must be
//                     slug(caseId), so no path it yields can name hand/secrets or anything else
//   inHandWindow      runs of the profile reviewed within the open-call window of the case's run, before or after
//                     it (a fix runs later than the review: a later run's hand check of the TC counts)
//   newestRunFirst    the later review date, then the higher run number
//   handEvidenceOf    the candidate with its hand result file, evidence folder and REPRO.md (absolute)
//   handEvidenceLines the prompt line of "The case" (paths and verdict only: the notes are agent text, read from file)
//   withNewestHand    the full case with `hand` overridden by the hand result (verdict, when, notes), for its public view
//   handReadRules     session D's extra Read rules when the evidence lives outside the case's run folder
import { join } from 'node:path'
import { runIdOfCaseId, slug } from '../../../../../lib/qa-review/index.mjs'
import { OPEN_CALL_MAX_DAYS } from '../outcomes/openCalls.mjs'
import { daysBetween, isDate } from '../rules/dates.mjs'

const PLAIN_VERDICT = /^[A-Za-z][A-Za-z0-9 ()._-]*$/
const caseKeyOf = (caseId) => caseId.slice((runIdOfCaseId(caseId) ?? '').length + 1)
const siblingIds = (r) => (Array.isArray(r.siblings) ? r.siblings : []).map((s) => (typeof s === 'string' ? s : s?.caseId))
const coversKey = (r, caseKey) => [r.caseId, ...siblingIds(r)].some((id) => typeof id === 'string' && caseKeyOf(id) === caseKey)
const wellFormed = (r) => typeof r?.caseId === 'string' && r.slug === slug(r.caseId) && typeof r.verdict === 'string' && isDate(r.when)
const plainVerdict = (v) => (PLAIN_VERDICT.test(v) ? v : 'unknown')
const textOrNull = (v) => (typeof v === 'string' && v.trim() !== '' ? v : null)

/** run: { runId, runDir, handResults } (run.json hand.results). */
export const handCandidate = ({ runId, runDir, handResults }, caseKey) => {
  const found = (Array.isArray(handResults) ? handResults : []).find((r) => wellFormed(r) && coversKey(r, caseKey))
  if (!found) return null
  return { runId, runDir, caseId: found.caseId, slug: found.slug, verdict: plainVerdict(found.verdict), when: found.when, notes: textOrNull(found.notes) }
}

/** own, other: parsed runIds ({ profile, reviewDate, n }). */
export const inHandWindow = (own) => (other) => {
  const days = daysBetween(own.reviewDate, other.reviewDate)
  return other.profile === own.profile && days !== null && Math.abs(days) <= OPEN_CALL_MAX_DAYS
}

export const newestRunFirst = (a, b) => b.reviewDate.localeCompare(a.reviewDate) || b.n - a.n

export const handEvidenceOf = (candidate) => {
  const folder = join(candidate.runDir, 'hand', candidate.slug)
  return { ...candidate, result: `${folder}.json`, folder, repro: join(folder, 'REPRO.md') }
}

export const handEvidenceLines = (evidence) => {
  if (!evidence) return '- hand evidence: none'
  const repro = evidence.repro ? `\`${evidence.repro}\`` : 'none'
  return `- hand result (the newest hand check of this TC): \`${evidence.result}\`, verdict \`${evidence.verdict}\` (${evidence.when}, run `
    + `\`${evidence.runId}\`); REPRO.md: ${repro}; evidence folder: \`${evidence.folder}\` (the \`attempt-<n>.json\` step logs and `
    + '`attempt-<n>.png` screenshots)'
}

export const withNewestHand = (kase, evidence) => (evidence
  ? { ...kase, hand: { ...kase.hand, verdict: evidence.verdict, when: evidence.when, notes: evidence.notes, source: 'hand-check', runId: evidence.runId } }
  : kase)

export const handReadRules = (evidence, runDir) => (evidence && evidence.runDir !== runDir
  ? [`Read(/${evidence.result})`, `Read(/${evidence.folder}/**)`]
  : [])
