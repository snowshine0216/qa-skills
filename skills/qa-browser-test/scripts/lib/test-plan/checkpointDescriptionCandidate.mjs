// Whole-generation rendering retains planner/runtime fields by unit identity.
import { partitionProgressUnits } from '../progress-tracking/progressLayout.mjs'
import { extractUnitBlocks } from '../progress-tracking/progressFragment.mjs'
import { checkpointDescriptor } from '../progress-tracking/checkpointContext.mjs'
import { stageProgressReplacement } from '../progress-tracking/progressStore.mjs'
import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'
import { buildProgressHeader } from './progressScaffold.mjs'
export function descriptionPartition(progress, context) {
  const blocks = new Map(progress.shards.flatMap((s) => extractUnitBlocks(s.text)).map((b) => [b.id, b.text]))
  const oldEntries = new Map(progress.checkpointPresentation.entries.map((e) => [e.check_id, e]))
  const render = (unit, manifest) => {
    const text = blocks.get(unit.id)
    const [prefix, body] = text.split('**Checks:**\n')
    const notesAt = body.search(/\n\*\*[^*]+:\*\*/)
    const tail = notesAt < 0 ? '' : body.slice(notesAt)
    const rows = body.slice(0, notesAt < 0 ? undefined : notesAt).trimEnd().split('\n')
    const glyphs = new Map(manifest.checks.filter((c) => c.unit_id === unit.id).map((c) => {
      const row = rows.find((r) => r.slice(6) === oldEntries.get(c.check_id).text)
      return [c.check_id, row[3]]
    }))
    const checks = context.checkpointPresentation.entries.filter((e) => e.unit_id === unit.id)
      .map((e) => `- [${glyphs.get(e.check_id)}] ${e.text}`).join('\n')
    return `${prefix}**Checks:**\n${checks}${tail}\n`.replace(/\n+$/, '\n')
  }
  return partitionProgressUnits(context.coverageManifest, render, progress.manifest.policy)
}
export async function stageDescriptionCandidate(path, progress, context) {
  const partition = descriptionPartition(progress, context)
  const descriptor = { ...progress.manifest, checkpoint_presentation: checkpointDescriptor(context.checkpointPresentation),
    unit_order: partition.unitOrder, shards: partition.shards.map((s) => ({ id: s.id, family: s.family, file: `${s.id}.md`, unit_ids: s.unitIds, count: s.unitIds.length, bytes: s.bytes })) }
  return stageProgressReplacement(path, { descriptorBytes: canonicalLeanJson(descriptor), checkpointBytes: canonicalLeanJson(context.checkpointPresentation),
    headerBytes: buildProgressHeader({ manifest: context.coverageManifest, envInfo: context.envInfo, objects: context.objectsAggregate, ...context }),
    shards: partition.shards.map((s) => ({ file: `${s.id}.md`, bytes: s.text })) }, context)
}
