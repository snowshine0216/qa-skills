import { execSync } from 'node:child_process'
import { readFile, writeFile, unlink } from 'node:fs/promises'
import { existsSync, statSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { OrchestratorSpawnSignal, runSingleAgent } from './spawnAgents.mjs'
import { buildInventorySeedBlock } from '../../../../lib/inventorySeedBlock.mjs'
import { envIdFromUrl } from '../../../../lib/env-id.mjs'
import { queryVerb } from '../../../strategy-object-inventory/scripts/lib/verbs.mjs'
import { buildInventoryKeywords, mergeInventoryMatches } from '../../../../lib/inventoryMatchPlan.mjs'
import { normalizeObjectsManifest } from './execution/fixtureFeasibilityContract.mjs'

// Cap on reuse candidates fed to the classifier — bounds the seed block / prompt size.
const INVENTORY_MATCH_LIMIT = 30

/**
 * Emit objects_to_create.json next to qa_plan_final.md when the plan declares fixtures.
 *
 * Skips entirely when the plan uses Form B ("no additional fixtures required") or has no
 * Pre-Requisites section. Returns { written, reason? } so callers can log telemetry.
 *
 * The default classifier dispatches the `qa-dep-classifier` agent through the orchestrator
 * spawn protocol (the same mechanism every other phase uses). Under SPAWN_BRIDGE=orchestrator
 * it throws OrchestratorSpawnSignal on the first pass — that signal MUST propagate so the
 * outer loop can dispatch the agent; on the resume pass it finds the agent-written
 * objects_to_create.json and reports success. This replaces the previous shell-out to a
 * non-existent skills/qa-dep-classifier/scripts/run.sh that silently dropped the manifest.
 *
 * @param {{ planPath: string, outputPath: string, featureId: string,
 *           classifyFn?: ({planPath, outputPath, featureId}) => Promise<{written: boolean, error?: string}>
 *         }} args
 */
export async function emitObjectsManifest({ planPath, outputPath, featureId, classifyFn }) {
  if (!existsSync(planPath)) return { written: false, reason: `plan not found at ${planPath}` }
  const md = await readFile(planPath, 'utf8')
  const sectionMatch = md.match(/(^|\n)##\s+Pre-Requisites\s*\n([\s\S]*?)(?=\n##\s|\n-\s+[A-Z]|$)/)
  if (!sectionMatch) return { written: false, reason: 'plan has no Pre-Requisites section' }
  if (/no additional fixtures required/i.test(sectionMatch[2])) {
    return { written: false, reason: 'plan declares no fixtures required' }
  }

  const fn = classifyFn ?? defaultClassifyViaAgent
  try {
    const result = await fn({ planPath, outputPath, featureId })
    if (result?.written !== true) {
      return { written: false, reason: result?.error || 'classifier reported no output' }
    }
    await normalizeManifestFile(outputPath)
    return { written: true }
  } catch (err) {
    // The orchestrator-bridge dispatch path short-circuits by throwing a spawn signal so
    // the outer loop can run qa-dep-classifier; it must propagate, not be swallowed into a
    // silent skip (the original missing-script regression).
    if (err instanceof OrchestratorSpawnSignal) throw err
    return { written: false, reason: err.message }
  }
}

/**
 * Task prompt for the qa-dep-classifier agent. The agent's own definition
 * (.claude/agents/qa-dep-classifier.agent.md) carries the full JSON schema and rules; this
 * prompt supplies the run-specific paths and reinforces the contract so the dispatch also
 * works under non-orchestrator bridges (where the agent system prompt is not applied).
 */
export function buildDepClassifierPrompt({ planPath, outputPath, featureId, inventoryMatches = [], knowledgeContextPath = null }) {
  const base = [
    'Read the QA plan and emit the test-dependency manifest as a single JSON file.',
    '',
    `Feature ID: ${featureId}`,
    `Input plan (read this): ${planPath}`,
    `Output file (write valid JSON here): ${outputPath}`,
    ...(knowledgeContextPath ? [`Strategy-knowledge context (Phase 0 retrieval — consume if present; missing knowledge is non-fatal but must stay visible in remediation notes): ${knowledgeContextPath}`] : []),
    '',
    "Analyze the plan's `## Pre-Requisites` section and every scenario. Emit JSON with these arrays:",
    '- `standalone_files`: files scenarios import, upload, or read (csv, xlsx, txt, ...).',
    '- `strategy_objects`: platform objects that must exist before execution (reports, dashboards, applications, prompts, ...). Each carries `kind: "strategy_object"` and a `physical_base` — alias names describing the same physical object share one `physical_base` and resolve to ONE creation entry.',
    '- `environment_prerequisites`: typed non-object prerequisites (kind `account`, `environment`, `build`, `locale`, or `manual_tool`). Accounts/users, environments, and builds go here — NEVER in `strategy_objects`.',
    '',
    'Rules:',
    '- Use the fixture names declared in `## Pre-Requisites` verbatim as each object\'s `name`.',
    '- Every entry lists the consuming `scenarios` by id; `created` is always `false`; `env_info` is always `{}` for strategy objects.',
    '- Only include items the plan actually references — do not invent extras. Empty arrays are valid.',
    '- Bind a creation/execution route only when authorability is verified by evidence; otherwise mark the entry `feasibility: "unverified"` with a `remediation` note — never fabricate test data that cannot exist.',
    `- Write ONLY valid JSON to ${outputPath} — no markdown, no commentary.`,
    '',
    'At the very end of your response message (not the JSON file), append a `## Usage` section with token counts (record 0 if unavailable).',
  ].join('\n')
  return base + buildInventorySeedBlock(inventoryMatches)
}

// I/O edge: normalize the agent-written manifest in place — only strategy_object
// rows stay in strategy_objects (accounts/builds/environments move to
// environment_prerequisites) and physical aliases dedupe into one creation entry.
// A malformed manifest is left untouched for downstream validators to reject — that
// JSON.parse failure alone stays silent. Read/normalize/write failures are a different
// class of problem (I/O error, programming bug) and must not vanish without a trace:
// they are logged via console.warn and remain non-fatal (the classifier's own
// deliverable already landed; only this best-effort normalization step failed).
async function normalizeManifestFile(outputPath) {
  let raw
  try {
    raw = await readFile(outputPath, 'utf8')
  } catch (err) {
    console.warn(`[objectsManifestEmitter] normalizeManifestFile: failed to read ${outputPath}: ${err.message}`)
    return
  }

  let manifest
  try {
    manifest = JSON.parse(raw)
  } catch {
    return /* not JSON — downstream validators own that failure */
  }

  try {
    const normalized = normalizeObjectsManifest(manifest)
    if (normalized !== manifest) {
      await writeFile(outputPath, `${JSON.stringify(normalized, null, 2)}\n`, 'utf8')
    }
  } catch (err) {
    console.warn(`[objectsManifestEmitter] normalizeManifestFile: failed to normalize/write ${outputPath}: ${err.message}`)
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
// with an mtime newer than or equal to the plan's is a legitimate resume artifact and is
// reused as-is.
function isManifestStale(outputPath, planPath) {
  return statSync(outputPath).mtimeMs < statSync(planPath).mtimeMs
}

async function defaultClassifyViaAgent({ planPath, outputPath, featureId }) {
  // Idempotency: a prior resume pass (or a manual run) may have already produced the
  // deliverable. Never re-dispatch when it exists — UNLESS it predates the plan: a
  // REFUSED phase-7 promotion followed by a retry with a REVISED plan (newer mtime)
  // must not silently reuse the stale manifest from the earlier revision. Clear it so
  // the checks further down (post-dispatch existsSync) reflect only what THIS
  // dispatch/resume produces, not the stale leftover file.
  if (existsSync(outputPath)) {
    if (!isManifestStale(outputPath, planPath)) return { written: true }
    await unlink(outputPath)
  }

  // Pass the plan text so the inventory search can rank reuse candidates by the declared fixtures.
  const planText = existsSync(planPath) ? await readFile(planPath, 'utf8') : ''
  const inventoryMatches = await resolveInventoryMatches({ featureId, planText })
  // Phase 0's retrieved strategy-knowledge context — consumed at classification
  // time when present; its absence is non-fatal (and the prompt says so).
  const wikiKnowledgePath = join(dirname(outputPath), 'context', `wiki_knowledge_${featureId}.md`)
  const knowledgeContextPath = existsSync(wikiKnowledgePath) ? wikiKnowledgePath : null
  const prompt = buildDepClassifierPrompt({ planPath, outputPath, featureId, inventoryMatches, knowledgeContextPath })
  const responseLog = join(dirname(outputPath), 'objects_classifier_output.md')

  // Under SPAWN_BRIDGE=orchestrator this throws OrchestratorSpawnSignal on the first pass
  // (writing a manifest the outer loop dispatches) and returns a completed result on the
  // resume pass. Under other bridges it runs the agent inline and returns its text output.
  const result = await runSingleAgent('qa-dep-classifier', prompt, responseLog, {
    agentName: 'qa-dep-classifier',
    phaseId: 'phase7',
  })

  // Orchestrator resume path: the dispatched agent wrote objects_to_create.json directly.
  if (existsSync(outputPath)) return { written: true }

  // Non-orchestrator inline path: the bridge returns the JSON as text — persist it.
  const json = extractJsonObject(typeof result?.output === 'string' ? result.output : '')
  if (json) {
    await writeFile(outputPath, `${JSON.stringify(json, null, 2)}\n`, 'utf8')
    return { written: true }
  }
  return { written: false, error: 'qa-dep-classifier produced no objects_to_create.json' }
}

function extractJsonObject(text) {
  if (!text) return null
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const candidate = fenced ? fenced[1] : text
  const start = candidate.indexOf('{')
  const end = candidate.lastIndexOf('}')
  if (start === -1 || end === -1 || end <= start) return null
  try { return JSON.parse(candidate.slice(start, end + 1)) } catch { return null }
}
