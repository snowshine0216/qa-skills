// Row → the small JSON shapes the page lists (TC drill-down, row lists). Pure.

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
