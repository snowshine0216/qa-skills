import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'
import { deferOutOfScopeEntries, undeferEntries, deferredCloneAliases } from './scopeDeferral.mjs'
import { checkpointError } from '../test-plan/checkpointPresentation.mjs'

export function replayFixtureScope(baseline, liveObjects, { scope } = {}) {
  if (!scope) return baseline
  let aggregate = baseline
  for (const live of liveObjects.strategy_objects ?? []) {
    const prior = baseline.strategy_objects?.find((entry) => entry.name === live.name)
    if (!prior) continue
    if (live.undeferred_by && canonicalLeanJson(live.undeferred_by) !== canonicalLeanJson(prior.undeferred_by)) {
      const observation = live.undeferred_by
      const segment = scope.segments?.find((s) => s.index === observation.segment)
      const owner = prior.clone_owner?.scenario_id
      const scenarioIds = (segment?.selected_ids ?? []).map((id) => id.split('--')[0])
      if (!segment || observation.at !== segment.created_at || !scenarioIds.includes(owner)) throw checkpointError('CHECKPOINT_REVIEW_REQUIRED')
      aggregate = undeferEntries({ aggregate, scenarioIds: [owner], undeferredAt: observation.at, segment: segment.index })
    }
    if (live.deferred_at && live.deferred_at !== prior.deferred_at) {
      const scenarioIds = (scope.selected_ids ?? []).map((id) => id.split('--')[0])
      const aliases = deferredCloneAliases({ aggregate, scenarioIds })
      if (!aliases.includes(prior.name) || !Number.isFinite(Date.parse(live.deferred_at))) throw checkpointError('CHECKPOINT_REVIEW_REQUIRED')
      aggregate = deferOutOfScopeEntries({ aggregate, deferredAliases: [prior.name], deferredAt: live.deferred_at })
    }
  }
  return aggregate
}
