// Evidence bundle for one plan case (SPEC-data-accuracy §4.9). Pure: ledger rows + a folder listing
// (evidenceListing.mjs with the case id) → why the case counts in both plan rates, covered vs not
// covered for its plan, the case's text in the frozen AI draft and in the approved plan, the plan
// sessions (which one wrote the frozen draft) and every run of the feature: did it execute the case.
// Paths are relative to the output folder, for GET /api/evidence-file; a missing folder gives an
// empty section, never an error.
import { planScenarioStanding } from '../metrics/skills.mjs'
import { list, receiptView, shotOf } from './evidenceParts.mjs'

const SHOT_CAP = 6
const isScenario = (row) => row.lane === 'plan-scenario' && row.facts?.kind === 'scenario'
const byId = (a, b) => a.localeCompare(b, 'en', { numeric: true })
const idsOf = (scenarios) => scenarios.map((s) => s.facts.caseId).sort(byId)

// --- header --------------------------------------------------------------------------------
const answersOf = (row) => list(row.corrections).map((c) => ({ field: String(c.field).replace(/^facts\./, ''), to: c.to, reason: c.reason ?? null, at: c.at ?? null }))

const header = (target, rows) => {
  const f = target.facts
  const plan = rows.find((r) => r.id === `plan-scenario:${f.folder}:plan`)
  return {
    key: f.caseId ?? null, title: f.title ?? null, feature: f.key ?? null, folder: f.folder ?? null, planStatus: plan?.facts?.status ?? null,
    inDraft: f.inDraft ?? null, inApproved: f.inApproved ?? null, planApproved: f.planApproved ?? null, matchedBy: f.matchedBy ?? null,
    matchUnclear: f.matchUnclear === true, ...planScenarioStanding(target), answers: answersOf(target),
  }
}

// --- coverage of the plan --------------------------------------------------------------------
// A case audit counts as executed unless its own result says the case was not run.
const ranCase = (audit) => audit.result !== 'not run'
const executedIds = (runs) => new Set(runs.filter((r) => r.hasResults).flatMap((r) => list(r.caseAudits).filter(ranCase).map((c) => c.tc)))

// target: a plan case or a plan row (both carry facts.folder and facts.key).
export const coverage = (target, rows, runs) => {
  const scenarios = rows.filter((r) => isScenario(r) && r.facts.folder === target.facts.folder)
  const approved = scenarios.filter((s) => s.facts.planApproved && s.facts.inApproved)
  const drafted = scenarios.filter((s) => s.facts.inDraft)
  const ran = executedIds(runs)
  return {
    feature: target.facts.key ?? null, approved: approved.length, covered: approved.filter((s) => s.facts.inDraft).length,
    notCovered: idsOf(approved.filter((s) => !s.facts.inDraft)), drafted: drafted.length,
    dropped: idsOf(drafted.filter((s) => s.facts.planApproved && s.facts.inApproved === false)),
    pending: drafted.filter((s) => !s.facts.planApproved).length,
    runsRead: runs.filter((r) => r.hasResults).length, executed: approved.filter((s) => ran.has(s.facts.caseId)).length,
    notExecuted: idsOf(approved.filter((s) => !ran.has(s.facts.caseId))),
  }
}

// --- plan sessions -------------------------------------------------------------------------
const time = (iso) => (typeof iso === 'string' ? Date.parse(iso) : NaN)

const roleOf = (frozenAt) => (s) => {
  const [at, start, end] = [time(frozenAt), time(s.startedAt), time(s.endedAt ?? s.startedAt)]
  if (Number.isNaN(at) || Number.isNaN(start)) return null
  if (start <= at && end >= at) return 'wrote the frozen draft'
  return start > at ? 'after the frozen draft' : 'before the frozen draft'
}

// Sessions the ledger says paid for any row of this plan folder (their receipt may be missing).
const ledgerSessions = (rows, folder) => rows.filter((r) => r.lane === 'session-usage'
  && list(r.facts?.attribution?.rowIds).some((id) => id.startsWith(`plan-scenario:${folder}:`)))
  .map((r) => ({ file: null, runtime: r.facts.runtime ?? null, sessionId: r.facts.sessionId ?? null }))

const byStart = (a, b) => (time(a.startedAt) || Infinity) - (time(b.startedAt) || Infinity) || String(a.sessionId).localeCompare(String(b.sessionId))

export const sessions = (target, rows, plan) => {
  const receipts = list(plan?.receipts)
  const seen = new Set(receipts.map((r) => r.sessionId).filter(Boolean))
  const extra = ledgerSessions(rows, target.facts.folder).filter((s) => s.sessionId && !seen.has(s.sessionId))
  const role = roleOf(plan?.frozen?.provenance?.frozenAt)
  return [...receipts, ...extra].map(receiptView(rows, null)).sort(byStart).map((s) => ({ ...s, role: role(s) }))
}

const planSection = (target, rows, plan) => ({
  folder: plan?.folder ?? null, frozen: plan?.frozen ?? null, briefing: plan?.briefing ?? null,
  draftCase: plan?.caseText?.draft ?? null, approvedCase: plan?.caseText?.approved ?? null, sessions: sessions(target, rows, plan),
})

// --- runs ----------------------------------------------------------------------------------
const sameRun = (entry) => (row) => row.lane === 'run-finding' && row.facts?.feature === entry.folder && row.facts?.run === entry.run

const issuesNaming = (rows, entry, tc) => rows.filter((r) => sameRun(entry)(r) && r.facts.kind === 'finding' && list(r.facts.cases).includes(tc))
  .map((r) => ({ issueId: r.facts.issueId ?? r.facts.findingId ?? null, title: r.facts.title ?? null, file: r.facts.sourceRef ?? null }))

const runView = (rows, tc) => (entry) => {
  const runRow = rows.find((r) => sameRun(entry)(r) && r.facts.kind === 'run')
  const found = entry.hasResults ? list(entry.caseAudits).find((c) => c.tc === tc) : null
  return {
    folder: entry.folder, run: entry.run, ref: entry.ref, date: runRow?.date ?? null, state: runRow?.facts?.runState ?? null,
    unread: !entry.hasResults, executed: Boolean(found) && ranCase(found), results: entry.hasResults ? `${entry.ref}/test-results.md` : null,
    audit: found ? { file: found.file, heading: found.title ?? null, result: found.result ?? null } : null,
    shots: entry.hasResults ? list(entry.evidence).filter(shotOf(tc)).slice(0, SHOT_CAP) : [],
    issues: issuesNaming(rows, entry, tc),
    session: { receipts: list(entry.receipts).map(receiptView(rows, runRow?.model)), laneBrief: entry.laneBrief ?? null },
  }
}

// Runs that executed the case first, then the other read runs, then unread folders.
const runOrder = (a, b) => Number(b.executed) - Number(a.executed) || Number(a.unread) - Number(b.unread)
  || a.run.localeCompare(b.run) || a.folder.localeCompare(b.folder)

export const planScenarioBundle = (target, rows, listing) => {
  const runs = list(listing?.runs)
  return {
    id: target.id, kind: 'scenario', header: header(target, rows), coverage: coverage(target, rows, runs),
    plan: planSection(target, rows, listing?.plan), runs: runs.map(runView(rows, target.facts.caseId)).sort(runOrder),
  }
}
