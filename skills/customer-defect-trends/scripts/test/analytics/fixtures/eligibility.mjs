import { AS_OF, WINDOW_DAYS, shiftIso, unit, freezeUnits } from './cohorts.mjs'

export { AS_OF, WINDOW_DAYS, shiftIso, unit, freezeUnits }

export const CUTOFF_AT = '2026-02-01T00:00:00.000Z'
export const BEFORE_CUTOFF = '2026-01-15T00:00:00.000Z'
export const AFTER_CUTOFF = '2026-02-20T00:00:00.000Z'
export const MATURE_DELIVERED_AT = '2026-01-15T00:00:00.000Z'

export function freezeFactors(rows) {
  return Object.freeze((rows ?? []).map((row) => Object.freeze({ ...row })))
}

export function factorMeasure(fields) {
  return {
    id: fields.id,
    kind: fields.kind ?? 'coverage-check',
    availableAt: Object.prototype.hasOwnProperty.call(fields, 'availableAt')
      ? fields.availableAt
      : BEFORE_CUTOFF,
    retrievedAt: fields.retrievedAt ?? null,
    mtime: fields.mtime ?? null,
    ...fields,
  }
}

export function matureUnit(fields) {
  return unit({
    deliveredAt: MATURE_DELIVERED_AT,
    observedThrough: AS_OF,
    outcomeSourcesComplete: true,
    attribution: 'none',
    outcome: 'no-known-escape',
    factor: false,
    ...fields,
  })
}
