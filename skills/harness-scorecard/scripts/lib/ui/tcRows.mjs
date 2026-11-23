// Row → the small JSON shapes the page lists (TC drill-down, row lists, units behind a rate). Pure.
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
const LANE_FIELDS = Object.freeze({
  defect: defectFields, 'run-finding': findingFields, 'plan-scenario': scenarioFields, verify: verifyFields, escape: escapeFields, 'author-pr': authorFields,
  fix: fixFields, 'pipeline-tc': pipelineFields,
})
const NAMELESS = Object.freeze({ key: null, title: null, feature: null, run: null })
const laneFields = (row, names) => (Object.hasOwn(LANE_FIELDS, row.lane) ? LANE_FIELDS[row.lane](row, names) : NAMELESS)

// The display names a unit borrows from other rows, built once per request: defect summaries and
// feature summaries by Jira key.
const summaries = (rows, lane) => new Map(rows.filter((r) => r.lane === lane && r.facts?.summary).map((r) => [keyAfter(r), r.facts.summary]))
const idsOf = (rows, lane) => new Set(rows.filter((r) => r.lane === lane).map((r) => r.id))
export const unitNames = (rows) => ({ defectSummary: summaries(rows, 'defect'), featureSummary: summaries(rows, 'feature'), defectIds: idsOf(rows, 'defect') })
const NO_NAMES = Object.freeze({ defectSummary: new Map(), featureSummary: new Map(), defectIds: new Set() })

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
export const unitSummary = (u, names = NO_NAMES) => ({
  ...rowSummary(u.row), ...laneFields(u.row, names), ...detailFields(u.detail),
  corrected: u.corrected, answers: u.answers ?? [], ...notesFor(u), reason: u.reason ?? null, evidenceId: evidenceIdOf(u.row, names),
})
