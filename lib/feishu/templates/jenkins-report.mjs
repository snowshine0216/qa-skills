// Pure: build a Feishu interactive card for a Jenkins analysis report
export function buildFeishuJenkinsReportCard({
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
  const template = hasRealFailures ? 'red' : hasUnknowns ? 'orange' : 'green'
  const statusLabel = hasRealFailures ? 'Real Failures Found' : hasUnknowns ? 'Needs Review' : 'All Clear'

  const ciLabel = ci ? ` (${ci})` : ''
  const viewLabel = view ? ` — ${view}` : ''
  const header = {
    title: { tag: 'plain_text', content: `Jenkins Report${viewLabel}${ciLabel}: ${statusLabel}` },
    template,
  }

  const elements = [
    {
      tag: 'div',
      text: {
        tag: 'lark_md',
        content: [
          `**Run at:** ${runAt}`,
          `**Total checked:** ${totalChecked}`,
          `**Real failures:** ${realFailures.length}`,
          `**False alarms:** ${falseAlarms.length}`,
          `**Needs review:** ${unknowns.length}`,
        ].join('　'),
      },
    },
    { tag: 'hr' },
  ]

  if (realFailures.length > 0) {
    elements.push({
      tag: 'div',
      text: { tag: 'lark_md', content: '**Real Failures** (require immediate attention)' },
    })
    elements.push(...realFailures.map(j => buildJobEntry(j, '🔴')))
    elements.push({ tag: 'hr' })
  }

  if (unknowns.length > 0) {
    elements.push({
      tag: 'div',
      text: { tag: 'lark_md', content: '**Needs Human Review**' },
    })
    elements.push(...unknowns.map(j => buildJobEntry(j, '🟡')))
    elements.push({ tag: 'hr' })
  }

  if (falseAlarms.length > 0) {
    elements.push({
      tag: 'div',
      text: { tag: 'lark_md', content: '**False Alarms** (auto-classified, no action needed)' },
    })
    elements.push(...falseAlarms.map(j => buildJobEntry(j, '✅')))
  }

  return { header, elements }
}

function buildJobEntry(job, icon) {
  const link = job.url ? `[${job.name}](${job.url})` : job.name
  return {
    tag: 'div',
    text: {
      tag: 'lark_md',
      content: `${icon} ${link}\n${job.reason ?? ''}`,
    },
  }
}
