// I/O boundary: resumable JSON authoring before canonical sharding/Setup planning.
import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { readJson, writeJson } from '../../../../../lib/json-io.mjs'
import { buildDispatchRequest } from '../../../../../lib/dispatchEnvelope.mjs'
import { readEvents, appendEvent } from '../unit-commit/eventsLogger.mjs'
import { beginStageWithEvent, saveState } from '../run-context/workflowState.mjs'
import { parseQaPlan } from './parseQaPlan.mjs'
import { descriptionWaveId } from './checkpointDescriptionPublication.mjs'
import { createCheckpointPresentation } from './checkpointPresentation.mjs'
import { buildDescriptionPackets } from './checkpointDescriptionContext.mjs'
import { DESCRIPTION_DRAFT_CEILING, validateDescriptionDraft } from './checkpointDescriptionDraft.mjs'
export async function loadDescriptionContext(runDir) {
  const coverageManifest = await readJson(join(runDir, 'coverage_execution_manifest.json'), null)
  const sourcePlanBytes = await readFile(join(runDir, 'context/qa_plan_input.md'))
  return { coverageManifest, sourcePlanBytes, sourcePlanSha256: sha256Bytes(sourcePlanBytes), parsedPlan: parseQaPlan(sourcePlanBytes.toString('utf8')) }
}
async function readDraft(path, packet, context) {
  const bytes = await readFile(path).catch((e) => { if (e.code === 'ENOENT') return null; throw e })
  if (!bytes || bytes.length > DESCRIPTION_DRAFT_CEILING) return null
  let draft
  try {
    draft = JSON.parse(bytes)
  } catch (error) {
    if (error instanceof SyntaxError) return null
    throw error
  }
  const valid = validateDescriptionDraft(draft, packet, context)
  return valid.ok ? { entries: valid.entries, sha256: sha256Bytes(bytes) } : null
}
export async function runCheckpointDescriptionStage(state, opts, extra = {}) {
  const { runDir } = opts
  const context = { ...await loadDescriptionContext(runDir), ...extra }
  const packets = buildDescriptionPackets(context)
  const waveId = descriptionWaveId(packets)
  const events = await readEvents(runDir, { strict: true })
  const directory = join(runDir, '.staging/checkpoint-descriptions')
  await mkdir(directory, { recursive: true })
  const settled = [], requests = []
  for (const packet of packets) {
    const output = join(directory, `${packet.id}.json`)
    const dispatched = events.some((e) => e.kind === 'checkpoint_description_dispatched' && e.packet_id === packet.id && e.wave_id === waveId)
    const draft = dispatched ? await readDraft(output, packet, context) : null
    if (draft) { settled.push({ packet, ...draft }); continue }
    const attempt = events.filter((e) => e.kind === 'checkpoint_description_dispatched' && e.packet_id === packet.id).length + 1
    if (attempt > 3) throw new Error(`checkpoint description packet ${packet.id}: failed after 3 planner attempts`)
    requests.push({ packet_id: packet.id, attempt, ...buildDispatchRequest({ agentName: 'qa-test-planner',
      args: { label: `checkpoint-descriptions-${packet.id.slice(0, 12)}`, task: packet.prompt, output_file: output, output_format: 'json' } }) })
  }
  if (!requests.length) {
    const entries = [...(extra.retainedEntries || []), ...settled.flatMap((p) => p.entries)]
    const byId = new Map(entries.map((e) => [e.check_id, e]))
    const ordered = context.coverageManifest.checks.filter((c) => context.coverageManifest.execution_units.some((u) => u.kind === 'browser' && u.id === c.unit_id)).map((c) => byId.get(c.check_id))
    return { context, settled, presentation: createCheckpointPresentation({ manifest: context.coverageManifest, ...context, entries: ordered }) }
  }
  if (extra.rewriteRequests?.length && state.task.stages.test_plan.status === 'in_progress'
    && state.task.stages.test_plan.checkpoint_description_wave_id !== waveId) throw new Error('CHECKPOINT_MIGRATION_BUSY')
  const manifestPath = join(runDir, 'spawn_manifest_test_plan.json')
  await writeJson(manifestPath, { requests })
  const begun = await beginStageWithEvent(state.task, state.run, 'test_plan', { runDir })
  for (const request of requests) await appendEvent(runDir, { kind: 'checkpoint_description_dispatched', stage: 'test_plan',
    wave_id: waveId, packet_id: request.packet_id, id: request.packet_id, attempt: request.attempt, manifest_path: manifestPath })
  await saveState({ ...state, ...begun, task: { ...begun.task, stages: { ...begun.task.stages,
    test_plan: { ...begun.task.stages.test_plan, checkpoint_description_wave_id: waveId } } } })
  throw Object.assign(new Error('spawn'), { type: 'SpawnSignal', manifestPath })
}
