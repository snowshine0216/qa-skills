import { realpathSync } from 'node:fs'
import { createManagedRunSource } from './managedRunSource.mjs'
import { createPlanQualityTrialSource } from './planQualityTrialSource.mjs'

const sourceResults = (sources, method, context, coordinate) => sources
  .map(source => source?.[method]?.(context, coordinate))
  .filter(Boolean)

const deduplicatePhysicalRuns = entries => {
  const seen = new Set()
  const accepted = []
  const errors = []
  for (const entry of entries) {
    if (!entry?.runDir) continue
    let physical
    try { physical = realpathSync(entry.runDir) } catch (error) {
      errors.push(`${entry.sourceKind ?? 'unknown'} source rejected ${entry.runDir}: ${error.message}`)
      continue
    }
    if (seen.has(physical)) continue
    seen.add(physical)
    accepted.push(entry)
  }
  return { entries: accepted, errors }
}

export function createRunSourceRegistry(sources = []) {
  const available = sources.filter(source => source && typeof source === 'object')
  return Object.freeze({
    list(context) {
      const results = sourceResults(available, 'list', context)
      const deduplicated = deduplicatePhysicalRuns(results.flatMap(result => result.entries ?? []))
      return {
        entries: deduplicated.entries,
        errors: [...results.flatMap(result => result.errors ?? []), ...deduplicated.errors],
        walkErrors: results.flatMap(result => result.walkErrors ?? []),
      }
    },
    resolve(context, coordinate) {
      const matches = sourceResults(available, 'resolve', context, coordinate)
      if (matches.length > 1) {
        throw new Error(`AMBIGUOUS_RUN_SOURCE: ${coordinate?.runId ?? 'unknown'} resolved through ${matches.length} sources`)
      }
      return matches[0] ?? null
    },
  })
}

export const createDefaultRunSourceRegistry = ({ collectManagedRows, repositoryRoot } = {}) =>
  createRunSourceRegistry([
    createManagedRunSource({ collectRows: collectManagedRows }),
    createPlanQualityTrialSource({ repositoryRoot }),
  ])
