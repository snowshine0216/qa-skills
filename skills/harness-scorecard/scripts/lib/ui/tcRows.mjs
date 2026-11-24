// Row → the small JSON shapes the page lists (TC drill-down, row lists, units behind a rate). Pure.
import { CLOSE_LABEL, closeReasonUnit, isClosedMoss } from '../metrics/delivery/closeReason.mjs'
import { countedEscape } from '../metrics/escape.mjs'
import { hasEvidence } from './evidenceBundle.mjs'

export const rowSummary = (row) => ({
  rowId: row.id, date: row.date, tc: row.facts.tc ?? row.facts.key ?? null,
  job: row.job, view: row.view, project: row.project, source: row.source.ref,
})

// fixByTc: Map tc → the fix row's facts (the latest one seen).
export const tcSummary = (row, fixByTc) => ({
  ...rowSummary(row), triage: row.facts.triage, finalTriage: row.facts.finalTriage ?? null, hand: row.facts.hand, fallbackReason: row.facts.fallbackReason,
  handAt: row.facts.handAt ?? null, jiraKeys: row.facts.jiraKeys ?? [], known: Boolean(row.facts.known), fix: fixByTc.get(row.facts.tc) ?? null,
  corrected: (row.corrections?.length ?? 0) > 0,
})

// What a unit is called, per lane (SPEC-data-accuracy §4.5): key, title, feature and run.
const keyAfter = (row) => row.id.slice(row.id.indexOf(':') + 1)
const joined = (keys) => ((keys ?? []).length ? keys.join(', ') : null)
const defectFields = (row) => ({
  key: row.facts.key ?? row.id.slice('defect:'.length), title: row.facts.summary ?? null, feature: row.facts.escapeFeature ?? joined(row.facts.featureKeys), run: null,
  counted: countedEscape(row), resolution: row.facts.resolution ?? null,
})
const findingFields = (row) => ({
  key: row.facts.issueId ?? row.facts.findingId ?? null, title: row.facts.title ?? null, feature: row.facts.planKey ?? null,
  run: [row.facts.feature, row.facts.run].filter(Boolean).join(' · ') || null,
})
// A plan row is named by its feature and plan folder (SPEC-unit-details §1 N1).
const scenarioFields = (row, names) => (row.facts.kind === 'plan'
  ? { key: row.facts.key ?? null, title: names.featureSummary.get(row.facts.key) ?? null, feature: row.facts.folder ?? null, run: null }
  : { key: row.facts.caseId ?? null, title: row.facts.title ?? null, feature: row.facts.key ?? row.facts.folder ?? null, run: null })
