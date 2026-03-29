import { textBlock, factSet, actionOpenUrl, TextColor } from '../adaptive-cards.mjs'

// Pure: build a Teams Adaptive Card for a Jenkins analysis report
export function buildTeamsJenkinsReportCard({
  runAt,
  view,
  ci,
  totalChecked,
  realFailures,
  falseAlarms,
  unknowns,
}) {
  const hasRealFailures = realFailures.length > 0
  const hasUnknowns = unknowns.length > 0
  const statusColor = hasRealFailures ? TextColor.Attention : hasUnknowns ? TextColor.Warning : TextColor.Good
  const statusLabel = hasRealFailures ? 'Real Failures Found' : hasUnknowns ? 'Needs Review' : 'All Clear'

  const ciLabel = ci ? ` (${ci})` : ''
  const viewLabel = view ? ` — ${view}` : ''

  const body = [
    { ...textBlock(`Jenkins Report${viewLabel}${ciLabel}: ${statusLabel}`).bold().build(), color: statusColor },
    factSet()
      .add('Run at', runAt)
      .add('Total checked', String(totalChecked))
      .add('Real failures', String(realFailures.length))
      .add('False alarms', String(falseAlarms.length))
      .add('Needs review', String(unknowns.length))
      .build(),
  ]

  if (realFailures.length > 0) {
    body.push({ ...textBlock('Real Failures').bold().build(), color: TextColor.Attention })
    for (const j of realFailures) body.push(...buildJobRow(j))
  }

  if (unknowns.length > 0) {
    body.push({ ...textBlock('Needs Human Review').bold().build(), color: TextColor.Warning })
    for (const j of unknowns) body.push(...buildJobRow(j))
  }

  if (falseAlarms.length > 0) {
    body.push({ ...textBlock('False Alarms (auto-classified)').bold().build(), color: TextColor.Good })
    for (const j of falseAlarms) body.push(...buildJobRow(j))
  }

  const actions = [...realFailures, ...unknowns]
    .filter(j => j.url)
    .map(j => actionOpenUrl(j.name, j.url).build())

  return { body, actions, mentionEntities: [] }
}

function buildJobRow(job) {
  return [
    textBlock(job.name).bold().build(),
    textBlock(job.reason ?? '—').subtle().small().build(),
  ]
}
