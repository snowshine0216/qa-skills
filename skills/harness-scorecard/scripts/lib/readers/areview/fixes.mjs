// automation-review fix folders → `fix` rows of origin 'areview' (SPEC-verify-areview-cost §4.3). Pure.
// One row per fix attempt of a case: the folder handoff/fix/<slug>/ (fix-session.json, work/*.json),
// its <slug>.result.json and the fix-opened outcomes that settle the case. The facts match the
// qa-wdio-fix-jobs `fix` rows (readers/skills/fixJobs.mjs) so the fix metrics read both origins alike;
// `outcome` stays 'open' for the collector's settle step. source.ref is the fix folder under output/,
// the run folder its session stamps name, so the sessions stamped there pay for the row.
// Input: { cases: [{ runId, slug, ref, files: { <path in folder>: { value, hash } | null }, result, packet }],
//          opened: [fix-opened Outcome], readAt } → { rows, quarantine }.
import { rowId } from '../../../../../../lib/scorecard-ledger/rowId.mjs'
import { parseCaseKey, runIdOfCaseId, slug as slugOf } from '../../../../../../lib/qa-review/index.mjs'
import { isIsoDate } from '../../ledger/schema.mjs'
import { endingOf, localRunsOf, planFacts, prOf, prsOf, proposalsOf, riskyOf } from './fixFacts.mjs'

export const FIX_FILES = Object.freeze([
  'fix-session.json', 'work/fix_plan.json', 'work/worktree.json', 'work/candidate.json', 'work/safety_scan.json',
  'work/local_runs.json', 'work/draft_gate.json', 'work/publish.json',
])
const STEPS = ['handed', 'plan', 'approved', 'implemented', 'local-green', 'pr']

const text = (v) => (typeof v === 'string' && v.trim() !== '' ? v : null)
const dayOf = (v) => (text(v) && isIsoDate(v.slice(0, 10)) ? v.slice(0, 10) : null)
const valueOf = (c, name) => c.files?.[name]?.value ?? null
const quarantine = (c, reason, detail = null) => ({ quarantine: [{ ref: `output/${c.ref}`, reason, detail, kind: 'fix' }] })
const byObserved = (a, b) => String(a.observedAt ?? '').localeCompare(String(b.observedAt ?? ''))

const caseIdOf = (c, plan) => text(valueOf(c, 'fix-session.json')?.caseId) ?? plan.caseId
  ?? text(c.packet?.value?.representative) ?? text(c.packet?.value?.caseIds?.[0])

const identityOf = (caseId) => {
  const runId = runIdOfCaseId(caseId)
  const key = runId ? parseCaseKey(caseId.slice(runId.length + 1)) : null
  return key ? { runId, tc: key.tcId, job: key.job } : null
}

const dateOf = (c, plan, opened) => [
  valueOf(c, 'fix-session.json')?.startedAt, plan.approvedAt, valueOf(c, 'work/worktree.json')?.at,
  c.result?.value?.at, opened[0]?.observedAt,
].map(dayOf).find(Boolean) ?? null

const stepOf = ({ plan, hasPlan, candidate, localRuns, prs }) => {
  const reached = [true, hasPlan, plan.approved === true, candidate, localRuns?.allGreen === true, prs.length > 0]
  return STEPS[reached.lastIndexOf(true)]
}

const proposalsFor = (result, opened, plan) => {
  if (Array.isArray(result?.proposals)) return proposalsOf(result.proposals)
  const fromOutcome = [...opened].reverse().find((o) => Array.isArray(o.value?.proposals))
  return fromOutcome ? proposalsOf(fromOutcome.value.proposals) : plan.proposals
}

const hashOf = (c) => c.result?.hash ?? c.files?.['work/fix_plan.json']?.hash ?? c.files?.['fix-session.json']?.hash
  ?? FIX_FILES.map((n) => c.files?.[n]?.hash).find(Boolean) ?? null

const factsOf = (c, id, plan, opened, date) => {
  const result = c.result?.value ?? null
  const publish = valueOf(c, 'work/publish.json')
  const prs = prsOf(result, publish, opened)
  const localRuns = localRunsOf(valueOf(c, 'work/local_runs.json'))
  const ending = endingOf(result, opened)
  const hasPlan = valueOf(c, 'work/fix_plan.json') !== null
  return {
    origin: 'areview', tc: id.tc, job: id.job, caseId: id.caseId, runId: id.runId,
    step: stepOf({ plan, hasPlan, candidate: valueOf(c, 'work/candidate.json') !== null, localRuns, prs }),
    approved: hasPlan ? plan.approved : null, ending, reason: text(result?.reason),
    pr: prOf(result?.pr) ?? prOf(publish?.pr) ?? prOf(opened.at(-1)?.value?.pr) ?? null, prs,
    risky: riskyOf(valueOf(c, 'work/safety_scan.json'), plan), disposition: ending === 'open' ? null : ending,
    localRuns, draftGate: text(valueOf(c, 'work/draft_gate.json')?.status), proposals: proposalsFor(result, opened, plan),
    at: text(result?.at) ?? text(opened.at(-1)?.observedAt), attempts: [date], actors: [], fixBotSignal: false,
    bounced: plan.product, bouncedAt: plan.product ? dayOf(plan.approvedAt) ?? date : null, outcome: 'open', fixJobsRefs: [c.ref],
  }
}

const caseRow = (c, opened, readAt) => {
  const plan = planFacts(valueOf(c, 'work/fix_plan.json'))
  const caseId = caseIdOf(c, plan)
  if (!caseId) return quarantine(c, 'FIX_WITHOUT_CASE')
  const identity = identityOf(caseId)
  if (!identity || slugOf(caseId) !== c.slug) return quarantine(c, 'FIX_CASE_MISMATCH', caseId)
  const mine = opened.filter((o) => o.settles === caseId).sort(byObserved)
  const date = dateOf(c, plan, mine)
  if (!date) return quarantine(c, 'FIX_WITHOUT_DATE')
  const facts = factsOf(c, { ...identity, caseId }, plan, mine, date)
  return {
    row: {
      id: rowId('fix', 'areview', identity.tc, date), lane: 'fix', date, project: null, view: null, job: identity.job, model: null,
      facts, source: { kind: 'areview-fix', ref: c.ref, hash: hashOf(c), readAt },
    },
  }
}

export const buildFixRows = ({ cases, opened = [], readAt }) => {
  const fixOpened = opened.filter((o) => o?.event === 'fix-opened')
  const results = cases.map((c) => caseRow(c, fixOpened, readAt))
  return {
    rows: results.filter((r) => r.row).map((r) => r.row).sort((a, b) => a.id.localeCompare(b.id)),
    quarantine: results.flatMap((r) => r.quarantine ?? []),
  }
}