// A verify or customer-escape unit is named like its defect (SPEC-unit-details §1 R3b, N4).
const verifyFields = (row, names) => ({
  key: keyAfter(row), title: names.defectSummary.get(keyAfter(row)) ?? null, feature: joined(row.facts.featureKeys), run: null,
})
const escapeFields = (row, names) => ({
  key: keyAfter(row), title: names.defectSummary.get(keyAfter(row)) ?? null, feature: row.facts.feature ?? null, run: null,
})
// An author unit is its PR (the run label until it has one), named by its feature (§1 N3b).
const prName = (f) => (typeof f.pr === 'number' ? `${f.repo ?? '?'}#${f.pr}` : f.pr ?? null)
const authorFields = (row, names) => ({
  key: prName(row.facts) ?? keyAfter(row), title: names.featureSummary.get(row.facts.key) ?? null, feature: row.facts.key ?? null, run: row.facts.runId ?? null,
})
// A fix unit is its TC, named by its job and origin (SPEC-areview-metric-fixes ask 5), with its PR as a
// link: the URL is built only from a recorded owner/repo#n, never from anything else.
const FIX_ORIGIN_WORDS = Object.freeze({ direct: 'qa-wdio-fix-jobs', areview: 'automation-review' })
const PR_REF = /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)#(\d+)$/
export const prUrlOf = (ref) => {
  const m = typeof ref === 'string' ? PR_REF.exec(ref) : null
  return m ? `https://github.com/${m[1]}/${m[2]}/pull/${m[3]}` : null
}
const fixPr = (f) => {
  const url = prUrlOf(f.pr)
  if (!url) return null
  return { ref: f.pr, url, openedAt: f.prOpenedAt ?? null, mergedAt: f.mergedAt ?? null, state: f.prState ?? null, source: f.prSource ?? null }
}
const fixFields = (row) => ({
  key: row.facts.tc ?? null, title: row.job ?? row.facts.job ?? null, feature: null, run: FIX_ORIGIN_WORDS[row.facts.origin] ?? null, pr: fixPr(row.facts),
})
// A pipeline TC unit is named by its TC and job, with its run (SPEC-areview-metric-fixes: room for the Why).
const pipelineFields = (row) => ({ key: row.facts.tc ?? keyAfter(row), title: row.job ?? null, feature: null, run: row.facts.runId ?? null })
// A Feature delivery unit is its feature, named by its summary (SPEC-feature-delivery §6).
const deliveryFields = (row) => ({ key: row.facts.key ?? keyAfter(row), title: row.facts.summary ?? null, feature: null, run: row.facts.release ? `release ${row.facts.release}` : null })
// A delivery defect (T3) is named by its summary under its feature; status, resolution and Regression ride along.
// T4: its PRs (delivery-pr rows of the same release and key), each linked only from its recorded owner/repo#n.
const deliveryDefectFields = (row, names) => {
  const f = row.facts
  return {
    key: f.key ?? keyAfter(row), title: f.summary ?? null, feature: f.featureKey ?? null,
    run: `${f.status ?? 'status unknown'} · ${f.resolution ?? 'unresolved'} · Regression: ${f.regression ?? 'not set'}`,
    prs: names.deliveryPrs?.get(`${f.release}:${f.key}`) ?? [],
  }
}
// A delivery PR (moss.wasted, T4) is named by its defect, with the PR as a link from its owner/repo#n.
const deliveryPrFields = (row) => {
  const f = row.facts
  const pr = { ref: `${String(f.repo).split('/').pop()}#${f.number}`, url: prUrlOf(`${f.repo}#${f.number}`), openedAt: String(f.createdAt ?? '').slice(0, 10) || null, mergedAt: f.mergedAt ? f.mergedAt.slice(0, 10) : null, state: String(f.state ?? '').toUpperCase() }
  return { key: f.key ?? keyAfter(row), title: null, feature: null, run: `${f.authorClass === 'moss' ? 'MOSS' : f.author} · ${f.state}`, pr }
}
// T6: a customer defect (customer.by-feature) is named by its summary, with its state and Regression; a defect
// only a causation.json names is named by its introducing PR's title.
const deliveryCustomerFields = (row) => {
  const f = row.facts
  return { key: f.key ?? keyAfter(row), title: f.summary ?? null, feature: null, run: `${f.status ?? 'status unknown'} · ${f.resolution ?? 'unresolved'} · Regression: ${f.regression ?? 'not set'}` }
}
const deliveryCausationFields = (row) => {
  const pr = row.facts.introducingPr ?? {}
  return { key: row.facts.defectKey, title: pr.title ?? null, feature: null, run: `customer-defect-analysis · introducing ${String(pr.repo ?? '').split('/').pop()}#${pr.number}` }
}
const LANE_FIELDS = Object.freeze({
  'delivery-feature': deliveryFields, 'delivery-defect': deliveryDefectFields, 'delivery-pr': deliveryPrFields,
  'delivery-customer': deliveryCustomerFields, 'delivery-causation': deliveryCausationFields, defect: defectFields, 'run-finding': findingFields, 'plan-scenario': scenarioFields, verify: verifyFields, escape: escapeFields, 'author-pr': authorFields,
  fix: fixFields, 'pipeline-tc': pipelineFields,
})
const NAMELESS = Object.freeze({ key: null, title: null, feature: null, run: null })
const laneFields = (row, names) => (Object.hasOwn(LANE_FIELDS, row.lane) ? LANE_FIELDS[row.lane](row, names) : NAMELESS)

