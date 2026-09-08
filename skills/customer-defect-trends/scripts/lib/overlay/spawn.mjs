import { dirname, join, resolve } from 'node:path'
import { buildDispatchRequest } from '../../../../../lib/dispatchEnvelope.mjs'
import { adfToText } from '../../../../../lib/jira/adf.mjs'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { runWithSlidingWindow } from '../../../../../lib/sliding-semaphore.mjs'
import { runFromManifest } from '../../../../../lib/spawn-from-manifest.mjs'
import { loadRegistries } from '../projection/write.mjs'
import { listRecords } from '../record/persist.mjs'
import { resolvePublishedRoot } from '../refresh/resolve.mjs'
import { sanitizeDraftSource } from '../sanitize/draftSource.mjs'
import { loadSourceConfig } from '../source/jql.mjs'
import { validateDraft, writeDraft } from './draftSchema.mjs'
import { FEEDBACK_LIMIT, listRecentFeedback } from './feedback.mjs'
import { buildQueue, isUnlabeled } from './queue.mjs'
import { buildOverlayDraftTask, stubOverlayDraft } from './spawnTask.mjs'

export const OVERLAY_DRAFTER_AGENT = 'customer-defect-trends-overlay-drafter'
export const DRAFT_BATCH_SIZE = 25
export const DRAFT_INPUT_CONCURRENCY = 4

export function overlaySpawnManifestPath(outputRoot) {
  return join(outputRoot, 'spawn', 'overlay-drafter.json')
}

export function chunkKeys(keys, size = DRAFT_BATCH_SIZE) {
  const list = [...(keys ?? [])]
  const n = Number(size)
  if (!Number.isFinite(n) || n <= 0) return list.length > 0 ? [list] : []
  const chunks = []
  for (let i = 0; i < list.length; i += n) chunks.push(list.slice(i, i + n))
  return chunks
}

const asText = (value) => {
  if (value == null) return ''
  if (typeof value === 'string') return value
  return adfToText(value)
}

export async function fetchIssueDraftInput({ adapter, key, skillDir, jiraConfig = {} }) {
  const config = loadSourceConfig(join(skillDir, 'config', 'jira-source.json'))
  const fieldId = config.requiredFields.affectedCustomers.fieldId
  const issue = adapter.getIssue ? await adapter.getIssue(jiraConfig, key) : null
  const page = adapter.getIssueComments ? await adapter.getIssueComments(jiraConfig, key) : { comments: [] }
  const fields = issue?.fields ?? {}
  const comments = (page?.comments ?? []).map((item) => (
    asText(typeof item === 'string' ? item : item?.body)
  ))
  const affected = fields[fieldId]
  const statusName = fields.status?.name
  return {
    summary: typeof fields.summary === 'string' ? fields.summary : '',
    description: asText(fields.description),
    comments,
    affectedCustomersPlaintext: asText(affected),
    status: typeof statusName === 'string' ? statusName : '',
  }
}

export function resolveDraftKeys(records, key) {
  if (key) {
    if (!records.some((record) => record.key === key)) {
      throw new Error(`Trends record not found: ${key}`)
    }
    return [key]
  }
  const unlabeled = new Set(records.filter(isUnlabeled).map((record) => record.key))
  const queue = buildQueue(records)
  return [...queue.attention, ...queue.rest.filter((item) => unlabeled.has(item))]
}

export async function loadDraftItems({ adapter, skillDir, keys, jiraConfig }) {
  const tasks = keys.map((issueKey) => async () => ({
    key: issueKey,
    source: sanitizeDraftSource(await fetchIssueDraftInput({
      adapter,
      key: issueKey,
      skillDir,
      jiraConfig,
    })),
  }))
  return runWithSlidingWindow(tasks, DRAFT_INPUT_CONCURRENCY)
}

function buildBatchRequest({ batch, index, registries, rca, feedbackExamples }) {
  const batchId = String(index + 1).padStart(3, '0')
  const keys = batch.map((item) => item.key)
  return buildDispatchRequest({
    agentName: OVERLAY_DRAFTER_AGENT,
    args: {
      task: buildOverlayDraftTask({
        keys: batch,
        deliverySurfaceTokens: registries.deliverySurface,
        capabilityTokens: registries.capability,
        rca,
        feedbackExamples,
      }),
      label: keys.length === 1 ? keys[0] : `batch-${batchId}`,
      mode: 'run',
      runtime: 'subagent',
      output_file: `work/batch-${batchId}.json`,
      output_format: 'json',
      keys,
    },
  })
}

export async function draftOverlays({ outputRoot, adapter, skillDir, key, jiraConfig = {} } = {}) {
  const { publishedRoot } = await resolvePublishedRoot(outputRoot)
  const records = await listRecords(publishedRoot)
  const keys = resolveDraftKeys(records, key)
  const registries = await loadRegistries({ outputRoot, skillDir })
  const rca = await readJson(join(skillDir, 'config', 'rca-class.json'), { values: [], precedence: [] })
  const feedbackExamples = await listRecentFeedback(outputRoot, FEEDBACK_LIMIT)
  const items = await loadDraftItems({ adapter, skillDir, keys, jiraConfig })
  const requests = chunkKeys(items, DRAFT_BATCH_SIZE).map((batch, index) => (
    buildBatchRequest({ batch, index, registries, rca, feedbackExamples })
  ))
  const manifestPath = overlaySpawnManifestPath(outputRoot)
  await writeJsonAtomic(manifestPath, {
    version: 1,
    source_kind: 'customer-defect-trends-overlay-draft',
    count: requests.length,
    requests,
  })
  return { manifestPath, keys }
}

const asDraftList = (value) => {
  if (Array.isArray(value)) return value
  if (value && typeof value === 'object') return [value]
  return []
}

async function writeDraftMember(outputRoot, member) {
  try {
    const draft = validateDraft(member)
    await writeDraft(outputRoot, draft)
    return { key: draft.key, ok: true }
  } catch {
    return { key: typeof member?.key === 'string' ? member.key : null, ok: false }
  }
}

const readBatchDrafts = async (manifestPath, outputFile) => {
  const value = await readJson(resolve(dirname(manifestPath), outputFile), null)
  if (value == null) throw new Error(`missing overlay draft batch: ${outputFile}`)
  return asDraftList(value)
}

async function writeDraftsFromManifest(manifestPath, outputRoot) {
  const payload = await readJson(manifestPath, { requests: [] })
  const batches = await Promise.all((payload.requests ?? []).flatMap((request) => {
    const outputFile = request.dispatch?.args?.output_file
    if (!outputFile) return []
    return [readBatchDrafts(manifestPath, outputFile)]
  }))
  const results = await Promise.all(
    batches.flat().map((member) => writeDraftMember(outputRoot, member)),
  )
  return { written: results.filter((row) => row.ok).map((row) => row.key) }
}

export async function resumeDraftOverlays({ outputRoot } = {}) {
  const manifestPath = overlaySpawnManifestPath(outputRoot)
  if (process.env.TEST_SPAWN_OUTPUT_MODE === 'materialize') {
    await runFromManifest(manifestPath, {}, { stubContentFor: stubOverlayDraft })
  }
  return writeDraftsFromManifest(manifestPath, outputRoot)
}
