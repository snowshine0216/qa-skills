import { textBlock, factSet, TextColor } from '../adaptive-cards.mjs'

// Pure: build a Teams QA summary card
export function buildQaSummaryCard({ date, totalIssues, resolved, newDefects, rcaCount }) {
  const trend = newDefects > resolved ? TextColor.Warning : TextColor.Good

  const body = [
    textBlock(`QA Summary — ${date}`).bold().accent().build(),
    factSet()
      .add('Total Issues', String(totalIssues))
      .add('Resolved', String(resolved))
      .add('New Defects', String(newDefects))
      .add('RCA Completed', String(rcaCount))
      .build(),
    textBlock(newDefects > resolved ? 'Defect trend: increasing' : 'Defect trend: improving')
      .build(),
  ]

  return { body, actions: [], mentionEntities: [] }
}
