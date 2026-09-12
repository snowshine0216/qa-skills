import { dirname, join, resolve } from 'node:path'
import { buildDispatchRequest } from '../../../../../lib/dispatchEnvelope.mjs'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { runFromManifest } from '../../../../../lib/spawn-from-manifest.mjs'
import { isReleaseToken } from '../analytics/releaseJql.mjs'
import { listDrafts } from '../overlay/draftSchema.mjs'
import { listRecords } from '../record/persist.mjs'
import { resolvePublishedRoot } from '../refresh/resolve.mjs'
import { validateIntroduction, writeIntroductionDraft } from './draftSchema.mjs'
import { listLineage } from './lineage.mjs'
import {
  cohortCustomerRecords,
  loadCohortSidecars,
  restrictToKey,
  toDraftItems,
  toFeatureRows,
  toPrRows,
  withoutStamps,
} from './spawnLoad.mjs'
import { buildIntroductionDraftTask, stubIntroductionDraft } from './spawnTask.mjs'

export const INTRODUCTION_DRAFTER_AGENT = 'customer-defect-trends-introduction-drafter'
export const DRAFT_BATCH_SIZE = 25

export function introductionSpawnManifestPath(outputRoot) {
  return join(outputRoot, 'spawn', 'introduction-drafter.json')
}

export function chunkKeys(keys, size = DRAFT_BATCH_SIZE) {
  const list = [...(keys ?? [])]
  const n = Number(size)
  if (!Number.isFinite(n) || n <= 0) return list.length > 0 ? [list] : []
  const chunks = []
  for (let i = 0; i < list.length; i += n) chunks.push(list.slice(i, i + n))
  return chunks
}

function buildBatchRequest({ batch, index, release, features, prs }) {
  const batchId = String(index + 1).padStart(3, '0')
  const keys = batch.map((item) => item.key)
  return buildDispatchRequest({
    agentName: INTRODUCTION_DRAFTER_AGENT,
    args: {
      task: buildIntroductionDraftTask({ keys: batch, release, features, prs }),
      label: keys.length === 1 ? keys[0] : `batch-${batchId}`,
      mode: 'run',
      runtime: 'subagent',
      output_file: `work/batch-${batchId}.json`,
      output_format: 'json',
      keys,
    },
  })
}

async function loadDraftItems({ outputRoot, publishedRoot, release, key, regressionOnly }) {
  const { features, prs } = await loadCohortSidecars(publishedRoot, release)
  const records = await listRecords(publishedRoot)
  const cohort = restrictToKey(cohortCustomerRecords(records, release), key, release)
  const selected = regressionOnly === true
    ? cohort.filter((record) => record.regression === true)
    : cohort
  const drafts = await listDrafts(outputRoot)
  const lineageRows = await listLineage(outputRoot)
  const items = toDraftItems(
    await withoutStamps(publishedRoot, release, selected),
    drafts,
    lineageRows,
  )
  return { items, features: toFeatureRows(features), prs: toPrRows(prs) }
}

export async function tagIntroductions({ outputRoot, release, key, regressionOnly } = {}) {
  if (!isReleaseToken(release)) throw new Error(`invalid release token: ${release}`)
  const { publishedRoot } = await resolvePublishedRoot(outputRoot)
  const { items, features, prs } = await loadDraftItems({
    outputRoot, publishedRoot, release, key, regressionOnly,
  })
  const requests = chunkKeys(items, DRAFT_BATCH_SIZE).map((batch, index) => (
    buildBatchRequest({ batch, index, release, features, prs })
  ))
  const manifestPath = introductionSpawnManifestPath(outputRoot)
  await writeJsonAtomic(manifestPath, {
    version: 1,
    source_kind: 'customer-defect-trends-introduction-draft',
    count: requests.length,
    requests,
  })
  return { manifestPath, keys: items.map((item) => item.key) }
}

const asDraftList = (value) => {
  if (Array.isArray(value)) return value
  if (value && typeof value === 'object') return [value]
  return []
}

async function writeDraftMember(outputRoot, member) {
  try {
    const draft = validateIntroduction(member)
    await writeIntroductionDraft(outputRoot, draft)
    return { key: draft.key, ok: true }
  } catch {
    return { key: typeof member?.key === 'string' ? member.key : null, ok: false }
  }
}

const readBatchDrafts = async (manifestPath, outputFile) => {
  const value = await readJson(resolve(dirname(manifestPath), outputFile), null)
  if (value == null) throw new Error(`missing introduction draft batch: ${outputFile}`)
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

export async function resumeTagIntroductions({ outputRoot } = {}) {
  const manifestPath = introductionSpawnManifestPath(outputRoot)
  if (process.env.TEST_SPAWN_OUTPUT_MODE === 'materialize') {
    await runFromManifest(manifestPath, {}, { stubContentFor: stubIntroductionDraft })
  }
  return writeDraftsFromManifest(manifestPath, outputRoot)
}
