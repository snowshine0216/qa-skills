const overlap = (a, b) => Date.parse(a.start) < Date.parse(b.end) && Date.parse(b.start) < Date.parse(a.end)
function uncoveredWindow(intervals, window) {
  const spans = intervals.filter(interval => overlap(interval, window)).map(interval => ({
    start: Math.max(Date.parse(interval.start), Date.parse(window.start)),
    end: Math.min(Date.parse(interval.end), Date.parse(window.end)),
  })).sort((a, b) => a.start - b.start)
  let cursor = Date.parse(window.start), gaps = []
  for (const span of spans) {
    if (span.start > cursor) gaps = [...gaps, { start: new Date(cursor).toISOString(), end: new Date(span.start).toISOString() }]
    cursor = Math.max(cursor, span.end)
  }
  return cursor < Date.parse(window.end) ? [...gaps, { start: new Date(cursor).toISOString(), end: window.end }] : gaps
}
export function projectCoverage(sourceIds, entries, window) {
  return sourceIds.map(sourceId => {
    const receipts = entries.filter(entry => entry.receipt.sourceId === sourceId && overlap(entry.receipt.window, window))
    const readable = receipts.filter(entry => ['complete', 'partial'].includes(entry.receipt.read))
    const intervals = readable.map(entry => entry.receipt.window)
    const uncovered = uncoveredWindow(intervals, window)
    const complete = !uncovered.length && readable.length > 0 && readable.every(entry => entry.receipt.historicalCoverage === 'complete')
    return { sourceId, state: complete ? 'complete' : readable.length ? 'partial' : 'unavailable',
      readStates: [...new Set(receipts.map(entry => entry.receipt.read))], intervals, uncovered,
      gaps: [...receipts.flatMap(entry => entry.receipt.gaps.map(gap => ({ ...gap, sourceId,
        captureId: entry.reference.captureId }))), ...uncovered.map(interval => ({ code: 'uncovered-history-window', sourceId,
        window: interval, action: 'Capture authoritative history for this interval; unknown history is not zero.' }))] }
  })
}
