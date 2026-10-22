const LEASE_MS = 5 * 60 * 1000
export const occurrenceId = (cycleAt, queue = 'no-progress') => `${queue}:teams:${cycleAt}`
const timeOf = (value) => typeof value === 'number' ? value : Date.parse(value)
const replace = (state, occurrence) => ({
  ...state, occurrences: state.occurrences.map((item) => item.id === occurrence.id ? occurrence : item),
})

export const ensureOccurrence = (state, { cycleAt, snapshotId = null, now, queue = 'no-progress' }) => {
  const id = occurrenceId(cycleAt, queue)
  const existing = state.occurrences.find((item) => item.id === id)
  if (existing) {
    if (snapshotId && existing.snapshotId && snapshotId !== existing.snapshotId) throw new Error('reminder_snapshot_conflict')
    if (snapshotId && !existing.snapshotId && existing.status === 'pending') {
      const updated = { ...existing, snapshotId, updatedAt: new Date(timeOf(now)).toISOString() }
      return { state: { ...state, occurrences: state.occurrences.map((item) => item.id === id ? updated : item) }, value: updated }
    }
    return { state, value: existing }
  }
  const at = new Date(timeOf(now)).toISOString()
  const item = { id, queue, channel: 'teams', cycleAt, snapshotId,
    status: 'pending', attempts: 0, claimUntil: null, receipts: [], createdAt: at, updatedAt: at }
  return { state: { ...state, occurrences: [...state.occurrences, item] }, value: item }
}

export const claimOccurrence = (state, { id, enabled, now }) => {
  const current = state.occurrences.find((item) => item.id === id)
  if (!current) throw new Error('reminder_occurrence_missing')
  if (!enabled && ['pending', 'failed', 'uncertain'].includes(current.status)) {
    const cancelled = { ...current, status: 'cancelled', claimUntil: null, updatedAt: new Date(timeOf(now)).toISOString() }
    return { state: replace(state, cancelled), value: cancelled }
  }
  if (!enabled || ['delivered', 'cancelled', 'missed'].includes(current.status)) return { state, value: current }
  if (current.status === 'sending' && timeOf(current.claimUntil) > timeOf(now)) {
    return { state, value: { ...current, status: 'busy' } }
  }
  const receipts = current.status === 'sending'
    ? [...current.receipts, { status: 'uncertain', reason: 'expired_claim', at: new Date(timeOf(now)).toISOString() }]
    : current.receipts
  const sending = { ...current, status: 'sending', attempts: current.attempts + 1,
    claimUntil: new Date(timeOf(now) + LEASE_MS).toISOString(), receipts,
    updatedAt: new Date(timeOf(now)).toISOString() }
  return { state: replace(state, sending), value: sending }
}

export const cancelOccurrence = (state, id, now) => {
  const current = state.occurrences.find((item) => item.id === id)
  if (!current || current.status !== 'sending') return { state, value: current ?? null }
  const cancelled = { ...current, status: 'cancelled', claimUntil: null,
    updatedAt: new Date(timeOf(now)).toISOString() }
  return { state: replace(state, cancelled), value: cancelled }
}

export const recordReceipt = (state, id, receipt) => {
  const current = state.occurrences.find((item) => item.id === id)
  if (!current) throw new Error('reminder_occurrence_missing')
  if (current.status === 'delivered') return { state, value: current }
  const status = receipt.status === 'success' || receipt.status === 'confirmed' ? 'delivered'
    : receipt.status === 'missed' ? 'missed' : receipt.status === 'uncertain' ? 'uncertain' : 'failed'
  const finalStatus = ['missed', 'cancelled'].includes(current.status) && status !== 'delivered'
    ? current.status : status
  const saved = { ...current, status: finalStatus, claimUntil: null,
    receipts: [...current.receipts, { ...receipt }], updatedAt: new Date(timeOf(receipt.at)).toISOString() }
  return { state: replace(state, saved), value: saved }
}

export const missOccurrence = (state, cycleAt, now, queue = 'no-progress') => {
  const id = occurrenceId(cycleAt, queue)
  const current = state.occurrences.find((item) => item.id === id)
  if (current && ['delivered', 'cancelled', 'missed'].includes(current.status)) {
    return { state, value: current }
  }
  const expiredSending = current?.status === 'sending'
  const missed = current ? { ...current, status: 'missed',
    claimUntil: null,
    receipts: expiredSending ? [...current.receipts, { status: 'uncertain', reason: 'cycle_expired_during_send',
      at: new Date(timeOf(now)).toISOString() }] : current.receipts,
    updatedAt: new Date(timeOf(now)).toISOString() }
    : { id, queue, channel: 'teams', cycleAt, snapshotId: null, status: 'missed',
      attempts: 0, claimUntil: null, receipts: [], createdAt: new Date(timeOf(now)).toISOString(), updatedAt: new Date(timeOf(now)).toISOString() }
  return { state: current ? replace(state, missed) : { ...state, occurrences: [...state.occurrences, missed] }, value: missed }
}
