// Whole-generation rendering retains planner/runtime fields by unit identity.
import { partitionProgressUnits } from '../progress-tracking/progressLayout.mjs'
import { extractUnitBlocks } from '../progress-tracking/progressFragment.mjs'
import { rewriteCheckpointChecksSection } from '../progress-tracking/checkpointSections.mjs'
import { resolveCheckpointRows } from '../progress-tracking/checkpointResolution.mjs'
import { checkpointDescriptor } from '../progress-tracking/checkpointContext.mjs'
import { stageProgressReplacement } from '../progress-tracking/progressStore.mjs'
import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'
import { buildProgressHeader } from './progressScaffold.mjs'
export function descriptionPartition(progress, context) {
  const blocks = new Map(progress.shards.flatMap((s) => extractUnitBlocks(s.text)).map((b) => [b.id, b.text]))
  const render = (unit, manifest) => {
    const expectedCheckIds = manifest.checks.filter((check) => check.unit_id === unit.id).map((check) => check.check_id)
    return rewriteCheckpointChecksSection(blocks.get(unit.id), unit.id, (rows) => {
      const resolved = resolveCheckpointRows({ unitId: unit.id, lines: rows, presentation: progress.checkpointPresentation, expectedCheckIds })
      const statusById = new Map(resolved.map(({ check_id, status }) => [check_id, status]))
      return context.checkpointPresentation.entries.filter((entry) => entry.unit_id === unit.id)
        .map((entry) => `- [${glyphFor(statusById.get(entry.check_id))}] ${entry.text}`)
    })
  }
  return partitionProgressUnits(context.coverageManifest, render, progress.manifest.policy)
}

function glyphFor(status) {
  return { pending: ' ', pass: 'x', fail: '!', blocked: '~' }[status]
}
export async function stageDescriptionCandidate(path, progress, context) {
  const partition = descriptionPartition(progress, context)
  const descriptor = { ...progress.manifest, checkpoint_presentation: checkpointDescriptor(context.checkpointPresentation),
    unit_order: partition.unitOrder, shards: partition.shards.map((s) => ({ id: s.id, family: s.family, file: `${s.id}.md`, unit_ids: s.unitIds, count: s.unitIds.length, bytes: s.bytes })) }
  return stageProgressReplacement(path, { descriptorBytes: canonicalLeanJson(descriptor), checkpointBytes: canonicalLeanJson(context.checkpointPresentation),
    headerBytes: buildProgressHeader({ manifest: context.coverageManifest, envInfo: context.envInfo, objects: context.objectsAggregate, ...context }),
    shards: partition.shards.map((s) => ({ file: `${s.id}.md`, bytes: s.text })) }, context)
}
