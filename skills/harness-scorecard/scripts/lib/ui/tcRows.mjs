// Row → the small JSON shapes the page lists (TC drill-down, row lists, units behind a rate). Pure.
import { countedEscape } from '../metrics/escape.mjs'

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
const defectFields = (row) => ({
  key: row.facts.key ?? row.id.slice('defect:'.length), title: row.facts.summary ?? null, feature: row.facts.escapeFeature ?? null, run: null,
  counted: countedEscape(row), resolution: row.facts.resolution ?? null,
})
const findingFields = (row) => ({
  key: row.facts.issueId ?? row.facts.findingId ?? null, title: row.facts.title ?? null, feature: row.facts.planKey ?? null,
  run: [row.facts.feature, row.facts.run].filter(Boolean).join(' · ') || null,
})
const scenarioFields = (row) => ({
  key: row.facts.caseId ?? null, title: row.facts.title ?? null, feature: row.facts.key ?? row.facts.folder ?? null, run: null,
})
const LANE_FIELDS = Object.freeze({ defect: defectFields, 'run-finding': findingFields, 'plan-scenario': scenarioFields })
const NAMELESS = Object.freeze({ key: null, title: null, feature: null, run: null })
const laneFields = (row) => (Object.hasOwn(LANE_FIELDS, row.lane) ? LANE_FIELDS[row.lane](row) : NAMELESS)

// u: a unit view from buildResult (rowId, hit, corrected, reason, answers, row).
export const unitSummary = (u) => ({
  ...rowSummary(u.row), ...laneFields(u.row),
  corrected: u.corrected, answers: u.answers ?? [], reason: u.reason ?? null, evidenceId: u.row.id,
})
