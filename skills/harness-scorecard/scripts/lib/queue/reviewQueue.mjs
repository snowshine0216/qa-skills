// "Needs your input" (METRICS-CATALOG §7). Pure: corrected ledger rows → questions for the owner,
// and an answer → the corrections that record it. Answered items drop out because the corrected
// rows no longer match (a verdict override settles a defect, approvals fill risky flags, …).
import { genuineness } from '../metrics/genuineness.mjs'
import { daysAfter } from '../metrics/joins.mjs'
import { prodCallUnits } from '../metrics/pipeline.mjs'
import { CODE_KIND, ESCAPE_ANSWERS, escapeCodeCorrections, escapeItems } from './escapeItems.mjs'
import { FINDING_ANSWERS, findingItems } from './findingItems.mjs'
import { IMAGE_ANSWERS, imageItems } from './imageItems.mjs'
import { MATCH_KIND, matchCorrections, matchItems } from './matchItems.mjs'
import { MOSS_CLOSE_ANSWERS, mossCloseItems } from './mossCloseItems.mjs'
import { ATTRIBUTION_CHECK_ANSWERS, attributionCheckItems } from './attributionCheckItems.mjs'
import { RESTEP_ANSWERS, restepItems } from './restepItems.mjs'
import { PROPOSAL_ANSWERS, proposalItems } from './proposalItems.mjs'
import { UNFILED_ANSWERS, unfiledItems } from './unfiledItems.mjs'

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

// Possible-prod calls nobody settled for 7 days (owner 2026-11-15): one question per TC that
// covers every such call of it; the answer is a verdict on each call. Grouped by the latest call day.
export const QUEUE_AFTER_DAYS = 7
const byTc = (rows) => rows.reduce((m, r) => new Map(m).set(r.facts.tc, [...(m.get(r.facts.tc) ?? []), r]), new Map())

const prodCallItem = (tc, calls) => {
  const sorted = [...calls].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
  const last = sorted.at(-1)
  return {
    kind: 'prod-call', rowId: last.id, rowIds: sorted.map((r) => r.id), group: last.date, title: tc,
    question: 'Was this possible-prod failure a product issue?',
    detail: `Called possible prod on ${sorted.map((r) => r.date).join(', ')} · ${last.job ?? '—'} · ${last.view ?? 'no view'} · no hand check`,
    answers: [{ id: 'product', label: 'Product issue' }, { id: 'not-product', label: 'Not product' }],
  }
}

const prodCallItems = (rows, asOf) => {
  if (!asOf) return []
  const unsettled = prodCallUnits(rows).filter((u) => u.hit === null && daysAfter(u.row.date, asOf) >= QUEUE_AFTER_DAYS).map((u) => u.row)
  return [...byTc(unsettled)].map(([tc, calls]) => prodCallItem(tc, calls))
    .sort((a, b) => b.group.localeCompare(a.group) || a.title.localeCompare(b.title))
}

const pendingFlags = (r) => (r.facts.risky ?? []).filter((x) => x.approved === null || x.approved === undefined)

// Plain words for the owner; the flag name stays in brackets. product_code_touched is raised by any
// path outside tests/ (an AGENTS.md edit included), which is what needs approval (owner 2026-11-15).
const FLAG_WORDS = Object.freeze({
  assertion_removed: 'assertion removed', assertion_loosened: 'assertion loosened', wait_or_sleep_added: 'wait or sleep added',
  retry_added: 'retry added', test_skipped: 'test skipped', timeout_increased: 'timeout increased', product_code_touched: 'edit outside tests/',
})
const flagLabel = (flag) => (FLAG_WORDS[flag] ? `${FLAG_WORDS[flag]} (${flag})` : flag)

const riskyItems = (rows) =>
  rows.filter((r) => r.lane === 'fix' && pendingFlags(r).length).map((r) => ({
    kind: 'risky-approval', rowId: r.id, title: `${r.facts.tc} · ${r.facts.pr ?? 'no PR'}`,
    question: 'Did you approve these risky changes?',
    detail: `Changes without an approval record: ${pendingFlags(r).map((x) => flagLabel(x.flag)).join(', ')}`,
    answers: [{ id: 'approved', label: 'Approved' }, { id: 'not-approved', label: 'Not approved' }],
  }))

