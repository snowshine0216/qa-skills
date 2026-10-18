// Six current goals stay visible with gaps (AC39/AC56). Track A/RTT never replace
// formal AI evaluation / retrieval / access protocols.
export const GOAL_IDS = ['customer', 'feature', 'ai', 'learning', 'release', 'collaboration']

export function goalRows(imports = {}) {
  return GOAL_IDS.map(id => {
    const row = imports[id]
    if (!row) return { goalId: id, state: 'unsupported', current: { state: 'unknown', reason: 'source-gap' },
      note: 'Unsupported original source leaves the row visible; unknown is not zero or attained.' }
    return { goalId: id, state: 'imported', ...row,
      note: row.note ?? 'Owning protocol projection imported; qa-progress does not recalculate.' }
  })
}

export function assertNotReplacedByTrackA(imports) {
  if (imports?.ai?.replacedBy === 'track-a' || imports?.ai?.replacedBy === 'rtt') {
    throw new Error('INVALID_REQUEST')
  }
  return imports
}
