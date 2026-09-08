const isRepair = (change) =>
  change?.kind === 'repair' || change?.role === 'repair' || change?.category === 'repair'

const isProvenIntroduction = (cdaProof) =>
  cdaProof?.status === 'proven' && cdaProof?.claim === 'introduction'

export function classifyChangeRole({ linkedChanges, cdaProof } = {}) {
  if (isProvenIntroduction(cdaProof)) {
    return { role: 'introducing', reason: null }
  }
  const changes = Array.isArray(linkedChanges) ? linkedChanges : []
  if (changes.length > 0 && changes.every(isRepair)) {
    return { role: 'repair', reason: 'repair-without-introduction-proof' }
  }
  if (cdaProof?.status === 'proven' && cdaProof?.claim === 'exposing') {
    return { role: 'exposing', reason: null }
  }
  if (changes.length === 0) return { role: 'unknown', reason: 'no-linked-change' }
  return { role: 'candidate', reason: null }
}