const planItems = (rows) =>
  rows.filter((r) => r.lane === 'plan-scenario' && r.facts.kind === 'scenario' && r.facts.matchUnclear === true).map((r) => ({
    kind: 'plan-match', rowId: r.id, title: r.facts.title ?? r.id,
    question: 'Is this draft case the same scenario as a case in the approved plan?',
    detail: `In draft: ${r.facts.inDraft ? 'yes' : 'no'} · matched in approved plan: ${r.facts.inApproved ? 'yes' : 'no'}`,
    answers: [{ id: 'same', label: 'Same scenario' }, { id: 'different', label: 'Different' }],
  }))

// jiraWrites: the jira-writes.jsonl records, for the escape-label-retry cards.
// codebook: the signed escape codebook or null, for the escape-code cards.
// tracked: the tracked Feature delivery releases, or null (every release), for the delivery cards (L2).
export const reviewQueue = (rows, { asOf = null, jiraWrites = [], codebook = null, tracked = null } = {}) => [...defectItems(rows), ...riskyItems(rows), ...planItems(rows), ...prodCallItems(rows, asOf), ...imageItems(rows), ...matchItems(rows, asOf), ...findingItems(rows, asOf), ...unfiledItems(rows, asOf), ...escapeItems(rows, jiraWrites, codebook), ...restepItems(rows), ...proposalItems(rows), ...mossCloseItems(rows, tracked), ...attributionCheckItems(rows, tracked)]
  .map((item) => ({ ...item, id: `${item.kind}:${item.rowId}`, row: rows.find((r) => r.id === item.rowId) }))
  .map(({ row, ...item }) => ({ ...item, risky: item.kind === 'risky-approval' ? row.facts.risky : undefined }))

const ANSWERS = {
  'defect-verdict': { real: () => [{ field: 'verdict', to: 'real' }], 'not-real': () => [{ field: 'verdict', to: 'not-real' }] },
  'prod-call': { product: () => [{ field: 'verdict', to: 'real' }], 'not-product': () => [{ field: 'verdict', to: 'not-real' }] },
  'risky-approval': {
    approved: (item) => [{ field: 'facts.risky', to: item.risky.map((x) => (x.approved == null ? { ...x, approved: true } : x)) }],
    'not-approved': (item) => [{ field: 'facts.risky', to: item.risky.map((x) => (x.approved == null ? { ...x, approved: false } : x)) }],
  },
  'plan-match': {
    same: () => [{ field: 'facts.inApproved', to: true }, { field: 'facts.matchUnclear', to: false }],
    different: () => [{ field: 'facts.inApproved', to: false }, { field: 'facts.matchUnclear', to: false }],
  },
  ...FINDING_ANSWERS,
  ...UNFILED_ANSWERS,
  ...ESCAPE_ANSWERS,
  ...RESTEP_ANSWERS,
  ...PROPOSAL_ANSWERS,
  ...IMAGE_ANSWERS,
  ...MOSS_CLOSE_ANSWERS,
  ...ATTRIBUTION_CHECK_ANSWERS,
}

// → [{ field, to }] or null for an answer the item doesn't offer.
// Own keys only: an answer id like "toString" must not reach Object.prototype.
// An escape-code item's answers depend on the codebook it was built from, and a match item's on its
// candidates (plus a typed `other:<KEY>`), so the item decides.
const offered = (kind, answerId) => Object.hasOwn(ANSWERS, kind) && Object.hasOwn(ANSWERS[kind], answerId)
export const correctionsForAnswer = (item, answerId) => {
  if (item.kind === CODE_KIND) return escapeCodeCorrections(item, answerId)
  if (item.kind === MATCH_KIND) return matchCorrections(item, answerId)
  return offered(item.kind, answerId) ? ANSWERS[item.kind][answerId](item) : null
}
