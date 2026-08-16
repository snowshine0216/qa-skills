import { dirname } from 'node:path'
import { readdir } from 'node:fs/promises'
import { writeAtomicJson, withFsDeps } from '../journal/io.mjs'
import { deepFreeze } from '../observation/schema.mjs'
import { fail, isClosureRevision } from './identity.mjs'
import { readKnowledgeEvents, supersessionByClosure } from './events.mjs'
import { validateClosedDefectRecord } from './record.mjs'
import {
  closuresDir, relativeRecordPath, recordFile, summaryFile,
} from './paths.mjs'
import { renderClosedSummary } from './summary.mjs'

const withInventoryDeps = (deps = {}) => ({ ...withFsDeps(deps), readdir: deps.readdir ?? readdir })

const exists = async (path, deps) => {
  try {
    await deps.stat(path)
    return true
  } catch (error) {
    if (error?.code === 'ENOENT') return false
    throw error
  }
}

const listNames = async (path, deps) => {
  try {
    return await deps.readdir(path)
  } catch (error) {
    if (error?.code === 'ENOENT') return []
    throw error
  }
}

const readJson = async (path, deps) => JSON.parse(await deps.readFile(path, 'utf8'))

const compareClosures = (left, right) => (
  left.closedAt === right.closedAt
    ? left.closureRevision.localeCompare(right.closureRevision)
    : left.closedAt.localeCompare(right.closedAt)
)

const writeCreated = async (record, outputRoot, deps) => {
  const path = recordFile(outputRoot, record.issueKey, record.closureRevision)
  await deps.mkdir(dirname(path), { recursive: true })
  await writeAtomicJson(path, record, deps)
  await deps.writeFile(summaryFile(outputRoot, record.issueKey, record.closureRevision), `${renderClosedSummary(record)}\n`)
  return { created: true, recordPath: relativeRecordPath(record.issueKey, record.closureRevision) }
}

export const syncClosedRecord = async ({ record, outputRoot }, deps) => {
  const validation = validateClosedDefectRecord(record)
  if (!validation.ok) fail(validation.errors[0])
  const io = withInventoryDeps(deps)
  const path = recordFile(outputRoot, record.issueKey, record.closureRevision)
  if (await exists(path, io)) {
    return { created: false, recordPath: relativeRecordPath(record.issueKey, record.closureRevision) }
  }
  return writeCreated(record, outputRoot, io)
}

const projectClosure = (record, superseded) => deepFreeze({
  ...record,
  supersededByReopen: superseded.get(record.closureRevision) ?? null,
})

export const listIssueClosures = async ({ issueKey, outputRoot }, deps) => {
  const io = withInventoryDeps(deps)
  const names = await listNames(closuresDir(outputRoot, issueKey), io)
  const superseded = supersessionByClosure(await readKnowledgeEvents({ outputRoot, issueKey }, io))
  const records = []
  for (const name of names.filter(isClosureRevision)) {
    const path = recordFile(outputRoot, issueKey, name)
    if (await exists(path, io)) records.push(projectClosure(await readJson(path, io), superseded))
  }
  return Object.freeze([...records].sort(compareClosures))
}
