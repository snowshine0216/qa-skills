// Pure scaffold comparison inputs for planning-wave detection.
import { partitionProgressUnits } from '../progress-tracking/progressLayout.mjs'
import { DEFAULT_PROGRESS_POLICY } from '../progress-tracking/progressPolicy.mjs'
import { renderUnitScaffold } from '../test-plan/progressScaffold.mjs'

export function freshScaffoldTextByShardId(coverageManifest, policy, planAccess, checkpointPresentation = null) {
  const renderScaffold = (unit, manifest) => renderUnitScaffold(unit, manifest, { planAccess, checkpointPresentation })
  const partition = partitionProgressUnits(coverageManifest, renderScaffold, policy || DEFAULT_PROGRESS_POLICY)
  return new Map(partition.shards.map((shard) => [shard.id, shard.text]))
}

// Pure: shards never yet successfully promoted — current canonical text is
// still byte-identical to a freshly-rendered scaffold.
export function basePendingShardIds(structural, freshTextByShardId) {
  return structural.shards
    .filter((s) => s.text === freshTextByShardId.get(s.id))
    .map((s) => s.id)
}
