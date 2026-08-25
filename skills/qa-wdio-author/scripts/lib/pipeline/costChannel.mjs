import { appendFile, mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  buildCloseEvent,
  buildFailEvent,
  buildOpenEvent,
  findOpenAttempt,
  shouldRecordClose,
  shouldRecordOpen,
} from '../../../../../lib/cost-tracker/lifecycle.mjs'
import { COST_EVENTS_FILENAME } from '../../../../../lib/run-trace/reportIo.mjs'

export { COST_EVENTS_FILENAME }

export async function readCostEvents(runDir) {
  let raw = ''
  try {
    raw = await readFile(join(runDir, COST_EVENTS_FILENAME), 'utf8')
  } catch {
    return []
  }
  return raw.split('\n').filter(Boolean).flatMap((line) => {
    try { return [JSON.parse(line)] } catch { return [] }
  })
}

export async function appendCostEvent(runDir, event) {
  await mkdir(runDir, { recursive: true })
  await appendFile(join(runDir, COST_EVENTS_FILENAME), `${JSON.stringify(event)}\n`, 'utf8')
}

/** Pure: next attempt for a stage, derived from start events already on disk. */
export function nextAttempt(events, stage) {
  const attempts = events
    .filter((event) => event.stage === stage && event.kind === 'start')
    .map((event) => Number(event.attempt) || 0)
  return Math.max(0, ...attempts) + 1
}

export async function openStageCost(runDir, stage, timestamp) {
  const events = await readCostEvents(runDir)
  const open = findOpenAttempt(events, stage)
  if (open) return open
  const attempt = nextAttempt(events, stage)
  if (shouldRecordOpen(events, stage, attempt)) {
    await appendCostEvent(runDir, buildOpenEvent({ stage, attempt, timestamp }))
  }
  return attempt
}

export async function closeStageCost(runDir, stage, timestamp) {
  const events = await readCostEvents(runDir)
  const attempt = findOpenAttempt(events, stage)
  if (!attempt || !shouldRecordClose(events, stage, attempt)) return attempt
  await appendCostEvent(runDir, buildCloseEvent({ stage, attempt, timestamp }))
  return attempt
}

export async function failStageCost(runDir, stage, timestamp, error = '') {
  const events = await readCostEvents(runDir)
  const attempt = findOpenAttempt(events, stage)
  if (!attempt || !shouldRecordClose(events, stage, attempt)) return attempt
  await appendCostEvent(runDir, buildFailEvent({ stage, attempt, timestamp, error }))
  return attempt
}
