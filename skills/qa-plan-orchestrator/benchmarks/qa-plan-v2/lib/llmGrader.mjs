/**
 * llmGrader.mjs — LLM-judged quality grading for per-phase artifacts.
 *
 * Two modes (selected via env):
 *   - LLM_GRADER_BRIDGE=manifest (default): write a SPAWN_MANIFEST-style
 *     manifest under runDir/eval/grader_<phase>_manifest.json with the
 *     filled-in prompt and an output_file. The outer orchestrator (Claude
 *     Code / Copilot) is expected to dispatch the grader subagent and write
 *     the result. The harness polls for the result up to LLM_GRADER_TIMEOUT_MS.
 *     If the result never arrives, returns a stub indicating "pending".
 *   - LLM_GRADER_BRIDGE=stub: skip the grader entirely (useful for headless
 *     CI). Returns a no-op grade that contains the rendered prompt for
 *     inspection but no scores. This is the safe default for tests.
 *
 * Activation: set ENABLE_LLM_GRADER=true to call this module at all. With
 * the flag off, the harness never imports a grader and per-phase eval costs
 * are exactly the structural validators.
 */
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveLatestPhase5aReviewArtifacts } from '../../phase5a-review-seed/lib/resolveLatestPhase5aReview.mjs'
import { buildPhase5aGradingProjection } from '../../phase5a-review-seed/lib/gradingProjection.mjs'
import { buildDispatchRequest } from '../../../../../lib/dispatchEnvelope.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const PROMPTS_DIR = resolve(__dirname, '..', 'perPhase', 'graderPrompts')
const TIMEOUT_MS = Number(process.env.LLM_GRADER_TIMEOUT_MS || 5 * 60 * 1000)
const POLL_INTERVAL_MS = 2000

// Maps a phase to the artifact path the grader should read. The graders for
// review phases (5a/5b) score the *notes/audit* — the qualitative artifact —
// not the verdict delta, which is structural.
async function artifactPathForGrader(phaseId, runDir, featureId) {
  switch (phaseId) {
    case 'phase3':  return join(runDir, 'context', `coverage_ledger_${featureId}.md`)
    case 'phase4a': return findLatestDraftPath(runDir, 'phase4a')
    case 'phase4b': return findLatestDraftPath(runDir, 'phase4b')
    case 'phase5a': {
      const resolved = await resolveLatestPhase5aReviewArtifacts({ runDir, featureId })
      return resolved.reviewNotes
    }
    case 'phase5b': return join(runDir, 'context', `checkpoint_audit_${featureId}.md`)
    case 'phase6':  return findLatestDraftPath(runDir, 'phase6')
    case 'phase7':  return join(runDir, 'context', `final_plan_summary_${featureId}.md`)
    default: return null
  }
}

// Async resolver that finds the highest-numbered round draft under
// <runDir>/drafts/ (or <runDir>/expected/drafts/ for fixtures), mirroring the
// logic in shared/readArtifact.mjs:findLatestDraft. Returns the resolved path
// string or null when no draft exists yet.
async function findLatestDraftPath(runDir, phaseId) {
  const candidates = [join(runDir, 'drafts'), join(runDir, 'expected', 'drafts')]
  const prefix = `qa_plan_${phaseId}_r`
  for (const dir of candidates) {
    const entries = await readdir(dir).catch(() => [])
    const matches = entries
      .filter((name) => name.startsWith(prefix) && name.endsWith('.md'))
      .map((name) => {
        const round = Number(name.slice(prefix.length).replace(/\.md$/, ''))
        return Number.isFinite(round) ? { name, round } : null
      })
      .filter(Boolean)
      .sort((a, b) => b.round - a.round)
    if (matches.length > 0) return join(dir, matches[0].name)
  }
  return null
}

async function loadPromptTemplate(phaseId) {
  const path = join(PROMPTS_DIR, `${phaseId}.md`)
  try {
    return await readFile(path, 'utf8')
  } catch {
    return null
  }
}

async function readArtifactSafely(path) {
  if (!path) return null
  try {
    return await readFile(path, 'utf8')
  } catch {
    return null
  }
}

