// "Needs your input" (METRICS-CATALOG §7). Pure: corrected ledger rows → questions for the owner,
// and an answer → the corrections that record it. Answered items drop out because the corrected
// rows no longer match (a verdict override settles a defect, approvals fill risky flags, …).
import { genuineness } from '../metrics/genuineness.mjs'

// Only AI claims are asked about: they are defect.precision's population.
const CLAIM_LABELS = ['ai-discovered', 'ai-filed']
const isAiClaim = (r) => (r.facts.labels ?? []).some((l) => CLAIM_LABELS.includes(l))

const defectItems = (rows) =>
  rows.filter((r) => r.lane === 'defect' && isAiClaim(r) && genuineness(r) === 'unconfirmed').map((r) => ({
    kind: 'defect-verdict', rowId: r.id, title: r.id.slice('defect:'.length),
    question: 'Is this AI-claimed defect real?',
    detail: `Resolution ${r.facts.resolution ?? '—'} · labels ${(r.facts.labels ?? []).join(', ') || '—'} · merged PRs naming it ${r.facts.mergedPrs ?? 0}`,
    answers: [{ id: 'real', label: 'Real' }, { id: 'not-real', label: 'Not real' }],
  }))

const pendingFlags = (r) => (r.facts.risky ?? []).filter((x) => x.approved === null || x.approved === undefined)

const riskyItems = (rows) =>
  rows.filter((r) => r.lane === 'fix' && pendingFlags(r).length).map((r) => ({
    kind: 'risky-approval', rowId: r.id, title: `${r.facts.tc} · ${r.facts.pr ?? 'no PR'}`,
    question: 'Did you approve these risky changes?',
    detail: `Flags without an approval record: ${pendingFlags(r).map((x) => x.flag).join(', ')}`,
    answers: [{ id: 'approved', label: 'Approved' }, { id: 'not-approved', label: 'Not approved' }],
  }))

const planItems = (rows) =>
  rows.filter((r) => r.lane === 'plan-scenario' && r.facts.kind === 'scenario' && r.facts.matchUnclear === true).map((r) => ({
    kind: 'plan-match', rowId: r.id, title: r.facts.title ?? r.id,
    question: 'Is this draft case the same scenario as a case in the approved plan?',
    detail: `In draft: ${r.facts.inDraft ? 'yes' : 'no'} · matched in approved plan: ${r.facts.inApproved ? 'yes' : 'no'}`,
    answers: [{ id: 'same', label: 'Same scenario' }, { id: 'different', label: 'Different' }],
  }))

export const reviewQueue = (rows) => [...defectItems(rows), ...riskyItems(rows), ...planItems(rows)]
  .map((item) => ({ ...item, id: `${item.kind}:${item.rowId}`, row: rows.find((r) => r.id === item.rowId) }))
  .map(({ row, ...item }) => ({ ...item, risky: item.kind === 'risky-approval' ? row.facts.risky : undefined }))

const ANSWERS = {
  'defect-verdict': { real: () => [{ field: 'verdict', to: 'real' }], 'not-real': () => [{ field: 'verdict', to: 'not-real' }] },
  'risky-approval': {
    approved: (item) => [{ field: 'facts.risky', to: item.risky.map((x) => (x.approved == null ? { ...x, approved: true } : x)) }],
    'not-approved': (item) => [{ field: 'facts.risky', to: item.risky.map((x) => (x.approved == null ? { ...x, approved: false } : x)) }],
  },
  'plan-match': {
    same: () => [{ field: 'facts.inApproved', to: true }, { field: 'facts.matchUnclear', to: false }],
    different: () => [{ field: 'facts.inApproved', to: false }, { field: 'facts.matchUnclear', to: false }],
  },
}

// → [{ field, to }] or null for an answer the item doesn't offer.
export const correctionsForAnswer = (item, answerId) => ANSWERS[item.kind]?.[answerId]?.(item) ?? null
