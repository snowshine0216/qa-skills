import { validateObservationList } from './observation-schema.mjs'

const chronological = (left, right) => {
  const leftTime = left.createdAt === null ? Infinity : Date.parse(left.createdAt)
  const rightTime = right.createdAt === null ? Infinity : Date.parse(right.createdAt)
  return leftTime - rightTime || (left.evidenceId === right.evidenceId ? 0 : left.evidenceId < right.evidenceId ? -1 : 1)
}

export const normalizeCommentObservations = (observations) => {
  const validation = validateObservationList(observations)
  if (!validation.ok) throw new Error('INVALID_COMMENT_OBSERVATIONS')
  return Object.freeze([...validation.value].sort(chronological))
}
