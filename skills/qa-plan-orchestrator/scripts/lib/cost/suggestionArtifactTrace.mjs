import { createHash } from 'node:crypto'
import { constants } from 'node:fs'
import { access, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { nowIso } from '../../../../../lib/json-io.mjs'
import { buildIoRecord } from '../../../../../lib/run-trace/events.mjs'
import { recordTraceWriteFailure } from '../../../../../lib/run-trace/stickyFlag.mjs'
import { appendTrace } from '../../../../../lib/run-trace/writer.mjs'
import { resolveTraceAttempt } from '../workflowState/phaseLifecycle.mjs'

const MAX_TRACE_BYTES = 32 * 1024 * 1024
const MAX_HASH_BYTES = 8 * 1024 * 1024

async function recordFailure(runDir, reason) {
  console.warn(`[cost-tracker] ${reason}`)
  await recordTraceWriteFailure(runDir, { reason, at: nowIso() })
}

export async function suggestionArtifactReadiness(runDir, path) {
  try {
    await access(path, constants.R_OK)
    return 'present'
  } catch (error) {
    if (error.code === 'ENOENT') return 'absent'
    await recordFailure(runDir, `suggestion artifact access failed: ${error.message}`)
    return 'unreadable'
  }
}

export async function hasSuggestionCompletion(runDir, path) {
  try {
    return (await traceText(runDir)).split('\n').filter(Boolean).some((line) => {
      const row = JSON.parse(line)
      return row.kind === 'llm' && row.stage === 'phase7' && row.lifecycle === 'completed' && row.output_path === path
    })
  } catch (error) {
    void error
    return false
  }
}

async function traceText(runDir) {
  const path = join(runDir, 'trace.jsonl')
  try {
    const info = await stat(path)
    if (info.size > MAX_TRACE_BYTES) throw new Error(`trace exceeds ${MAX_TRACE_BYTES} bytes`)
    return await readFile(path, 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return ''
    throw error
  }
}

function latestOutput(text, path) {
  return text.split('\n').filter(Boolean).reduce((found, line) => {
    const row = JSON.parse(line)
    return row.kind === 'io' && row.stage === 'phase7' && row.direction === 'out' && row.path === path
      ? row
      : found
  }, null)
}

async function measurement(path) {
  const info = await stat(path)
  if (info.size > MAX_HASH_BYTES) return { bytes: info.size, sha256: null }
  const body = await readFile(path)
  return { bytes: info.size, sha256: createHash('sha256').update(body).digest('hex') }
}

const matches = (latest, current, attempt) => latest?.present === true
  && latest.declared === true
  && latest.attempt === attempt
  && latest.bytes === current.bytes
  && current.sha256 !== null
  && latest.sha256 === current.sha256

export async function tracePhase7Output(runDir, path) {
  try {
    const attempt = await resolveTraceAttempt(runDir, 'phase7')
    const current = await measurement(path)
    if (matches(latestOutput(await traceText(runDir), path), current, attempt)) return
    await appendTrace(runDir, buildIoRecord({
      stage: 'phase7', attempt, timestamp: nowIso(), direction: 'out', path,
      declared: true, present: true, ...current,
    }))
  } catch (error) {
    await recordFailure(runDir, `suggestion artifact trace failed: ${error.message}`)
  }
}
