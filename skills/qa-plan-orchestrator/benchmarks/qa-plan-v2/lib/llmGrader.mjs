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
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const PROMPTS_DIR = resolve(__dirname, '..', 'perPhase', 'graderPrompts')
const TIMEOUT_MS = Number(process.env.LLM_GRADER_TIMEOUT_MS || 5 * 60 * 1000)
const POLL_INTERVAL_MS = 2000

// Maps a phase to the artifact path the grader should read. The graders for
// review phases (5a/5b) score the *notes/audit* — the qualitative artifact —
// not the verdict delta, which is structural.
function artifactPathForGrader(phaseId, runDir, featureId) {
  switch (phaseId) {
    case 'phase3':  return join(runDir, 'context', `coverage_ledger_${featureId}.md`)
    case 'phase4a': return latestDraftSync(runDir, 'phase4a')
    case 'phase4b': return latestDraftSync(runDir, 'phase4b')
    case 'phase5a': return join(runDir, 'context', `review_notes_${featureId}.md`)
    case 'phase5b': return join(runDir, 'context', `checkpoint_audit_${featureId}.md`)
    case 'phase6':  return latestDraftSync(runDir, 'phase6')
    case 'phase7':  return join(runDir, 'context', `final_plan_summary_${featureId}.md`)
    default: return null
  }
}

// Sync because we already do this work in shared/readArtifact.mjs but I/O
// timing isn't a concern when we're about to spawn a 30s LLM call. Kept as a
// thin helper that returns a path string or null if no draft was found.
function latestDraftSync(runDir, phaseId) {
  return join(runDir, 'drafts', `qa_plan_${phaseId}_r1.md`)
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
 */
export async function spawnLlmGrader({ phaseId, featureId, runDir }) {
  const mode = process.env.LLM_GRADER_BRIDGE || 'manifest'
  const evalDir = join(runDir, 'eval')
  await mkdir(evalDir, { recursive: true }).catch(() => {})

  const template = await loadPromptTemplate(phaseId)
  if (!template) {
    return { mode, error: `No grader prompt template for ${phaseId}`, scores: {}, rationale: '' }
  }

  const artifactPath = artifactPathForGrader(phaseId, runDir, featureId)
  const artifactContent = await readArtifactSafely(artifactPath)
  if (!artifactContent) {
    return { mode, error: `Artifact for ${phaseId} not found at ${artifactPath}`, scores: {}, rationale: '' }
  }

  const filledPrompt = template.replace('{{artifact_content}}', artifactContent)
  const promptPath = join(evalDir, `grader_${phaseId}_prompt.txt`)
  await writeFile(promptPath, filledPrompt, 'utf8')

  if (mode === 'stub') {
    return { mode: 'stub', scores: {}, rationale: 'LLM_GRADER_BRIDGE=stub — no grading performed', prompt_path: promptPath }
  }

  // Manifest mode: write a request the outer orchestrator can pick up.
  const outputPath = join(evalDir, `grader_${phaseId}_result.json`)
  const manifest = {
    schema_version: 1,
    phase: phaseId,
    feature_id: featureId,
    requests: [{
      openclaw: {
        agentName: 'general-purpose',
        args: {
          task: filledPrompt,
          output_file: outputPath,
        },
      },
    }],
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