// The display names a unit borrows from other rows, built once per request: defect summaries and
// feature summaries by Jira key.
const summaries = (rows, lane) => new Map(rows.filter((r) => r.lane === lane && r.facts?.summary).map((r) => [keyAfter(r), r.facts.summary]))
const idsOf = (rows, lane) => new Set(rows.filter((r) => r.lane === lane).map((r) => r.id))
const prView = (f, closeReason) => ({
  ref: `${String(f.repo).split('/').pop()}#${f.number}`, url: prUrlOf(`${f.repo}#${f.number}`), authorClass: f.authorClass, author: f.author, state: f.state,
  ...(closeReason ? { closeReason } : {}),
})
const byPrCreated = (a, b) => String(a.facts.createdAt).localeCompare(String(b.facts.createdAt))
const releaseKey = (f) => `${f.release}:${f.key}`
// T5: a closed MOSS PR's close reason as moss.close-reason gives it (its code's label, or still asked).
const closeReasonOf = (row, defect, list) => {
  if (!isClosedMoss(row.facts) || !defect) return null
  const u = closeReasonUnit(row, defect, list.map((r) => r.facts))
  return u.hit === null ? 'asked in Needs your input' : CLOSE_LABEL[u.reason.code]
}
// release:key → the defect's PR views, oldest first (Feature delivery, T4), each closed MOSS PR with its close reason (T5).
const deliveryPrs = (rows) => {
  const defects = new Map(rows.filter((r) => r.lane === 'delivery-defect' && r.facts).map((r) => [releaseKey(r.facts), r.facts]))
  return new Map([...Map.groupBy(rows.filter((r) => r.lane === 'delivery-pr' && r.facts), (r) => releaseKey(r.facts))]
    .map(([k, list]) => [k, [...list].sort(byPrCreated).map((r) => prView(r.facts, closeReasonOf(r, defects.get(k), list)))]))
}
export const unitNames = (rows) => ({ defectSummary: summaries(rows, 'defect'), featureSummary: summaries(rows, 'feature'), defectIds: idsOf(rows, 'defect'), deliveryPrs: deliveryPrs(rows) })
const NO_NAMES = Object.freeze({ defectSummary: new Map(), featureSummary: new Map(), defectIds: new Set(), deliveryPrs: new Map() })

// A customer-escape unit opens its defect's evidence (SPEC-unit-details §1 N4); others their own.
const evidenceIdOf = (row, names) => {
  if (row.lane === 'escape') return ((id) => (names.defectIds.has(id) ? id : null))(`defect:${keyAfter(row)}`)
  return hasEvidence(row) ? row.id : null
}

// u: a unit view from buildResult (rowId, hit, corrected, reason, answers, row); names: unitNames(rows).
// evidenceId is null where the server builds no evidence bundle, so the panel offers no button.
// A note names the part of its row it is about (a contract TC) or none: it shows under that unit only.
const notesFor = (u) => {
  const part = u.detail?.tc ?? null
  return { notes: (u.notes ?? []).filter((n) => (n.detail ?? null) === part), noteDetail: part }
}
// A unit that is part of its row (a contract TC, SPEC-unit-details §2.6) is named by that part.
const detailFields = (detail) => (detail?.tc ? { key: detail.tc, title: detail.purpose ?? null } : {})
// T6: an attribution unit (customer.by-feature) names its method, null when not mapped.
const methodFields = (detail) => (detail && Object.hasOwn(detail, 'method') ? { method: detail.method } : {})
export const unitSummary = (u, names = NO_NAMES) => ({
  ...rowSummary(u.row), ...laneFields(u.row, names), ...detailFields(u.detail), ...methodFields(u.detail),
  corrected: u.corrected, answers: u.answers ?? [], ...notesFor(u), reason: u.reason ?? null, evidenceId: evidenceIdOf(u.row, names),
})
