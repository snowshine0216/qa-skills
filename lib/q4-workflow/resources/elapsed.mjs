function unionMs(intervals) {
  const ordered = intervals.map(interval => [Date.parse(interval.start), Date.parse(interval.end)]).sort((left, right) => left[0] - right[0])
  const segments = ordered.reduce((result, [start, end]) => {
    const last = result.at(-1)
    return last && start <= last[1] ? [...result.slice(0, -1), [last[0], Math.max(last[1], end)]] : [...result, [start, end]]
  }, [])
  return segments.reduce((sum, [start, end]) => sum + end - start, 0)
}
export function projectTiming(intervals) {
  return Object.fromEntries(['elapsed', 'execution', 'waiting', 'interruption'].map(kind => {
    const selected = intervals.filter(interval => interval.kind === kind)
    const known = selected.filter(interval => Number.isFinite(Date.parse(interval.start)) && Number.isFinite(Date.parse(interval.end)))
    return [kind, { intervals: selected, minutes: known.length ? unionMs(known) / 60000 : null,
      status: selected.length && known.length === selected.length ? 'complete' : 'partial',
      measurement: known.some(interval => interval.provenance === 'estimated') ? 'estimated' : known.length ? 'measured' : 'unknown',
      boundary: 'supplied intervals; not proof of intake-through-accepted-review duration' }]
  }))
}
