import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { normalizeSpawnInput } from '../normalizeSpawnInput.mjs'
import { PHASE_DESCRIPTION_BUILDERS } from '../phaseDescriptions/index.mjs'
import { buildPhase3Description } from '../phaseDescriptions/phase3.mjs'
import { buildPhase4bExhaustiveDescription } from '../phaseDescriptions/phase4bExhaustive.mjs'
import { getPhaseReferenceInstructions } from './phaseReferenceInstructions.mjs'
import { resolvePhasePaths } from './phasePaths.mjs'
import { resolveDescriptionReviewArtifacts } from './phaseReviewArtifactInputs.mjs'
import { getNextPhaseRound } from '../workflowState/phaseOrder.mjs'
import {
  formatFeatureScopedTokenBlock,
  collectFeatureScopedTokens,
  formatInvariantAssertionBlock,
  collectDesignInvariants,
  FIXTURE_NAMING_BLOCK,
  collectDraftScenariosForDuplicateGate,
} from './authoringPromptBlocks.mjs'
import { USAGE_REPORTING_INSTRUCTION } from '../../../../../lib/cost-tracker/usageReportingInstruction.mjs'
import { buildFrozenSupplementalResearchBlock } from './frozenSupplementalPrompt.mjs'
export { buildFrozenSupplementalResearchBlock } from './frozenSupplementalPrompt.mjs'

// Generic per-phase task-text builder and request wrapper.

const __dirname = dirname(fileURLToPath(import.meta.url))
const SKILL_ROOT = join(__dirname, '..', '..', '..')
const DEFAULT_AGENT_ID = 'qa-plan-orchestrator'
const DEFAULT_RUNTIME = 'subagent'
const DEFAULT_MODE = 'run'

// Batch-5 fix (Finding 3): this leaf is the single physical home for two request-shape
// helpers that were byte-identically duplicated across promptDrafting/ leaves.
// buildKnowledgePackSource was duplicated in phase1RequestBuilders.mjs; getNormalizedTaskText
// was duplicated in phase1RequestBuilders.mjs AND phaseAgentBuilders.mjs. Both leaves already
// import from this module (phaseAgentBuilders.mjs imports buildSingleRequest directly; the
// project rule is "import from a name's physical home, never through a facade"), so exporting
// them here adds at most one new import edge instead of a third copy.
export function buildKnowledgePackSource(task = {}, featureId) {
  const active = Boolean(task.knowledge_pack_key)
  return {
    knowledge_pack_key: task.knowledge_pack_key || null,
    knowledge_pack_version: task.knowledge_pack_version || null,
    knowledge_pack_summary_path: active ? `context/knowledge_pack_summary_${featureId}.md` : null,
    knowledge_pack_retrieval_path: active ? `context/knowledge_pack_retrieval_${featureId}.md` : null,
    knowledge_pack_active: active,
  }
}

export function getNormalizedTaskText(request) {
  return request?.request?.task || ''
}

async function loadRoundFeedback(runDir, phaseId) {
  try {
    return await readFile(join(runDir, 'context', `${phaseId}_round_feedback.md`), 'utf8')
  } catch (err) {
    if (err.code === 'ENOENT') return null
    throw err
  }
}

// Deterministic wrapper — reads <phaseId>_round_feedback.md from disk and
// prepends it as a "PRIOR ROUND FEEDBACK" preamble when
// task.<phaseId>_round > 0 and the feedback file exists. Returns the base
// unchanged on round 0, when the feedback file is absent, or when the
// round value in task.json is missing/non-finite (corrupted task.json).
export async function prependRoundFeedback(base, runDir, phaseId, task) {
  const parsedRound = Number(task?.[`${phaseId}_round`])
  const currentRound = Number.isFinite(parsedRound) ? parsedRound : 0
  if (currentRound <= 0) return base
  const feedback = await loadRoundFeedback(runDir, phaseId)
  if (!feedback) return base
  return `PRIOR ROUND FEEDBACK — FIX THESE FIRST\n\n${feedback}\n\n---\n\n${base}`
}

// Batch-5 split of buildPhaseTaskText (was 73 lines): the authoring-phase supplementary
// blocks (feature-token / invariant / fixture-naming) computed only for phase4a/phase4b.
function computeAuthoringBlocks(phaseId, featureId, runDir, task) {
  const isAuthoringPhase = phaseId === 'phase4a' || phaseId === 'phase4b'
  const featureTokenBlock = isAuthoringPhase
    ? formatFeatureScopedTokenBlock(collectFeatureScopedTokens(featureId, runDir, task))
    : ''
  const invariantBlock = isAuthoringPhase
    ? formatInvariantAssertionBlock(collectDesignInvariants(featureId, runDir))
    : ''
  const fixtureNamingBlock = isAuthoringPhase ? FIXTURE_NAMING_BLOCK : ''
  return { featureTokenBlock, invariantBlock, fixtureNamingBlock }
}

