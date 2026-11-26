// Time-span and dimension filters. Pure. Applied to metric units after joins (see buildResult).
import { isIsoDate } from '../ledger/schema.mjs'
import { dimValues, featuresOf } from './dims.mjs'

export const DIM_FILTERS = Object.freeze(['project', 'view', 'job', 'model'])
// `platformVersion` (facts.platformVersion) and `pipeline` (dims.mjs pipelineOf) are filters too (SPEC D6).
// `feature` matches any of a row's feature keys (dims.mjs; a defect may have two).
export const FEATURE_FILTER = 'feature'

export const validateFilter = (filter = {}) => {
  const errors = [
    filter.from !== undefined && !isIsoDate(filter.from) ? 'INVALID_FROM' : null,
    filter.to !== undefined && !isIsoDate(filter.to) ? 'INVALID_TO' : null,
    isIsoDate(filter.from) && isIsoDate(filter.to) && filter.from > filter.to ? 'FROM_AFTER_TO' : null,
  ].filter(Boolean)
  return { ok: errors.length === 0, errors }
}

export const rowPredicate = (filter = {}) => (row) =>
  (!filter.from || row.date >= filter.from) &&
  (!filter.to || row.date <= filter.to) &&
  DIM_FILTERS.every((dim) => !filter[dim] || row[dim] === filter[dim]) &&
  (!filter.feature || featuresOf(row).includes(filter.feature)) &&
  (!filter.platformVersion || row.facts?.platformVersion === filter.platformVersion) &&
  (!filter.pipeline || dimValues(row, 'pipeline').includes(filter.pipeline))
