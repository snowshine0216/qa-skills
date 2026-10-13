import { meterUnits } from './meterSources.mjs'
import { projectCost } from './cost.mjs'
import { allocateEffort } from './effortAllocation.mjs'
import { projectEffort } from './effort.mjs'
import { projectTiming } from './elapsed.mjs'
import { distinctUnits, suppliedUnits } from './units.mjs'
import { allocateUnits } from './allocation.mjs'
import { projectCoverage } from './coverage.mjs'
import { strategyCapture } from './strategySources.mjs'
import { activeEnvelopes } from './lineage.mjs'

export function projectResources(raw, { viewId, missingAttempts = [] } = {}) {
  const envelopes = activeEnvelopes(raw)
  const effort = distinctUnits(envelopes.flatMap(envelope => envelope.effort))
  const units = distinctUnits(envelopes.flatMap(envelope => [...meterUnits(envelope.meters), ...suppliedUnits(envelope.usage)]), unit => unit.identity)
  const coverage = projectCoverage(envelopes, effort, units, missingAttempts)
  const declarations = distinctUnits(envelopes.flatMap(envelope => envelope.allocations), item => item.identity)
  const allocation = allocateUnits(units, declarations, viewId)
  const effortAllocation = allocateEffort(effort, declarations, viewId)
  return { schema: 'q4-resources/v1', raw: structuredClone(raw), activeSourceIds: envelopes.map(envelope => envelope.sourceId), coverage,
    effort: { ...projectEffort(effortAllocation.counted, coverage.effortComplete && !effortAllocation.issues.length),
      entries: effort, allocationIssues: effortAllocation.issues },
    timing: projectTiming(distinctUnits(envelopes.flatMap(envelope => envelope.intervals))),
    usage: { units, status: coverage.usageComplete ? 'complete' : 'partial',
      countedIdentities: allocation.counted.map(unit => unit.identity), coveredIdentities: allocation.covered, allocation },
    meterCaptures: envelopes.flatMap(envelope => envelope.meters.filter(meter => meter.kind === 'strategy-test').map(strategyCapture)),
    evaluation: structuredClone(envelopes.at(-1)?.evaluation ?? null),
    cost: projectCost(allocation.counted, envelopes, coverage.usageComplete && !allocation.issues.length), omissions: coverage.omissions }
}
