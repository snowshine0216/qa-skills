import { textBlock, factSet, columnSet, column, actionOpenUrl, TextColor } from '../adaptive-cards.mjs'

const PRIORITY_COLOR = {
  Critical: TextColor.Attention,
  High: TextColor.Warning,
  Medium: TextColor.Accent,
  Low: TextColor.Default,
}

// Pure: build a Teams defect alert card
export function buildDefectAlertCard({ defects, priority, jiraBaseUrl }) {
  const color = PRIORITY_COLOR[priority] ?? TextColor.Default

  const body = [
    textBlock(`${priority} Defect Alert`).bold().build(),
    { ...textBlock(`${defects.length} defect(s) found`).build(), color },
    ...defects.flatMap((d) => buildDefectRow(d, color)),
  ]

  const actions = defects
    .filter((d) => d.issueKey)
    .map((d) =>
      actionOpenUrl(`View ${d.issueKey}`, `${jiraBaseUrl}/browse/${d.issueKey}`).build()
    )

  return { body, actions, mentionEntities: [] }
}

function buildDefectRow(defect, color) {
  return [
    { ...textBlock(defect.summary ?? defect.issueKey).bold().build(), color },
    factSet()
      .add('Component', defect.component ?? 'Unknown')
      .add('Status', defect.status ?? 'Open')
      .build(),
  ]
}
