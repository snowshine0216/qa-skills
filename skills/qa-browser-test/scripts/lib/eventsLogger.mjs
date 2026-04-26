// Pure I/O layer: idempotent JSONL append for stage lifecycle events.
// Reads/writes <runDir>/events.jsonl — one JSON object per line.
import { readFile, appendFile } from 'node:fs/promises'
import { join } from 'node:path'
import { buildStartEvent, buildEndEvent } from '../../../../lib/cost-tracker/index.mjs'

const EVENTS_FILE = 'events.jsonl'

function idempotencyKey(event) {
  return `${event.kind}::${event.stage}::${event.attempt}`
}

export async function readEvents(runDir) {
  let raw
  try {
    raw = await readFile(join(runDir, EVENTS_FILE), 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return []
    throw error
  }
  return raw.split('\n').filter(l => l.trim()).flatMap(l => {
    try { return [JSON.parse(l)] } catch { return [] }
  })
}

async function appendEvent(runDir, event) {
  const existing = await readEvents(runDir)
  const key = idempotencyKey(event)
  if (existing.some(e => idempotencyKey(e) === key)) return
  await appendFile(join(runDir, EVENTS_FILE), JSON.stringify(event) + '\n', 'utf8')
}

export async function appendStartEvent(runDir, { stage, attempt = 1, timestamp }) {
  const event = buildStartEvent({ stage, attempt, timestamp })
  await appendEvent(runDir, event)
}

export async function appendEndEvent(runDir, { stage, attempt = 1, timestamp }) {
  const event = buildEndEvent({ stage, attempt, timestamp })
  await appendEvent(runDir, event)
}
