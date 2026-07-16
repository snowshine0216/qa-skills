// Phase-1 sibling-retrieval orchestration entry (spec §3/§5/§6/§7, plan
// Task 13). Thin orchestration: normalizes metadata, honors generation reuse
// (spec §7), delegates the discovery/hydrate/rerank pipeline to
// retrievePipeline.mjs, and publishes the generation-scoped manifest. NEVER
// throws — every failure (including a bug in this file) is caught and folded
// into an `unreachable` manifest so Phase 1 always has a durable, honest
// record of what happened (spec §7/§13).
import { randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readJson } from '../../../../../lib/json-io.mjs'
import { normalizeSiblingMetadata } from './metadataNormalize.mjs'
import { RANKER_CONFIG, rankerConfigHash } from './rankerConfig.mjs'
import { validateSiblingManifest, publishSiblingGeneration } from './manifest.mjs'
import { buildInsufficientManifest, buildUnreachableManifest, buildFullManifest, toRepoRelative } from './retrievePipeline.mjs'
import { buildRetrievalSummary, printRetrievalSummary } from './retrieveSummary.mjs'

const DEFAULT_INDEX_PAGE_ID = '4895441192'

function defaultRepoRoot() {
  return resolve(dirname(fileURLToPath(import.meta.url)), '../../../../..')
}

function siblingDirAbs(runDir, featureId) {
  return join(runDir, 'context', `sibling_plans_${featureId}`)
}

// Reuse rules (spec §7): a completed used/empty generation is reused only
// when profile hash + ranker/config hash + index page + schema + every
// usable artifact size/hash still match. An unreachable generation is always
// retried, never reused.
async function tryReuseExisting({ manifestPathAbs, repoRoot, profileHash, indexPageId }) {
  const existing = await readJson(manifestPathAbs, null)
  if (!existing) return null
  if (existing.schema_version !== 2) return null
  if (existing.outcome !== 'used' && existing.outcome !== 'empty') return null
  if (existing.profile_hash !== profileHash) return null
  if (existing.ranker_version !== RANKER_CONFIG.ranker_version) return null
  if (existing.ranker_config_hash !== rankerConfigHash(RANKER_CONFIG)) return null
  if (existing.index_page_id !== indexPageId) return null
  const validation = await validateSiblingManifest({ manifest: existing, repoRoot })
  if (!validation.ok) return null
  return { manifest: existing, digest: validation.digest }
}

// Last-resort fallback: builds and (best-effort) publishes a minimal
// `unreachable` manifest so an unexpected exception anywhere in the pipeline
// still yields a durable, typed record rather than propagating. Publish
// itself is allowed to fail here (e.g. the filesystem is unwritable) — that
// is swallowed too, honoring the "never throws" contract to the letter.
async function publishUnreachableFallback({ err, manifestPathAbs, repoRoot, runDir, featureId, taskPatch }) {
  const generationId = randomUUID()
  const generationDirAbs = join(siblingDirAbs(runDir, featureId), 'generations', 'unreachable', generationId)
  const generationPathRel = toRepoRelative(repoRoot, generationDirAbs)
  await mkdir(generationDirAbs, { recursive: true }).catch(() => {})

  const manifest = buildUnreachableManifest({
    generationId,
    generationPathRel,
    indexPageId: null,
    profileHash: null,
    message: err?.message || String(err),
  })

  try {
    const { digest } = await publishSiblingGeneration({ manifest, manifestPath: manifestPathAbs, repoRoot })
    const summary = buildRetrievalSummary({ manifest, failed: true })
    printRetrievalSummary(summary)
    return { manifest, taskPatch, digest, summary }
  } catch {
    const summary = buildRetrievalSummary({ manifest, failed: true })
    printRetrievalSummary(summary)
    return { manifest, taskPatch, digest: null, summary }
  }
}

export async function runSiblingRetrieval({
  featureId,
  runDir,
  task,
  jiraIssueText,
  relatedIssuesText,
  indexPageId = DEFAULT_INDEX_PAGE_ID,
  env = process.env,
  deps,
  repoRoot = defaultRepoRoot(),
  signal,
} = {}) {
  const manifestPathAbs = join(siblingDirAbs(runDir, featureId), '_fetch.json')
  let taskPatch = {}

  try {
    const normalized = normalizeSiblingMetadata({ task, jiraIssueText, relatedIssuesText })
    taskPatch = normalized.taskPatch
    const { profile, profileHash, warnings } = normalized
    const insufficientProfile = warnings.includes('insufficient retrieval metadata')
    const force = Boolean(env?.FQPO_FORCE_SIBLING_FETCH)

    if (!force) {
      const reused = await tryReuseExisting({ manifestPathAbs, repoRoot, profileHash, indexPageId })
      if (reused) {
        const summary = buildRetrievalSummary({ manifest: reused.manifest, reused: true })
        printRetrievalSummary(summary)
        return { manifest: reused.manifest, taskPatch, digest: reused.digest, summary }
      }
    }

    const generationId = randomUUID()
    const generationDirAbs = join(siblingDirAbs(runDir, featureId), 'generations', profileHash, generationId)
    const generationPathRel = toRepoRelative(repoRoot, generationDirAbs)
    await mkdir(generationDirAbs, { recursive: true })

    const manifest = insufficientProfile
      ? buildInsufficientManifest({ generationId, generationPathRel, indexPageId, profileHash, profile })
      : await buildFullManifest({ profile, profileHash, indexPageId, deps, signal, generationDirAbs, generationPathRel, generationId, repoRoot })

    const { digest } = await publishSiblingGeneration({ manifest, manifestPath: manifestPathAbs, repoRoot })
    const summary = buildRetrievalSummary({ manifest })
    printRetrievalSummary(summary)
    return { manifest, taskPatch, digest, summary }
  } catch (err) {
    return publishUnreachableFallback({ err, manifestPathAbs, repoRoot, runDir, featureId, taskPatch })
  }
}
