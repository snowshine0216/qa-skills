import { applyOwnershipToProjection } from '../proposal/apply-ownership.mjs'
import { isOperationalMember } from './sourceMembership.mjs'

export function candidatePresentationRow(row) {
  const { ranking: _ranking, ...rest } = row ?? {}
  return {
    ...rest,
    eligible: false,
    needsAttention: false,
    assignmentCommand: null,
    inTriage: false,
  }
}

export function applyOperationalOwnership(projection, options) {
  const rows = projection?.rows ?? []
  const operational = rows.filter(isOperationalMember)
  const ranked = applyOwnershipToProjection({ ...projection, rows: operational }, options)
  const rankedByKey = new Map((ranked.rows ?? []).map((row) => [row.issueKey, row]))
  return {
    ...ranked,
    rows: rows.map((row) => isOperationalMember(row)
      ? rankedByKey.get(row.issueKey)
      : candidatePresentationRow(row)),
  }
}
