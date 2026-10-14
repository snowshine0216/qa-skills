import { appendFile, mkdir, readFile, readdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { withCommitLock } from '../unit-commit/commitLock.mjs'
import { readEvents } from '../unit-commit/eventsLogger.mjs'
import { validateCheckpoint } from './checkpoints.mjs'

const journalPath = (runDir) => join(runDir, 'control', 'events.jsonl')
const receiptPath = (runDir) => join(runDir, 'control', 'checkpoint_receipt.json')
const unitOf = (event) => event.id ?? event.scenario_id ?? event.object_name

function parseJournal(raw) {
  if (!raw) return []
  const lines = raw.split('\n')
  return lines.flatMap((line, index) => {
    if (!line) return []
    try { return [JSON.parse(line)] } catch (error) {
      if (index === lines.length - 1) return []
      throw new Error(`CONTROLLER_JOURNAL_CORRUPT: line ${index + 1}`)
    }
  })
}

async function readJournal(runDir) {
  return parseJournal(await readFile(journalPath(runDir), 'utf8').catch((error) => {
    if (error.code === 'ENOENT') return ''
    throw error
  }))
}

export const readControllerEvents = readJournal

async function checkpointFiles(runDir) {
  const starts = await readEvents(runDir)
  const current = new Map()
  for (const event of starts) {
    if (event.kind !== 'scenario_start' && event.kind !== 'object_start') continue
    const kind = event.unit_kind === 'auxiliary' ? 'auxiliary' : 'scenario'
    current.set(`${kind}:${unitOf(event)}`, { kind, unitId: unitOf(event), generation: event.attempt })
  }
  const groups = await Promise.all([...current.values()].map(async (entry) => {
    const root = entry.kind === 'auxiliary' ? 'auxiliary' : 'scenarios'
    const dir = join(runDir, root, entry.unitId, 'attempts', String(entry.generation), 'checkpoints')
    const names = await readdir(dir).catch((error) => error.code === 'ENOENT' ? [] : Promise.reject(error))
    return names.filter((name) => /^\d+\.json$/.test(name)).map((name) => join(dir, name))
  }))
  return groups.flat()
}

const identityOf = (record) => `${record.run_id}:${record.unit_id}:${record.generation}:${record.sequence}`
const digestOf = (record) => sha256Bytes(canonicalLeanJson(record))

async function appendNewEvents(runDir, paths, existing) {
  const byIdentity = new Map(existing.map((event) => [event.identity, event.checkpoint_digest]))
  const accepted = []
  for (const path of paths) {
    const checkpoint = await validateCheckpoint(runDir, JSON.parse(await readFile(path, 'utf8')))
    const identity = identityOf(checkpoint)
    const digest = digestOf(checkpoint)
    if (byIdentity.has(identity) && byIdentity.get(identity) !== digest) {
      throw new Error(`CONTROLLER_EVENT_CONFLICT: ${identity}`)
    }
    if (byIdentity.has(identity)) continue
    const event = { schema_version: 'qbt-controller-event/v1', type: 'checkpoint', identity,
      checkpoint_digest: digest, ...checkpoint }
    await mkdir(dirname(journalPath(runDir)), { recursive: true })
    await appendFile(journalPath(runDir), canonicalLeanJson(event), 'utf8')
    byIdentity.set(identity, digest)
    accepted.push(event)
  }
  return accepted
}

function contiguous(events) {
  const sequences = new Set(events.map((event) => event.sequence))
  let value = 0
  while (sequences.has(value + 1)) value += 1
  return value
}
function sequenceGaps(events) {
  const sequences = new Set(events.map((event) => event.sequence))
  const max = Math.max(0, ...sequences)
  return Array.from({ length: max }, (_, index) => index + 1)
    .filter((sequence) => !sequences.has(sequence))
    .map((sequence) => ({ sequence, reason: 'sequence_gap', code: 'CHECKPOINT_SEQUENCE_GAP' }))
}

function groupAttempts(events) {
  return [...events.filter((event) => event.type === 'checkpoint'
    && event.unit_id && Number.isInteger(event.generation) && Number.isInteger(event.sequence))
    .reduce((groups, event) => {
    const key = `${event.kind}:${event.unit_id}:${event.generation}`
    const prior = groups.get(key) ?? []
    return groups.set(key, [...prior, event])
  }, new Map()).values()]
}

async function publishAttemptControl(runDir, events) {
  for (const group of groupAttempts(events)) {
    const [sample] = group
    const root = sample.kind === 'auxiliary' ? 'auxiliary' : 'scenarios'
    const dir = join(runDir, root, sample.unit_id, 'attempts', String(sample.generation))
    const highest = contiguous(group)
    const decision = { schema_version: 'qbt-control-response/v1', generation: sample.generation,
      decision_sequence: 1, decision_id: `decision-${sha256Bytes(canonicalLeanJson({
        unit_id: sample.unit_id, generation: sample.generation, event_cursor: events.length,
      })).slice(0, 24)}`, decision: 'continue', reason: 'checkpoint_observed',
      evidence_cursor: events.length }
    const existing = await readJson(join(dir, 'control_response.json'), null)
    if (!existing) {
      await writeJsonAtomic(join(dir, 'control_responses', '1.json'), decision)
      await writeJsonAtomic(join(dir, 'control_response.json'), decision)
    }
    const current = existing ?? decision
    const rejectionDir = join(dir, 'checkpoint_rejections')
    const rejectionNames = await readdir(rejectionDir).catch((error) => error.code === 'ENOENT' ? [] : Promise.reject(error))
    const explicitRejections = await Promise.all(rejectionNames.map((name) => readJson(join(rejectionDir, name), null)))
    const receipt = { schema_version: 'qbt-checkpoint-receipt/v1', generation: sample.generation,
      highest_contiguous_sequence: highest, event_cursor: events.length,
      rejected_sequences: [...sequenceGaps(group), ...explicitRejections.filter(Boolean)],
      current_decision_id: current.decision_id }
    await writeJsonAtomic(join(dir, 'checkpoint_receipt.json'), receipt)
  }
}

export function activePrerequisiteBlockers(events) {
  return events.filter((event) => event.observation_kind === 'prerequisite_failure')
    .map((event) => ({ ...event.blocker_candidate, evidence_refs: event.evidence_refs,
      unit_id: event.unit_id, generation: event.generation, sequence: event.sequence }))
}

export async function drainCheckpoints(runDir, { failAfterAppend = false, commitClaim } = {}) {
  return withCommitLock(runDir, async () => {
    const existing = await readJournal(runDir)
    await appendNewEvents(runDir, await checkpointFiles(runDir), existing)
    if (failAfterAppend) throw new Error('CHECKPOINT_FAULT_AFTER_APPEND')
    const events = await readJournal(runDir)
    const receipt = { schema_version: 'qbt-checkpoint-receipt/v1',
      highest_contiguous_sequence: contiguous(events), event_cursor: events.length,
      rejected_sequences: [] }
    await writeJsonAtomic(receiptPath(runDir), receipt)
    await publishAttemptControl(runDir, events)
    return { receipt, active_blockers: activePrerequisiteBlockers(events) }
  }, { claim: commitClaim })
}

export async function appendControllerEvent(runDir, event, { commitClaim } = {}) {
  return withCommitLock(runDir, async () => {
    await mkdir(dirname(journalPath(runDir)), { recursive: true })
    await appendFile(journalPath(runDir), canonicalLeanJson(event), 'utf8')
    return event
  }, { claim: commitClaim })
}

export const readCheckpointReceipt = (runDir) => readJson(receiptPath(runDir), null)
