const routine = ['routine-comment', 'invocation', 'promise', 'built', 'no-change', 'defer']
const descriptions = value => typeof value === 'string' && Boolean(value.trim())
export function classifyAdvance(facts, blockerId) {
  if (routine.includes(facts.classification)) return 'no-advance'
  const qualifications = { finding: facts.reproducible === true, workaround: facts.usable === true,
    'engineering-action': facts.concrete === true && descriptions(facts.owner),
    'behavioral-result': Boolean(facts.fcReference), 'path-owner-decision': facts.material === true && descriptions(facts.owner) }
  const qualified = Object.hasOwn(qualifications, facts.classification) && qualifications[facts.classification]
  if (!qualified || !descriptions(facts.description) || !facts.actualAt) return 'unknown'
  if (blockerId && (facts.blockerAction?.blockerId !== blockerId ||
    !['action', 'resolution'].includes(facts.blockerAction?.type) || !descriptions(facts.blockerAction?.description))) return 'no-advance'
  return 'advance'
}
