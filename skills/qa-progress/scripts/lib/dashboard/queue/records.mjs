// M4 queue: records the owner can only inspect (untimed, label/comment conflicts) or re-correct (stale corrections).
const CONFLICT_CODES = new Set(['verification-label-conflict', 'verification-temporal-disagreement', 'legacy-copy-outcome-conflict'])
const AREAS = { rtt: 'RTT', 'script-fix': 'Script', script: 'Script' }

const retainedSource = event => (event.proofRefs ?? []).find(ref => ref.kind === 'retained-original')?.sourceId ?? null

export function untimedItems(body) {
  return (body.untimed ?? []).map(record => {
    const reason = record.eligibility?.reason ?? null
    return { id: record.id, key: record.key ?? record.id, area: AREAS[record.stream] ?? record.stream ?? 'Record',
      detail: 'No authoritative event time, so no day counts it.',
      action: { type: 'trace', trace: { kind: 'rtt', recordId: record.id, selection: 'untimed', gaps: reason ? [{ code: reason }] : [] } } }
  })
}

export function conflictItems(body) {
  const seen = new Set()
  return (body.rtt?.details ?? []).filter(event => {
    const id = event.eventId ?? event.recordId
    if (seen.has(id) || !(event.gaps ?? []).some(gap => CONFLICT_CODES.has(gap?.code))) return false
    seen.add(id)
    return true
  }).map(event => ({ id: event.eventId ?? event.recordId, key: event.key, area: 'RTT',
    detail: 'The labels and the verification comments disagree, so the outcome is not counted.',
    action: { type: 'trace', trace: { kind: 'rtt', eventId: event.eventId, sourceId: retainedSource(event), recordId: event.recordId,
      selection: event.selection, gaps: event.gaps } } }))
}

export function staleCorrectionItems(body) {
  return (body.corrections ?? []).map(correction => ({ id: correction.recordId, key: correction.key ?? correction.recordId,
    area: AREAS[correction.stream] ?? 'Record',
    detail: correction.reason === 'source-resolved' ? 'The source resolved after you corrected it; review the correction.' :
      'The source value changed after you corrected it; confirm or clear the correction.',
    from: correction.baselineRawValue ?? null, to: correction.rawValue ?? null,
    action: { type: 'correct', recordId: correction.recordId } }))
}
