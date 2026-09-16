import { HISTORICAL_MANIFEST_SHA } from './metricAcquisitionConfig.mjs'
import { sha256Hex } from '../evidence/identity.mjs'

const listed = (value) => (Array.isArray(value) ? value : [])

function valueAt(row, field) {
  return String(field).split('.').reduce((acc, key) => acc?.[key], row)
}

export function verifyHistoricalManifest({ bytes, path }) {
  const digest = sha256Hex(bytes)
  if (String(path).includes('historical-source-manifest-r13.json') && digest !== HISTORICAL_MANIFEST_SHA) {
    throw new Error('historical-manifest-digest-mismatch')
  }
  return digest
}

export function matchedCutoffs({ manifest, page }) {
  const selector = page.versionSelection?.cutoffInput?.selector ?? {}
  const equals = selector.equals
  return listed(manifest?.cases).filter((row) => valueAt(row, selector.filterField) === equals).map((row) => ({
    caseKey: row.caseKey,
    at: row.cutoff?.at ?? row[page.versionSelection?.cutoffInput?.cutoffField],
    kind: row.cutoff?.kind ?? null,
  }))
}

function versionAtOrBefore(versions, cutoffAt) {
  const eligible = listed(versions).filter((row) => Date.parse(row.createdAt) <= Date.parse(cutoffAt))
  return eligible.toSorted((left, right) => right.number - left.number)[0] ?? null
}

export function selectPageVersion({ versions = [], cutoffs = [] } = {}) {
  if (cutoffs.length === 0) {
    const highest = listed(versions).toSorted((left, right) => right.number - left.number)[0] ?? null
    return { version: highest, applicability: 'unknown', pending: [] }
  }
  const selected = cutoffs.map((cutoff) => ({ cutoff, version: versionAtOrBefore(versions, cutoff.at) }))
  const numbers = [...new Set(selected.map((row) => row.version?.number).filter((value) => value != null))]
  if (numbers.length === 0) return { version: null, applicability: 'unresolved', pending: selected }
  const captured = Math.min(...numbers)
  const version = listed(versions).find((row) => row.number === captured) ?? null
  const pending = selected.filter((row) => row.version?.number != null && row.version.number !== captured)
  return { version, applicability: 'cutoff', pending }
}
