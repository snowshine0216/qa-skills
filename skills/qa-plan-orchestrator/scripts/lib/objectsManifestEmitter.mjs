import { execSync } from 'node:child_process'
import { readFile, unlink } from 'node:fs/promises'
import { existsSync, statSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { OrchestratorSpawnSignal, runSingleAgent } from './spawnAgents.mjs'
import { writeFileAtomic, writeJsonAtomic } from '../../../../lib/json-io.mjs'
import { envIdFromUrl } from '../../../../lib/env-id.mjs'
import { queryVerb } from '../../../strategy-object-inventory/scripts/lib/verbs.mjs'
import { buildInventoryKeywords, mergeInventoryMatches } from '../../../../lib/inventoryMatchPlan.mjs'
import { buildDepClassifierPrompt } from './objectsManifestPrompt.mjs'
import { classifierValidationError, parseInlineClassifierManifest, promoteStagedClassifierOutput } from './objectsManifestPromotion.mjs'
import { classifierRetryState, failedClassification } from './objectsManifestRetry.mjs'
export { buildDepClassifierPrompt } from './objectsManifestPrompt.mjs'

// Cap on reuse candidates fed to the classifier — bounds the seed block / prompt size.
const INVENTORY_MATCH_LIMIT = 30

/**
 * Emit objects_to_create.json next to qa_plan_final.md when the plan declares fixtures.
 *
 * Legacy callers skip Form B. Phase 7 can opt into classifying typed dependencies
 * even when no strategy-object fixtures are required.
 *
 * The default classifier dispatches the `qa-dep-classifier` agent through the orchestrator
 * spawn protocol (the same mechanism every other phase uses). Under orchestrator dispatch
 * it throws OrchestratorSpawnSignal on the first pass — that signal MUST propagate so the
 * outer loop can dispatch the agent; on the resume pass it finds the agent-written
 * objects_to_create.json and reports success. This replaces the previous shell-out to a
 * non-existent skills/qa-dep-classifier/scripts/run.sh that silently dropped the manifest.
 *
 * `baselinePath` is the file the manifest's freshness is judged against. It defaults to
 * `planPath` — correct wherever the plan handed in is a stable input. The finalization
 * companion step passes the phase's own INPUT draft instead, because the plan it hands in
 * (qa_plan_final.md) is rewritten by the same pass; see the isManifestStale comment.
 *
 * @param {{ planPath: string, outputPath: string, featureId: string, baselinePath?: string,
 *           classifyDependencies?: boolean,
 *           classifyFn?: ({planPath, outputPath, featureId}) => Promise<{written: boolean, error?: string}>
 *         }} args
 */
export async function emitObjectsManifest({ planPath, outputPath, featureId, baselinePath, classifyFn, classifyDependencies = false, retryDispatch = false }) {
  const notClassified = classifyDependencies ? 'failed' : 'not_requested'
  if (!existsSync(planPath)) return { written: false, reason: `plan not found at ${planPath}`, fixturesRequired: null, dependencyClassification: notClassified }
  const md = await readFile(planPath, 'utf8')
  const sectionMatch = md.match(/(^|\n)##\s+Pre-Requisites\s*\n([\s\S]*?)(?=\n##\s|\n-\s+[A-Z]|$)/)
  if (!sectionMatch) return { written: false, reason: 'plan has no Pre-Requisites section', fixturesRequired: null, dependencyClassification: notClassified }
  const fixturesRequired = !/no additional fixtures required/i.test(sectionMatch[2])
  if (!fixturesRequired && !classifyDependencies) {
    return { written: false, reason: 'plan declares no fixtures required', fixturesRequired: false, dependencyClassification: 'not_requested' }
  }

  // Only undefined defaults; another falsy value could restore the finalization livelock.
  if (baselinePath !== undefined && !baselinePath) {
    return failedClassification(`baselinePath was passed as ${JSON.stringify(baselinePath)} — omit it to default to planPath, or pass the phase's real input draft; falling back silently would reintroduce the phase-7 re-dispatch livelock`, fixturesRequired)
  }

  const fn = classifyFn ?? defaultClassifyViaAgent
  const { stagedPath, retryAlreadyConsumed } = classifierRetryState(outputPath)
  if (!classifyFn && retryAlreadyConsumed && !retryDispatch && !existsSync(outputPath) && !existsSync(stagedPath)) {
    return failedClassification('classifier output is missing or malformed; persisted retry already consumed', fixturesRequired)
  }
  try {
    const result = await fn({ planPath, outputPath, featureId, baselinePath: baselinePath ?? planPath })
    if (result?.written !== true) {
      if (!classifyFn && classifyDependencies) {
        const validationError = await classifierValidationError({ classifyDependencies, planText: md, outputPath })
        if (validationError && !retryAlreadyConsumed) {
          return emitObjectsManifest({ planPath, outputPath, featureId, baselinePath, classifyDependencies, retryDispatch: true })
        }
        if (validationError) return failedClassification(validationError, fixturesRequired)
      }
      return failedClassification(result?.error || 'classifier reported no output', fixturesRequired)
    }
    const validationError = await classifierValidationError({ classifyDependencies, planText: md, outputPath })
    if (validationError) {
      if (!classifyFn && !retryAlreadyConsumed) {
        return emitObjectsManifest({ planPath, outputPath, featureId, baselinePath, classifyDependencies, retryDispatch: true })
      }
      return failedClassification(validationError, fixturesRequired)
    }
    return { written: true, fixturesRequired, dependencyClassification: 'available' }
  } catch (err) {
    if (err instanceof OrchestratorSpawnSignal) throw err
    return failedClassification(err.message, fixturesRequired)
  }
}

// Resolve the env-id whose inventory Phase 7 searches. An explicit QA_ENV_ID wins; otherwise the
// host label of the configured env URL. Returns null when no environment is given — the signal
// that the classifier should skip the inventory search and emit fresh.
export function resolveEnvId(env = process.env) {
  const explicit = env.QA_ENV_ID?.trim()
  if (explicit) return explicit
  const url = env.QA_BI_DEFAULT_URL ?? env.QA_LIBRARY_DEFAULT_URL
  if (!url) return null
  return envIdFromUrl(url)
}

// Best-effort inventory search for Phase 7. WHEN AN ENVIRONMENT IS GIVEN, search the
// environments/<env-id>/inventory/ shard store — via `queryVerb`, which owns the locked read —
// for any existing object that could satisfy a planned fixture so the classifier reuses it
// instead of re-creating it. Two candidate groups, merged
// feature-first: (1) objects already tagged with this feature, (2) objects across the whole env
// inventory whose name/folder overlaps the plan's Pre-Requisites keywords. A missing env, a
// missing/disabled inventory, or any query error degrades to [] (fresh emit as before) — the
// search never breaks the classifier.
export async function resolveInventoryMatches({ featureId, planText = '', env = process.env, repoRoot } = {}) {
  try {
    const envId = resolveEnvId(env)
    if (!envId) return []
    const root = repoRoot ?? execSync('git rev-parse --show-toplevel', { encoding: 'utf8' }).trim()
    const featureMatches = featureId
      ? await queryVerb({ repoRoot: root, envId, filter: { feature: featureId, limit: INVENTORY_MATCH_LIMIT } })
      : []
    const keywords = buildInventoryKeywords(featureId, planText)
    const keywordMatches = keywords
      ? await queryVerb({ repoRoot: root, envId, filter: { keywords, limit: INVENTORY_MATCH_LIMIT } })
      : []
    return mergeInventoryMatches([featureMatches, keywordMatches], INVENTORY_MATCH_LIMIT)
  } catch (err) {
    console.warn(`[objectsManifestEmitter] resolveInventoryMatches failed (degrading to no matches): ${err.message}`)
    return []
  }
}

// A manifest is stale when the plan was modified after the manifest was written — the
// signature of a refused promotion followed by a retry against a revised plan. A manifest
// with an mtime newer than or equal to the baseline's is a legitimate resume artifact and
// is reused as-is.
//
// BCIN-8194 backtest fix 3: the baseline must be a file this pass does NOT write. The
// finalization-companion step used to pass qa_plan_final.md, which promoteAndWriteFinalPlan
// had just rewritten (and normalizeManifestFile had rewritten the manifest just before it),
// so the manifest was stale BY CONSTRUCTION — deleted and re-dispatched on every pass, a
// livelock reproduced on three consecutive passes. The phase's own input draft is the
// stable comparand: it carries the plan content the manifest was actually derived from.
// Pre-landing review: a MISSING baseline is not "fresh". statSync would throw
// ENOENT, emitObjectsManifest's catch would turn that into {written:false}, and
// phase 7 would log `[objects] skipped:` and still report completed — the
// manifest silently absent rather than regenerated. Treat it as stale so the
// classifier re-runs against a plan we can actually compare.
function isManifestStale(outputPath, baselinePath) {
  if (!existsSync(baselinePath)) return true
  return statSync(outputPath).mtimeMs < statSync(baselinePath).mtimeMs
}

async function defaultClassifyViaAgent({ planPath, outputPath, featureId, baselinePath = planPath }) {
  // Idempotency: a prior resume pass (or a manual run) may have already produced the
  // deliverable. Never re-dispatch when it exists — UNLESS it predates the plan: a
  // REFUSED phase-7 promotion followed by a retry with a REVISED plan (newer mtime)
  // must not silently reuse the stale manifest from the earlier revision. Clear it so
  // the checks further down (post-dispatch existsSync) reflect only what THIS
  // dispatch/resume produces, not the stale leftover file.
  if (existsSync(outputPath)) {
    if (!isManifestStale(outputPath, baselinePath)) return { written: true }
    await unlink(outputPath)
  }

  const runDir = dirname(outputPath)
  const stagedPath = join(runDir, '.staging', 'objects-to-create', 'classifier-output.json')
  if (existsSync(stagedPath) && isManifestStale(stagedPath, baselinePath)) await unlink(stagedPath)

  // Pass the plan text so the inventory search can rank reuse candidates by the declared fixtures.
  const planText = existsSync(planPath) ? await readFile(planPath, 'utf8') : ''
  const inventoryMatches = await resolveInventoryMatches({ featureId, planText })
  // Phase 0's retrieved strategy-knowledge context — consumed at classification
  // time when present; its absence is non-fatal (and the prompt says so).
  const wikiKnowledgePath = join(dirname(outputPath), 'context', `wiki_knowledge_${featureId}.md`)
  const knowledgeContextPath = existsSync(wikiKnowledgePath) ? wikiKnowledgePath : null
  const prompt = buildDepClassifierPrompt({ planPath, outputPath: stagedPath, featureId, inventoryMatches, knowledgeContextPath })
  const responseLog = join(runDir, 'objects_classifier_output.md')

  // Under orchestrator dispatch this throws OrchestratorSpawnSignal on the first pass
  // (writing a manifest the outer loop dispatches) and returns a completed result on the
  // resume pass. Under other bridges it runs the agent inline and returns its text output.
  const result = await runSingleAgent('qa-dep-classifier', prompt, stagedPath, {
    agentName: 'qa-dep-classifier',
    phaseId: 'phase7',
    runDir,
  })

  const promoted = await promoteStagedClassifierOutput({ stagedPath, outputPath, responseLog })
  if (promoted.written) return promoted

  // Non-orchestrator inline path: the bridge returns the JSON as text — persist it.
  const manifest = parseInlineClassifierManifest(typeof result?.output === 'string' ? result.output : '')
  if (manifest) {
    await writeJsonAtomic(outputPath, manifest)
    await writeFileAtomic(responseLog, result.output)
    return { written: true }
  }
  return { written: false, error: promoted.error ?? 'qa-dep-classifier produced no valid staging output' }
}