// Batch-5 split of buildPhaseTaskText: the phase5a duplicate-gate scenario collection +
// overflow-sidecar path resolution, computed only for phase5a.
function resolveDuplicateGateInputs(phaseId, runDir, featureId, task, paths) {
  const draftScenarios = phaseId === 'phase5a'
    ? collectDraftScenariosForDuplicateGate(paths.inputDraftPath)
    : []
  // Item 003 fix round 1 (finding 7) + fix round 2 (finding 5): thread the same
  // overflow-sidecar path the LIVE phase5a dispatch path (buildSinglePhaseReviewAgent, below)
  // already computes, so this description builder's inline duplicate-pair cap can activate
  // here too — but ONLY when the sidecar file actually EXISTS on disk. Nothing on this (dead)
  // description-builder path writes the sidecar (the live path is its writer), so
  // unconditionally threading the path made the prompt reference a file the agent could never
  // read. With no existing sidecar, the cap stays inert and every pair renders inline — the
  // alternative would be silently dropping pairs, which "nothing may be dropped" forbids.
  const overflowSidecarCandidate = phaseId === 'phase5a'
    ? join(runDir, 'context', `duplicate_candidates_${featureId}_r${getNextPhaseRound(task, 'phase5a')}.md`)
    : ''
  const overflowSidecarPath = overflowSidecarCandidate && existsSync(overflowSidecarCandidate)
    ? overflowSidecarCandidate
    : undefined
  return { draftScenarios, overflowSidecarPath }
}

// Dispatches to the phase-keyed description builder.
function resolvePhaseDescription({ phaseId, featureId, runDir, task, paths, exhaustiveDraft, featureTokenBlock, draftScenarios, overflowSidecarPath, reviewArtifacts }) {
  const descriptions = {
    phase3: buildPhase3Description(featureId, runDir, task),
  }
  const builder = PHASE_DESCRIPTION_BUILDERS[phaseId]
  // Item 003: flag-on 4b is a SEPARATE builder (legacy phase4b.mjs stays byte-untouched, so
  // flag-off keeps rendering the legacy branch below unconditionally — the byte-identity guard).
  if (phaseId === 'phase4b' && exhaustiveDraft) {
    descriptions.phase4b = buildPhase4bExhaustiveDescription({ featureId, runDir, paths, task, featureTokenBlock })
  } else if (builder) {
    descriptions[phaseId] = builder({ featureId, runDir, paths, task, featureTokenBlock, draftScenarios, overflowSidecarPath, ...reviewArtifacts })
  }

  const description = descriptions[phaseId]
  if (!description) {
    throw new Error(`Unsupported phase prompt builder: ${phaseId}`)
  }
  return description
}

async function buildPhaseTaskText(phaseId, featureId, runDir, task, exhaustiveDraft = false) {
  const paths = resolvePhasePaths(phaseId, featureId, runDir, task)
  const checklistPath = join(SKILL_ROOT, 'references', 'subagent-quick-checklist.md')
  const { featureTokenBlock, invariantBlock, fixtureNamingBlock } = computeAuthoringBlocks(phaseId, featureId, runDir, task)
  const { draftScenarios, overflowSidecarPath } = resolveDuplicateGateInputs(phaseId, runDir, featureId, task, paths)
  const reviewArtifacts = await resolveDescriptionReviewArtifacts(phaseId, featureId, runDir, task, paths)
  const description = resolvePhaseDescription({ phaseId, featureId, runDir, task, paths, exhaustiveDraft, featureTokenBlock, draftScenarios, overflowSidecarPath, reviewArtifacts })

  const refBlock = getPhaseReferenceInstructions(phaseId, SKILL_ROOT)
  const frozenSupplementalBlock = await buildFrozenSupplementalResearchBlock(phaseId, runDir)
  const supplementalRule = frozenSupplementalBlock
    ? 'Do not invoke a live supplemental-research skill.'
    : 'Use only the shared skills `confluence`, `jira-cli`, and `tavily-search` for any bounded supplemental research.'
  const baseText = `Role: ${phaseId} sub-agent for feature QA planning.

Feature ID: ${featureId}
Run directory: ${runDir}

${refBlock}

Requirements:
- Follow the script-driven artifact contract.
- Do not edit artifact-lookup phase columns or checkmarks. The orchestrator regenerates producer and consumer claims from append-only trace I/O after each completed phase.
- ${supplementalRule}${frozenSupplementalBlock}
- Return the written artifact paths in the session result.

Preflight before you write or return any artifact:
- Read ${checklistPath} and apply it as a short validator-safe self-check.
- Do not tag grouping/subcategory bullets with \`<P1>\` / \`<P2>\`.
- Deduplicate only when trigger, risk, and observable outcome are materially the same.
- When a user explicitly promoted a coverage area, do not leave it as a deferred-only stub.
- Prefer user-observable wording over implementation-heavy wording in executable scenarios.

Task:
${description}${invariantBlock}${fixtureNamingBlock}

${USAGE_REPORTING_INSTRUCTION}`

  return prependRoundFeedback(baseText, runDir, phaseId, task)
}

export async function buildSingleRequest(phaseId, featureId, runDir, task, exhaustiveDraft = false) {
  const label = `${phaseId}-${featureId}`
  const taskText = await buildPhaseTaskText(phaseId, featureId, runDir, task, exhaustiveDraft)
  const paths = resolvePhasePaths(phaseId, featureId, runDir, task)
  const request = normalizeSpawnInput({
    agent_id: DEFAULT_AGENT_ID,
    mode: DEFAULT_MODE,
    runtime: DEFAULT_RUNTIME,
    label,
    task: taskText,
    attachments: [],
    source_kind: 'feature-qa-planning',
    source: {
      kind: 'feature-qa-planning',
      phase: phaseId,
      feature_id: featureId,
      input_draft_path: paths.inputDraftPath || '',
      output_draft_path: paths.outputDraftPath || '',
      ...buildKnowledgePackSource(task, featureId),
    },
  })
  return request.requests[0]
}
