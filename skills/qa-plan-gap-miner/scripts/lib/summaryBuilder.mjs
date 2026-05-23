// Pure: build the summary.md markdown from Phase 2 plan results.
// AC-P2-7. Reads no fs — dissent aggregate passed in as data.
// When dissentAggregate is empty, emits literal _(no dissent data found)_ under the heading.

export function buildSummary({ issueKey, plan, nonGaps, dissentAggregate, skippedUnparseable = [] }) {
  const lines = []

  lines.push(`# Gap-miner summary for ${issueKey}`)
  lines.push('')

  // Emitted new articles
  const newWrites = (plan.writes || []).filter(w => w.kind === 'write_new' && w.refuseReason === null)
  lines.push(`## Emitted articles (new)`)
  lines.push('')
  if (newWrites.length === 0) {
    lines.push('_(none)_')
  } else {
    for (const w of newWrites) {
      const id = w.patternId || w.path
      const defects = (w.defectKeys || []).join(', ') || '—'
      lines.push(`- **${id}** — defects: ${defects}`)
    }
  }
  lines.push('')

  // Appended (reinforce_additive)
  const appends = (plan.appends || []).filter(a => a.refuseReason === null)
  lines.push(`## Reinforced articles (additive)`)
  lines.push('')
  if (appends.length === 0) {
    lines.push('_(none)_')
  } else {
    for (const a of appends) {
      const id = a.patternId || a.path
      const defects = (a.defectKeys || []).join(', ') || '—'
      lines.push(`- **${id}** — defects: ${defects}`)
    }
  }
  lines.push('')

  // Refused writes
  const refused = [
    ...(plan.writes || []).filter(w => w.refuseReason !== null),
    ...(plan.appends || []).filter(a => a.refuseReason !== null),
  ]
  lines.push(`## Refused entries`)
  lines.push('')
  if (refused.length === 0) {
    lines.push('_(none)_')
  } else {
    for (const r of refused) {
      lines.push(`- ${r.patternId || r.path}: ${r.refuseReason}`)
    }
  }
  lines.push('')

  // Skipped: unparseable frontmatter (AC-E-2)
  lines.push(`## Skipped (unparseable frontmatter)`)
  lines.push('')
  if (!skippedUnparseable || skippedUnparseable.length === 0) {
    lines.push('_(none)_')
  } else {
    for (const s of skippedUnparseable) {
      lines.push(`- ${s.patternId} (${s.path}): unparseable frontmatter`)
    }
  }
  lines.push('')

  // Non-gaps
  lines.push(`## Non-gaps`)
  lines.push('')
  if (!nonGaps || nonGaps.length === 0) {
    lines.push('_(none)_')
  } else {
    for (const ng of nonGaps) {
      lines.push(`- **${ng.defect_key}**: ${ng.reason}`)
    }
  }
  lines.push('')

  // Errors
  const errors = plan.errors || []
  lines.push(`## Errors`)
  lines.push('')
  if (errors.length === 0) {
    lines.push('_(none)_')
  } else {
    for (const e of errors) {
      lines.push(`- ${e}`)
    }
  }
  lines.push('')

  // Chronic dissent candidates
  lines.push(`## Chronic-dissent candidates`)
  lines.push('')
  if (!dissentAggregate || dissentAggregate.length === 0) {
    lines.push('_(no dissent data found)_')
  } else {
    for (const d of dissentAggregate) {
      lines.push(`- ${d}`)
    }
  }
  lines.push('')

  return lines.join('\n')
}
