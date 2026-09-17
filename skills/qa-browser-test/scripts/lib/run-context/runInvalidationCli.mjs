import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { nowIso, writeFileAtomic } from '../../../../../lib/json-io.mjs'
import { saveState } from './workflowState.mjs'
import { stampRunFinalizeProvenance } from './runIdentity.mjs'
import { appendEvent } from '../unit-commit/eventsLogger.mjs'
import {
  applyInvalidation,
  buildInvalidationMarker,
  invalidatedRunMessage,
  renderInvalidatedMd,
} from './runInvalidation.mjs'
import { readRunInvalidation } from './runInvalidationIo.mjs'
import { writeCampaignReportBestEffort } from '../run-reporting/campaignReportIo.mjs'

function usageError(message) {
  console.error(message)
  process.exitCode = 1
}

function refuse(reason, detail) {
  console.error(`INVALIDATE_REFUSED (${reason}): ${detail}`)
  process.exitCode = 3
}

function isMarkerObject(value) {
  return value != null && typeof value === 'object' && !Array.isArray(value)
}

async function readReasonBytes(reasonFile) {
  try {
    const bytes = await readFile(reasonFile)
    if (bytes.toString('utf8').trim() === '') return { refused: 'reason_empty', detail: `${reasonFile} is empty` }
    return { bytes }
  } catch (error) {
    return { refused: 'reason_file_unreadable', detail: error.code || error.message }
  }
}

async function checkOnly(runDir) {
  const { classification } = await readRunInvalidation(runDir)
  if (classification.state === 'active') {
    console.log(`RUN_ACTIVE ${runDir}`)
    return
  }
  console.error(invalidatedRunMessage({ runDir, classification }))
  process.exitCode = 3
}

function alreadyInvalidatedDetail(runDir) {
  return `${join(runDir, 'INVALIDATED.md')} already records a different invalidation`
}

async function writeInvalidation({ runDir, snapshot, reasonFile, bytes }) {
  const marker = buildInvalidationMarker({ reasonBytes: bytes, reasonFile, at: nowIso() })
  await writeFileAtomic(join(runDir, 'INVALIDATED.md'), renderInvalidatedMd(marker))
  const applied = applyInvalidation({ run: snapshot.run, task: snapshot.task, marker })
  const run = applied.stampedFinalizedAt ? stampRunFinalizeProvenance(applied.run) : applied.run
  await saveState({
    taskPath: join(runDir, 'task.json'),
    runPath: join(runDir, 'run.json'),
    task: applied.task,
    run,
  })
  await appendEvent(runDir, {
    kind: 'run_invalidated',
    stage: 'invalidate',
    attempt: 1,
    id: marker.sha256,
    timestamp: marker.at,
    reason_file: marker.reason_file,
    sha256: marker.sha256,
  })
  const stamp = applied.stampedFinalizedAt ? 'stamped' : 'kept'
  console.log(`RUN_INVALIDATED ${runDir} sha256=${marker.sha256} finalized_at=${stamp}`)
  // S5.3: the feature-level rollup lists this run apart from now on. Best-effort — a lost
  // rollup never changes this verb's exit code — and from the stamped state in memory.
  await writeCampaignReportBestEffort({ runDir, current: { runDir, task: applied.task, run } })
}

export async function runInvalidateCli(opts) {
  const runDir = opts.runDir
  if (opts.checkOnly) return checkOnly(runDir)
  if (!opts.reasonFile) return usageError('Error: --invalidate requires --reason-file')
  const reason = await readReasonBytes(opts.reasonFile)
  if (reason.refused) return refuse(reason.refused, reason.detail)
  const snapshot = await readRunInvalidation(runDir)
  if (snapshot.failures.length > 0) return refuse('run_state_unreadable', snapshot.failures[0])
  if (snapshot.run == null || snapshot.task == null) {
    return refuse('run_not_found', `${runDir} is missing run.json or task.json`)
  }
  if (isMarkerObject(snapshot.run.invalidated)) {
    const sha = createHash('sha256').update(reason.bytes).digest('hex')
    if (snapshot.run.invalidated.sha256 === sha) {
      console.log(`RUN_ALREADY_INVALIDATED ${runDir} sha256=${sha}`)
      return
    }
    return refuse('already_invalidated', alreadyInvalidatedDetail(runDir))
  }
  await writeInvalidation({ runDir, snapshot, reasonFile: opts.reasonFile, bytes: reason.bytes })
}
