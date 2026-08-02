import { createHash } from 'node:crypto'
import { readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { envIdFromUrl } from '../../../../../lib/env-id.mjs'
import { buildInventoryKeywords, mergeInventoryMatches } from '../../../../../lib/inventoryMatchPlan.mjs'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { queryVerb } from '../../../../strategy-object-inventory/scripts/lib/verbs.mjs'
import { pickEnvUrl } from './inventoryQuery.mjs'

const LIMIT = 30
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
const inventoryPath = (repoRoot, envId) => join(repoRoot, 'environments', envId, 'inventory')

const candidateEvidence = (candidate, issueKey) => ({
  name: candidate.name,
  object_type: candidate.object_type,
  object_id: candidate.object_id ?? null,
  folder_path: candidate.folder_path ?? null,
  capability_evidence: Array.isArray(candidate.capabilities) ? [...candidate.capabilities] : [],
  feature_evidence: (candidate.feature_tags ?? []).includes(issueKey) ? issueKey : null,
  plan_fixture: candidate.plan_fixture ?? null,
})

const isDeterministicObjectReuse = (candidate, issueKey) => (
  candidate.object_type !== 'user'
    && (candidate.feature_tags ?? []).includes(issueKey)
    && Array.isArray(candidate.capabilities)
    && candidate.capabilities.length > 0
)

async function storeExists(path) {
  try {
    return (await stat(path)).isDirectory()
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return false
    throw error
  }
}

async function candidatesFor({ issueKey, planText, envId, repoRoot }) {
  const feature = await queryVerb({ repoRoot, envId, filter: { feature: issueKey, limit: LIMIT } })
  const keywords = buildInventoryKeywords(issueKey, planText)
  const byKeyword = keywords
    ? await queryVerb({ repoRoot, envId, filter: { keywords, limit: LIMIT } })
    : []
  return mergeInventoryMatches([feature, byKeyword], LIMIT)
}

export async function resolveAndWriteInventoryReuse({ issueKey, planText = '', envInfo, repoRoot, runDir }) {
  const envUrl = pickEnvUrl(envInfo)
  const envId = envUrl ? envIdFromUrl(envUrl) : null
  const storePath = envId ? inventoryPath(repoRoot, envId) : null
  const manifestPath = join(runDir, 'context', 'inventory_reuse_manifest.json')
  if (!issueKey || !storePath || !(await storeExists(storePath))) {
    const absent = {
      schema_version: 1, status: 'absent', env_id: envId, store_path: storePath,
      metadata_sha256: null, candidates: [], selected: [], rejected: [], fallback: 'create_required_objects',
    }
    await writeJsonAtomic(manifestPath, absent)
    return { ...absent, prompt_candidates: [] }
  }

  const metadataBytes = await readFile(join(storePath, 'metadata.json'))
  const candidates = await candidatesFor({ issueKey, planText, envId, repoRoot })
  const evidence = candidates.map((candidate) => candidateEvidence(candidate, issueKey))
  const selected = candidates
    .filter((candidate) => isDeterministicObjectReuse(candidate, issueKey))
    .map((candidate) => ({ ...candidateEvidence(candidate, issueKey), decision: 'reuse' }))
  const selectedNames = new Set(selected.map((candidate) => candidate.name))
  const rejected = evidence
    .filter((candidate) => !selectedNames.has(candidate.name))
    .map((candidate) => ({ ...candidate, decision: 'classifier_required', reason: 'compatibility is not deterministic from inventory evidence alone' }))
  const manifest = {
    schema_version: 1, status: 'valid', env_id: envId, store_path: storePath,
    metadata_sha256: digest(metadataBytes), candidates: evidence, selected, rejected,
    fallback: selected.length > 0 ? null : 'classifier_decides_candidates_or_creates',
  }
  await writeJsonAtomic(manifestPath, manifest)
  return { ...manifest, prompt_candidates: candidates }
}
