// PURE: cases/sentinel grounded in changed_condition / boundary / regression_oracle.
import { isCiteable } from '../changeImpact/citeable.mjs'

const SHAPE = Object.freeze(['changed_condition', 'boundary', 'regression_oracle'])
const SENTINELISH = /pause|absent|missing|omitted|\b0\b|vs|still returns|fallback|sentinel/i

export function hasShapeCell(row) {
  return SHAPE.some((name) => isCiteable(row?.[name]))
}

function splitClauses(value) {
  return String(value ?? '').split(';').map((part) => part.trim()).filter((part) => isCiteable(part))
}

function shapeClauses(row) {
  return SHAPE.flatMap((name) => splitClauses(row?.[name]))
}

function sharesToken(clause, hay) {
  const tokens = [...String(clause).matchAll(/[A-Za-z_][A-Za-z0-9_]{2,}/g)].map((match) => match[0])
  return tokens.some((token) => hay.includes(token))
}

export function mintCases(row, hunkText, functionName) {
  const all = shapeClauses(row)
  const hay = `${hunkText}\n${functionName}`
  const touching = all.filter((clause) => sharesToken(clause, hay))
  return (touching.length ? touching : all).join('; ')
}

export function mintSentinel(row) {
  if (!isCiteable(row?.boundary) && !isCiteable(row?.changed_condition)) return '—'
  const from = [row?.boundary, row?.changed_condition].flatMap(splitClauses)
  return from.find((clause) => SENTINELISH.test(clause)) || from[0] || '—'
}
