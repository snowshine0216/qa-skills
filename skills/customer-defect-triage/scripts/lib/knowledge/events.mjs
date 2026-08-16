import { dirname } from 'node:path'
import { canonicalJson } from '../canonical-json.mjs'
import { readText, withFsDeps } from '../journal/io.mjs'
import { fail, isClosureRevision, isIssueKey } from './identity.mjs'
import { eventsFile, recordFile } from './paths.mjs'

export const OPERATIONAL_SYNCED = 'knowledge.operational_synced'
export const CLOSURE_SUPERSEDED = 'knowledge.closure_superseded'

const withEventDeps = (deps = {}) => withFsDeps(deps)

export const operationalSyncedEvent = ({ issueKey, lifecycleGeneration, closureRevision }) => (
  Object.freeze({ type: OPERATIONAL_SYNCED, issueKey, lifecycleGeneration, closureRevision })
)

export const closureSupersededEvent = ({ issueKey, closureRevision, reopenRevision }) => (
  Object.freeze({ type: CLOSURE_SUPERSEDED, issueKey, closureRevision, reopenRevision })
)

const parseEvents = (text) => (
  text?.trim() ? text.trim().split('\n').map((line) => JSON.parse(line)) : []
)

export const readKnowledgeEvents = async ({ outputRoot, issueKey }, deps) => (
  parseEvents(await readText(eventsFile(outputRoot, issueKey), withEventDeps(deps)))
)

const alreadyRecorded = (events, event) => events.some((item) => canonicalJson(item) === canonicalJson(event))

const exists = async (path, deps) => {
  try {
    await deps.stat(path)
    return true
  } catch (error) {
    if (error?.code === 'ENOENT') return false
    throw error
  }
}

export const appendKnowledgeEvent = async ({ outputRoot, issueKey, event }, deps) => {
  const io = withEventDeps(deps)
  const path = eventsFile(outputRoot, issueKey)
  const events = parseEvents(await readText(path, io))
  if (alreadyRecorded(events, event)) return { appended: false }
  await io.mkdir(dirname(path), { recursive: true })
  const handle = await io.open(path, 'a')
  try {
    await handle.write(`${JSON.stringify(event)}\n`)
  } finally {
    await handle.close()
  }
  return { appended: true }
}

export const supersessionByClosure = (events) => {
  const mapped = new Map()
  for (const event of events) {
    if (event?.type === CLOSURE_SUPERSEDED) mapped.set(event.closureRevision, event.reopenRevision)
  }
  return mapped
}

export const markClosureSuperseded = async ({
  issueKey, closureRevision, reopenRevision, outputRoot,
}, deps) => {
  if (!isIssueKey(issueKey)) fail('ISSUE_KEY_MISMATCH')
  if (!isClosureRevision(closureRevision) || !isClosureRevision(reopenRevision)) {
    fail('MISSING_CLOSURE_REVISION')
  }
  const io = withEventDeps(deps)
  if (!await exists(recordFile(outputRoot, issueKey, closureRevision), io)) fail('MISSING_CLOSURE_REVISION')
  return appendKnowledgeEvent({
    outputRoot,
    issueKey,
    event: closureSupersededEvent({ issueKey, closureRevision, reopenRevision }),
  }, io)
}
