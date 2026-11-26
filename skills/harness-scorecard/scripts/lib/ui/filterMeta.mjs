// Filter metadata of the API (SPEC D6): the values a filter input can offer. Pure.
import { KNOWN_PIPELINES } from '../metrics/pipelineViews.mjs'

// Dotted numeric versions: compare part by part as numbers, a longer one after its prefix; non-numbers sort by text.
const partsOf = (version) => String(version).split('.').map((p) => (/^\d+$/.test(p) ? Number(p) : p))
const compareParts = (a, b) => {
  const length = Math.max(a.length, b.length)
  for (let i = 0; i < length; i += 1) {
    const [x, y] = [a[i], b[i]]
    if (x === y) continue
    if (x === undefined) return -1
    if (y === undefined) return 1
    if (typeof x === 'number' && typeof y === 'number') return x - y
    return String(x).localeCompare(String(y))
  }
  return 0
}

/** rows → the distinct facts.platformVersion values, sorted numerically, newest first. */
export const knownPlatformVersions = (rows) => {
  const versions = new Set(rows.map((r) => r.facts?.platformVersion).filter((v) => typeof v === 'string' && v !== ''))
  return [...versions].toSorted((a, b) => compareParts(partsOf(b), partsOf(a)))
}

export const filterMeta = (rows) => ({ knownPlatformVersions: knownPlatformVersions(rows), knownPipelines: [...KNOWN_PIPELINES] })
