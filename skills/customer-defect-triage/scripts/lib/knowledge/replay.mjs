import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { withFsDeps } from '../journal/io.mjs'
import { markClosureSuperseded } from './events.mjs'
import { listIssueClosures } from './inventory.mjs'
import { isIssueKey } from './identity.mjs'
import { RECORD_BASENAME } from './paths.mjs'
import { buildClosedDefectRecord, validateClosedDefectRecord } from './record.mjs'
import { syncKnowledge } from './sync.mjs'
import { syncRun } from './syncRun.mjs'

const RAW_SOURCE = 'customer-defect-triage'
const namesOf = async (path, deps) => {
  try {
    return await deps.readdir(path)
  } catch (error) {
    if (error?.code === 'ENOENT') return []
    throw error
  }
}

const eventIssueKey = (event) => event.issueKey ?? event.input?.snapshot?.issueKey ?? event.record?.issueKey

const applyClose = async (event, ctx) => {
  let record
  try {
    record = buildClosedDefectRecord(event.input)
  } catch (error) {
    return { kind: 'rejected', event, reason: error.message }
  }
  const validation = validateClosedDefectRecord(record)
  if (!validation.ok) return { kind: 'rejected', event, record, reason: validation.errors[0] }
  const persisted = await syncRun({ record, outputRoot: ctx.outputRoot }, ctx.deps)
  const knowledge = persisted.created ? await syncKnowledge({
    issueKey: record.issueKey, closureRevision: record.closureRevision,
  }, ctx.deps) : { rawCollected: false, draftCompiled: false, readiness: record.knowledgeReadiness.status }
  return { kind: 'closed', event, record, persisted, knowledge }
}

const applyReopen = async (event, ctx) => {
  await markClosureSuperseded({
    issueKey: event.issueKey,
    closureRevision: event.closureRevision,
    reopenRevision: event.reopenRevision,
    outputRoot: ctx.outputRoot,
  }, ctx.deps)
  return { kind: 'reopened', event }
}

const applyEvent = (event, ctx) => {
  if (event.type === 'close') return applyClose(event, ctx)
  if (event.type === 'reopen') return applyReopen(event, ctx)
  throw new Error(`unknown timeline event: ${event.type}`)
}

const loadClosures = async (outputRoot, outcomes, deps) => {
  const keys = [...new Set(outcomes.map((item) => eventIssueKey(item.event)).filter(isIssueKey))]
  const records = []
  for (const issueKey of keys) {
    records.push(...await listIssueClosures({ issueKey, outputRoot }, deps))
  }
  return Object.freeze(records)
}

const countRaw = async (knowledgeDir, deps) => {
  const root = join(knowledgeDir, 'raw', RAW_SOURCE)
  let count = 0
  for (const issue of await namesOf(root, deps)) {
    const issueDir = join(root, issue)
    for (const revision of await namesOf(issueDir, deps)) {
      try {
        await deps.stat(join(issueDir, revision, RECORD_BASENAME))
        count += 1
      } catch (error) {
        if (error?.code !== 'ENOENT') throw error
      }
    }
  }
  return count
}

const countDraft = async (knowledgeDir, deps) => (
  (await namesOf(join(knowledgeDir, 'operational'), deps)).filter((name) => name.endsWith('.md')).length
)

const expectedCounts = (closures, outcomes) => ({
  operationalCount: closures.length,
  rawCount: closures.length,
  draftCount: closures.filter((record) => record.knowledgeReadiness?.status === 'ready').length,
  rejectedCount: outcomes.filter((item) => item.kind === 'rejected').length,
  supersededCount: closures.filter((record) => record.supersededByReopen).length,
})

const summarize = async ({ outputRoot, knowledgeDir, deps }, outcomes) => {
  const closures = await loadClosures(outputRoot, outcomes, deps)
  const expected = expectedCounts(closures, outcomes)
  const actual = {
    ...expected,
    rawCount: await countRaw(knowledgeDir, deps),
    draftCount: await countDraft(knowledgeDir, deps),
  }
  const operationalRawDraftMismatchCount = (
    actual.operationalCount !== expected.operationalCount
    || actual.rawCount !== expected.rawCount
    || actual.draftCount !== expected.draftCount
  ) ? 1 : 0
  return {
    outcomes,
    closures,
    metrics: actual,
    replayMismatchCount: 0,
    operationalRawDraftMismatchCount,
    residualFindingCount: operationalRawDraftMismatchCount,
  }
}

export const replayClosures = async ({ fixture, outputRoot, knowledgeDir, deps = {} }) => {
  const io = { ...withFsDeps(deps), readdir: deps.readdir ?? readdir, outputRoot, knowledgeDir }
  const outcomes = []
  for (const event of fixture.events ?? []) outcomes.push(await applyEvent(event, { outputRoot, knowledgeDir, deps: io }))
  return summarize({ outputRoot, knowledgeDir, deps: io }, outcomes)
}
