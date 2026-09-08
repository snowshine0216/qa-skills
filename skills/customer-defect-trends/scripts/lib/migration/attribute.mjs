const countsDiffer = (left = {}, right = {}) => {
  const names = new Set([...Object.keys(left), ...Object.keys(right)])
  return [...names].some((name) => (left[name] ?? 0) !== (right[name] ?? 0))
}

const durationCounts = (summary = {}) => ({
  nDone: summary.nDone ?? 0,
  nLeadTimeMeasured: summary.nLeadTimeMeasured ?? 0,
  nMissingDuration: summary.nMissingDuration ?? 0,
  nInvalidDuration: summary.nInvalidDuration ?? 0,
})

function populationRows(population = { added: [], removed: [] }) {
  return [
    ...(population.added?.length ? [{ axis: 'population', change: 'added', keys: [...population.added] }] : []),
    ...(population.removed?.length ? [{ axis: 'population', change: 'removed', keys: [...population.removed] }] : []),
  ]
}

function calendarRows(calendar = {}) {
  if (calendar.beforePolicy !== calendar.afterPolicy) {
    return [{
      axis: 'calendar',
      change: 'policy',
      beforePolicy: calendar.beforePolicy,
      afterPolicy: calendar.afterPolicy,
    }]
  }
  const left = calendar.generated?.before?.buckets ?? {}
  const right = calendar.generated?.after?.buckets ?? {}
  if (countsDiffer(left, right)) return [{ axis: 'calendar', change: 'generated-buckets' }]
  return []
}

function timingRows(timing = {}) {
  const before = durationCounts(timing.before)
  const after = durationCounts(timing.after)
  const counts = countsDiffer(before, after)
    ? [{ axis: 'timing', change: 'counts', before, after }]
    : []
  const clocks = (timing.firstToDoneAtChanges ?? []).map((row) => ({
    axis: 'timing',
    change: 'firstToDoneAt',
    key: row.key,
    before: row.before,
    after: row.after,
  }))
  return [...counts, ...clocks]
}

function classificationRows(classification = {}) {
  const values = classification.valueChanges ?? []
  const moved = countsDiffer(classification.beforeCounts, classification.afterCounts)
  if (!moved && values.length === 0) return []
  return [{
    axis: 'classification',
    change: 'decisions',
    beforeCounts: classification.beforeCounts,
    afterCounts: classification.afterCounts,
    valueChanges: values,
  }]
}

function completenessRows(completeness = {}) {
  if (!countsDiffer(completeness.beforeCounts, completeness.afterCounts)) return []
  return [{
    axis: 'source-completeness',
    change: 'status-counts',
    beforeCounts: completeness.beforeCounts,
    afterCounts: completeness.afterCounts,
  }]
}

function attributionFor(row, diff) {
  if (row.axis === 'population') return 'membership-change'
  if (row.axis === 'calendar' && row.change === 'policy') return 'policy-change'
  if (row.axis === 'calendar') return 'parser-change'
  if (row.axis === 'timing') return 'source-update'
  if (row.axis === 'classification') {
    return diff.classificationEvidenceChanged ? 'source-update' : 'rubric-change'
  }
  return diff.evidenceDigestChanged ? 'source-update' : 'parser-change'
}

export function attributeChanges(diff = {}) {
  const rows = [
    ...populationRows(diff.population),
    ...calendarRows(diff.calendar),
    ...timingRows(diff.timing),
    ...classificationRows(diff.classification),
    ...completenessRows(diff['source-completeness']),
  ]
  return rows.map((row) => ({ ...row, attribution: attributionFor(row, diff) }))
}
