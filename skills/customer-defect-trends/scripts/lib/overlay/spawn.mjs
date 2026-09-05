import { dirname, join, resolve } from 'node:path'
import { buildDispatchRequest } from '../../../../../lib/dispatchEnvelope.mjs'
import { adfToText } from '../../../../../lib/jira/adf.mjs'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { runFromManifest } from '../../../../../lib/spawn-from-manifest.mjs'
import { loadRegistries } from '../projection/write.mjs'
import { listRecords } from '../record/persist.mjs'
import { sanitizeDraftSource } from '../sanitize/draftSource.mjs'
import { loadSourceConfig } from '../source/jql.mjs'
import { validateDraft, writeDraft } from './draftSchema.mjs'
import { buildQueue, isUnlabeled } from './queue.mjs'
import { buildOverlayDraftTask, stubOverlayDraft } from './spawnTask.mjs'

export const OVERLAY_DRAFTER_AGENT = 'customer-defect-trends-overlay-drafter'

export function overlaySpawnManifestPath(outputRoot) {
  return join(outputRoot, 'spawn', 'overlay-drafter.json')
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
  return {
    summary: typeof fields.summary === 'string' ? fields.summary : '',
    description: asText(fields.description),
    comments,
    affectedCustomersPlaintext: asText(affected),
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

async function buildRequest({ adapter, skillDir, issueKey, registries, rca, jiraConfig }) {
  const source = sanitizeDraftSource(await fetchIssueDraftInput({
    adapter,
    key: issueKey,
    skillDir,
    jiraConfig,
  }))
  return buildDispatchRequest({
    agentName: OVERLAY_DRAFTER_AGENT,
    args: {
      task: buildOverlayDraftTask({
        key: issueKey,
        source,
        deliverySurfaceTokens: registries.deliverySurface,
        capabilityTokens: registries.capability,
        rca,
      }),
      label: issueKey,
      mode: 'run',
      runtime: 'subagent',
      output_file: `work/${issueKey}.json`,
      output_format: 'json',
    },
  })
}

export async function draftOverlays({ outputRoot, adapter, skillDir, key, jiraConfig = {} } = {}) {
  const records = await listRecords(outputRoot)
  const keys = resolveDraftKeys(records, key)
  const registries = await loadRegistries({ outputRoot, skillDir })
  const rca = await readJson(join(skillDir, 'config', 'rca-class.json'), { values: [], precedence: [] })
  const requests = await Promise.all(
    keys.map((issueKey) => buildRequest({ adapter, skillDir, issueKey, registries, rca, jiraConfig })),
  )
  const manifestPath = overlaySpawnManifestPath(outputRoot)
  await writeJsonAtomic(manifestPath, {
    version: 1,
    source_kind: 'customer-defect-trends-overlay-draft',
    count: requests.length,
    requests,
  })
  return { manifestPath, keys }
}

async function writeDraftsFromManifest(manifestPath, outputRoot) {
  const payload = await readJson(manifestPath, { requests: [] })
  const drafts = await Promise.all((payload.requests ?? []).flatMap((request) => {
    const outputFile = request.dispatch?.args?.output_file
    if (!outputFile) return []
    return [readJson(resolve(dirname(manifestPath), outputFile))]
  }))
  await Promise.all(drafts.map((draft) => writeDraft(outputRoot, validateDraft(draft))))
  return { written: drafts.map((draft) => draft.key) }
}

export async function resumeDraftOverlays({ outputRoot } = {}) {
  const manifestPath = overlaySpawnManifestPath(outputRoot)
  if (process.env.TEST_SPAWN_OUTPUT_MODE === 'materialize') {
    await runFromManifest(manifestPath, {}, { stubContentFor: stubOverlayDraft })
  }
  return writeDraftsFromManifest(manifestPath, outputRoot)
}
