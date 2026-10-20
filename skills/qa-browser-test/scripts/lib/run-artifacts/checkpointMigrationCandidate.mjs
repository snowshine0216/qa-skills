import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { buildProgressHeader } from '../test-plan/progressScaffold.mjs'
import { checkpointDescriptor } from '../progress-tracking/checkpointContext.mjs'
import { checkpointError, PRESENTATION_MARKER } from '../test-plan/checkpointPresentation.mjs'
import { extractUnitBlocks } from '../progress-tracking/progressFragment.mjs'
import { renderHumanCheckpointReferences } from '../progress-tracking/checkpointHumanReferences.mjs'
import { stageProgressReplacement } from '../progress-tracking/progressStore.mjs'
import { childPath, readMigrationJson, safePath } from './checkpointMigrationFiles.mjs'

export async function loadMigrationBaseline(runDir, historicalOriginals) {
  const directory = join(runDir, 'test_progress')
  const descriptor = await readMigrationJson(join(directory, 'manifest.json'), 'CHECKPOINT_PRESENTATION_UNSUPPORTED')
  if (descriptor.checkpoint_presentation) throw checkpointError('CHECKPOINT_PRESENTATION_UNSUPPORTED')
  const headerBytes = await readFile(join(directory, 'header.md'))
  const historical = historicalOriginals ? await readMigrationJson(historicalOriginals, 'CHECKPOINT_MIGRATION_BASELINE_INVALID') : null
  if (historical && (historical.run !== runDir || !Array.isArray(historical.originals))) throw checkpointError('CHECKPOINT_MIGRATION_BASELINE_INVALID')
  if (!Array.isArray(descriptor.shards) || historical && historical.originals.length !== descriptor.shards.length) throw checkpointError('CHECKPOINT_MIGRATION_BASELINE_INVALID')
  const shards = await Promise.all(descriptor.shards.map(async (shard) => {
    const ref = historical?.originals.find((entry) => entry.file === shard.file)
    if (historical && !ref) throw checkpointError('CHECKPOINT_MIGRATION_BASELINE_INVALID')
    const directory = historical ? childPath(dirname(historicalOriginals), 'originals') : join(runDir, 'test_progress/shards')
    const path = await safePath(childPath(directory, shard.file))
    const bytes = await readFile(path)
    if (ref && (sha256Bytes(bytes) !== ref.sha256 || bytes.length !== ref.bytes)) throw checkpointError('CHECKPOINT_MIGRATION_BASELINE_INVALID')
    return { ...shard, bytes, input: { path, sha256: sha256Bytes(bytes) } }
  }))
  return { descriptor, descriptorBytes: canonicalLeanJson(descriptor), headerBytes, shards,
    historical: !!historical, inputs: shards.map((shard) => shard.input) }
}

export function assertMechanicalHeader(baseline, context, presentation) {
  const args = { manifest: context.coverageManifest, envInfo: context.envInfo, objects: context.objectsAggregate, planAccess: context.planAccess }
  const before = buildProgressHeader(args), after = buildProgressHeader({ ...args, checkpointPresentation: presentation })
  if (baseline.headerBytes.toString('utf8') !== before || after.replace(`${PRESENTATION_MARKER}\n\n`, '') !== before) throw checkpointError('PROGRESS_HEADER_MISMATCH')
  return after
}

function proseBlock(block, presentation) {
  let checks = false
  return block.text.split('\n').map((line) => {
    if (/^\*\*\w[\w ]*:\*\*/.test(line)) checks = line === '**Checks:**'
    if (!checks || !line.trim() || line === '**Checks:**') return line
    const row = /^- \[([ xX!~?\-])\] `([a-f0-9]{64})`(?: .*)?$/.exec(line)
    const entry = row && presentation.entries.find((entry) => entry.unit_id === block.id && entry.check_id === row[2])
    if (!entry) throw checkpointError('CHECKPOINT_ROW_UNKNOWN', { unit_id: block.id })
    return `- [${row[1]}] ${entry.text}`
  }).join('\n')
}

export function migrationCandidateFiles(baseline, context, presentation) {
  const headerBytes = assertMechanicalHeader(baseline, context, presentation)
  const shards = baseline.shards.map((shard) => {
    const prose = extractUnitBlocks(shard.bytes.toString('utf8')).map((block) => proseBlock(block, presentation)).join('\n')
    const references = renderHumanCheckpointReferences(prose, presentation)
    return { ...shard, bytes: references.text, references: references.replaced }
  })
  const descriptor = { ...baseline.descriptor, checkpoint_presentation: checkpointDescriptor(presentation),
    shards: baseline.descriptor.shards.map((shard, i) => ({ ...shard, bytes: Buffer.byteLength(shards[i].bytes) })) }
  return { descriptorBytes: canonicalLeanJson(descriptor), headerBytes, shards, checkpointBytes: canonicalLeanJson(presentation) }
}

export async function stageMigrationCandidate(directory, baseline, context, presentation) {
  const files = migrationCandidateFiles(baseline, context, presentation)
  const progress = await stageProgressReplacement(directory, files, { ...context, checkpointPresentation: presentation })
  const headerBytes = files.headerBytes
  return { progress, humanReferences: { replaced: files.shards.reduce((total, shard) => total + shard.references, 0), remaining_known_ids: 0 },
    header: { before_sha256: sha256Bytes(baseline.headerBytes), after_sha256: sha256Bytes(headerBytes), non_format_bytes_equal: true } }
}

const historyOf = (progress) => progress.parsed.scenarios.map((unit) => ({ unit_id: unit.id, status: unit.status,
  checks: unit.checks.map((check) => ({ check_id: check.check_id, status: check.status })) }))

export function compareMigrationHistory(before, after, captured) {
  const historical = historyOf(before), candidate = historyOf(after)
  const checksBefore = historical.flatMap((unit) => unit.checks), checksAfter = candidate.flatMap((unit) => unit.checks)
  const idsEqual = canonicalLeanJson(checksBefore.map((check) => check.check_id)) === canonicalLeanJson(checksAfter.map((check) => check.check_id))
  const statusesEqual = canonicalLeanJson(historical) === canonicalLeanJson(candidate)
  if (!idsEqual || !statusesEqual) throw checkpointError('CHECKPOINT_MIGRATION_HISTORY_CONFLICT')
  const evidence = Object.fromEntries(Object.entries(captured).filter(([path]) => /^(?:scenarios|objects|screenshots|derived|reports)\//.test(path)))
  return { check_ids_equal: idsEqual, check_statuses_equal: statusesEqual, units: historical, history_sha256: sha256Bytes(canonicalLeanJson(historical)),
    preserved_evidence_sha256: sha256Bytes(canonicalLeanJson(evidence)), preserved_evidence_files: Object.values(evidence).filter(Boolean).length }
}
