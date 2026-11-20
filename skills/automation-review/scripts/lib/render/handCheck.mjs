// This run's hand check on the re-rendered page (SPEC-report-render "Versions and publishing",
// SPEC-hand-check "Validation"). Pure.
//   withHandChecks  each hand result's verdict attached to the case of the same TC (representative,
//                   cluster siblings, and this run's case of an earlier open call's TC) as
//                   `handCheck` { verdict, when }. Decisions, `hand` (the decide-time R-HAND input,
//                   which the summary's handoff lists read) and the case files stay as they were.
//   handNotices     one sentence per scope violation (no agent text: it is untrusted).
//   renderHandNotices the red notice at the top of the page (renderNotices, also used for the action
//                   inputs warnings, SPEC-actions F3): the existing `.pat` box in the
//                   POSSIBLE PROD red, escaped; nothing when there is no notice.
import { BADGE_COLORS, runIdOfCaseId } from '../../../../../lib/qa-review/index.mjs'
import { esc } from './escape.mjs'

const caseKeyOf = (caseId) => caseId.slice((runIdOfCaseId(caseId) ?? '').length + 1)

const checksByKey = (results) => new Map(results.flatMap((r) => {
  const check = { verdict: r.verdict, when: r.when }
  return [r.caseId, ...r.siblings.map((s) => s.caseId)].map((caseId) => [caseKeyOf(caseId), check])
}))

/** Cases with this run's hand verdicts attached as `handCheck`. */
export const withHandChecks = (cases, results = []) => {
  const checks = checksByKey(results)
  return cases.map((kase) => (checks.has(kase.caseKey) ? { ...kase, handCheck: checks.get(kase.caseKey) } : kase))
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

/** The notice sentences for the scope violations among the results. */
export const handNotices = (results = []) => results
  .filter((r) => r.status === 'scope-violation')
  .map((r) => `Hand check scope violation: ${r.tcId} (${r.caseId}) logged ${plural(r.violations.length, 'action')} outside the allowed list; its verdict is voided as ${r.verdict}. See hand/${r.slug}.json.`)

const RED = BADGE_COLORS['POSSIBLE PROD']

/** A red notice block under `label` (the hand check, the action inputs), or '' when there is nothing to say. */
export const renderNotices = (label, notices = []) => (notices.length === 0
  ? ''
  : `<div class="pat" style="color:${RED.fg};background:${RED.bg};border-color:${RED.fg}"><b>${esc(label)}.</b> ${notices.map(esc).join('<br>')}</div>`)

export const renderHandNotices = (notices = []) => renderNotices('Hand check', notices)
