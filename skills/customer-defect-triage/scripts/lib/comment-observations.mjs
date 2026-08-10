import { validateObservationList } from './observation-schema.mjs'
import { canonicalJson } from './canonical-json.mjs'

const codeUnitOrder = (left, right) => left === right ? 0 : left < right ? -1 : 1
const chronological = (left, right) => {
  const leftTime = left.createdAt === null ? Infinity : Date.parse(left.createdAt)
  const rightTime = right.createdAt === null ? Infinity : Date.parse(right.createdAt)
  return leftTime - rightTime || codeUnitOrder(left.evidenceId, right.evidenceId) || codeUnitOrder(canonicalJson(left), canonicalJson(right))
}

export const normalizeCommentObservations = (observations) => {
  const validation = validateObservationList(observations)
  if (!validation.ok) throw new Error('INVALID_COMMENT_OBSERVATIONS')
  return Object.freeze([...validation.value].sort(chronological))
}