async function pollForGraderOutput(outputPath, timeoutMs) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    try {
      const s = await stat(outputPath)
      if (s.size > 0) {
        const raw = await readFile(outputPath, 'utf8')
        try {
          return JSON.parse(raw)
        } catch {
          return { error: 'grader output is not valid JSON', raw_excerpt: raw.slice(0, 200) }
        }
      }
    } catch { /* not yet written */ }
    await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS))
  }
  return null
}

/**
 * Spawn (or scaffold) an LLM grader for a single phase. Returns a Promise
 * resolving to a grade record:
 *   { mode, scores, rationale, lowest_examples, error?, prompt_path?, output_path? }
 *
 * Never throws — wrap any failure inside the returned object.
 *
 * For phase5a, pass opaqueCaseId so arm metadata is stripped via
 * buildPhase5aGradingProjection before the grader prompt is filled.
 */
export async function spawnLlmGrader({ phaseId, featureId, runDir, opaqueCaseId = null }) {
  const mode = process.env.LLM_GRADER_BRIDGE || 'manifest'
  const evalDir = join(runDir, 'eval')
  await mkdir(evalDir, { recursive: true }).catch(() => {})

  const template = await loadPromptTemplate(phaseId)
  if (!template) {
    return { mode, error: `No grader prompt template for ${phaseId}`, scores: {}, rationale: '' }
  }

  const artifactPath = await artifactPathForGrader(phaseId, runDir, featureId)
  let artifactContent = await readArtifactSafely(artifactPath)
  if (!artifactContent) {
    return { mode, error: `Artifact for ${phaseId} not found at ${artifactPath}`, scores: {}, rationale: '' }
  }

  let projection = null
  if (phaseId === 'phase5a') {
    const caseId = opaqueCaseId || process.env.PHASE5A_GRADER_OPAQUE_CASE_ID || null
    if (!caseId || String(caseId).trim() === '') {
      return {
        mode,
        error: 'GRADING_OPAQUE_ID_REQUIRED: pass opaqueCaseId or set PHASE5A_GRADER_OPAQUE_CASE_ID (featureId fallback refused)',
        scores: {},
        rationale: '',
      }
    }
    try {
      projection = buildPhase5aGradingProjection({ notes: artifactContent, opaqueCaseId: caseId })
      artifactContent = projection.projectedNotes
    } catch (error) {
      return { mode, error: error.message, scores: {}, rationale: '' }
    }
  }

  const filledPrompt = template.replace('{{artifact_content}}', artifactContent)
  const promptPath = join(evalDir, `grader_${phaseId}_prompt.txt`)
  await writeFile(promptPath, filledPrompt, 'utf8')

  if (mode === 'stub') {
    return {
      mode: 'stub',
      scores: {},
      rationale: 'LLM_GRADER_BRIDGE=stub — no grading performed',
      prompt_path: promptPath,
      opaque_case_id: projection?.opaqueCaseId ?? null,
    }
  }

  // Manifest mode: write a request the outer orchestrator can pick up.
  const outputPath = join(evalDir, `grader_${phaseId}_result.json`)
  const manifest = {
    schema_version: 1,
    phase: phaseId,
    feature_id: featureId,
    opaque_case_id: projection?.opaqueCaseId ?? null,
    requests: [
      buildDispatchRequest({
        agentName: 'general-purpose',
        args: {
          task: filledPrompt,
          output_file: outputPath,
        },
      }),
    ],
  }
  const manifestPath = join(evalDir, `grader_${phaseId}_manifest.json`)
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8')
  process.stdout.write(`SPAWN_MANIFEST: ${manifestPath}\n`)

  const result = await pollForGraderOutput(outputPath, TIMEOUT_MS)
  if (!result) {
    return { mode: 'manifest', error: 'grader did not produce output within timeout', scores: {}, rationale: '', prompt_path: promptPath, manifest_path: manifestPath, output_path: outputPath }
  }
  return { mode: 'manifest', ...result, prompt_path: promptPath, manifest_path: manifestPath, output_path: outputPath }
}
