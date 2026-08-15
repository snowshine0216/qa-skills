import { readdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { getPhaseReferenceInstructions } from './phaseReferenceInstructions.mjs'
import {
  assertPhasePrerequisites,
  resolvePhasePaths,
  resolvePhaseOutputFile,
} from './phasePaths.mjs'
import { buildSingleRequest, prependRoundFeedback, getNormalizedTaskText } from './phaseTaskPrompt.mjs'
import { buildFrozenSupplementalResearchBlock } from './frozenSupplementalPrompt.mjs'
import { collectDraftScenariosForDuplicateGate } from './authoringPromptBlocks.mjs'
import { findDuplicateCandidates } from '../scenarioOps/duplicateGate.mjs'
import { formatDuplicateCandidatesBlock, DUPLICATE_GATE_THRESHOLD, formatOverflowSidecar } from '../phaseDescriptions/phase5a.mjs'
import { agentNameForPhase } from '../spawn/agentNames.mjs'
import { getNextPhaseRound } from '../workflowState/phaseOrder.mjs'
import { USAGE_REPORTING_INSTRUCTION } from '../../../../../lib/cost-tracker/usageReportingInstruction.mjs'
import { collectCollapseEvidenceTopicalityAdvisories } from '../spine/collapseEvidenceTopicality.mjs'
import {
  parseDraftRound,
  resolveReadableReviewRoundPaths,
  reviewRoundPaths,
} from '../reviewLoop/reviewRoundPaths.mjs'
import { isPhase5aReviewSeedEnabled } from './phase5aReviewSeedEnv.mjs'
import {
  buildSeedHydrationInstructions,
  ensureSeedAfterPrepasses,
} from './phase5aSeedPrompt.mjs'
import { existingPhase5aSourcePaths } from './phase5aSourceArtifacts.mjs'
import { resolveCertifiedPhase5aDraftPath } from '../reviewContracts/foundationalReadinessStore.mjs'
// Batch-5: split out of promptBuilders.mjs -- the two public per-phase agent-descriptor
// builders. buildSinglePhaseReviewAgent was 61 lines (over the 50-line limit); its
// phase5a/phase5b description branches become their own functions below.

const __dirname = dirname(fileURLToPath(import.meta.url))
const SKILL_ROOT = join(__dirname, '..', '..', '..')

// Build an agent descriptor for a single-agent phase (3, 4a, 4b, 5a, 5b, 6)
export async function buildSinglePhaseAgent(phaseId, featureId, runDir, task, options = {}) {
  // Item 003 fix round 2 (finding 4): options.exhaustiveDraft defaults to LEGACY (false) —
  // never to live env. The old `?? resolveExhaustiveDraft(process.env)` default was the exact
  // live-env leak class fix round 1 eliminated everywhere else: any caller omitting the option
  // would silently key the prompt off the CURRENT env value instead of the task's sticky
  // drafting_mode stamp. Callers that want the exhaustive builder must pass the stamp
  // explicitly (runPhase.mjs passes { exhaustiveDraft: isExhaustiveMode(state.task) }).
  const exhaustiveDraft = options.exhaustiveDraft ?? false
  await assertPhasePrerequisites(phaseId, featureId, runDir)
  const request = await buildSingleRequest(phaseId, featureId, runDir, task, exhaustiveDraft)
  return {
    agentId: phaseId,
    // Both builders carry the agent's identity, so runSpawnPhase passes
    // `agent.agentName` on either branch and neither one dispatches anonymously.
    agentName: agentNameForPhase(phaseId),
    prompt: getNormalizedTaskText(request),
    outputFile: resolvePhaseOutputFile(phaseId, runDir, task),
    outputDraftPath: request.source?.output_draft_path || '',
    inputDraftPath: request.source?.input_draft_path || '',
  }
}

// Batch-5 split of buildSinglePhaseReviewAgent's phase5a branch: the duplicate-gate
// pre-pass (mechanical overlapRatio scan + overflow-sidecar write) and the phase5a review
// description text. When seeding is enabled, seed hashing runs AFTER both prepasses.
async function buildPhase5aReviewDescription(featureId, runDir, paths, roundPaths, options = {}) {
    // Task 3.4 (spec §4 duplicate gate): mechanical overlapRatio pre-pass over
    // the input draft's real scenarios, rendered with the same formatter
    // phaseDescriptions/phase5a.mjs uses so both prompt-building paths stay
    // byte-identical in shape. Item 003 (criterion 16 / RD-Q2): the pure cap+slice
    // lives in phase5a.mjs; the overflow-sidecar WRITE is the I/O edge, here.
    const round = parseDraftRound(roundPaths.draft)
    const overflowSidecarPath = join(runDir, 'context', `duplicate_candidates_${featureId}_r${round}.md`)
    const { block: duplicateCandidatesBlock, overflowPairs } = formatDuplicateCandidatesBlock(
      findDuplicateCandidates(collectDraftScenariosForDuplicateGate(paths.inputDraftPath), DUPLICATE_GATE_THRESHOLD),
      { overflowSidecarPath },
    )
    if (overflowPairs.length > 0) {
      await writeFile(overflowSidecarPath, formatOverflowSidecar(overflowPairs), 'utf8')
    }
    const collapseAdvisoryPath = await writeCollapseEvidenceAdvisories(featureId, runDir)
    const rawSourcePaths = await existingPhase5aSourcePaths(featureId, runDir)

    let seedBlock = ''
    if (options.phase5aReviewSeed) {
      const { seedPaths, seedDigest } = await ensureSeedAfterPrepasses({
        featureId,
        runDir,
        round,
        priorDraftPath: paths.inputDraftPath,
      })
      seedBlock = buildSeedHydrationInstructions({ seedPaths, seedDigest })
    }

    const rawSources = rawSourcePaths.length > 0
      ? rawSourcePaths.join(', ')
      : `the raw source evidence artifacts present under ${runDir}/context`
    return `First, read the available raw source evidence artifacts directly — ${rawSources} — and count the distinct testable behaviors described. Then: read every intermediate context artifact already present under ${runDir}/context, including ${collapseAdvisoryPath} (advisory-only collapse-evidence topicality findings), audit ${runDir}/context/artifact_lookup_${featureId}.md with a section-by-section review against ${join(SKILL_ROOT, 'references', 'review-rubric-phase5a.md')}, and write ${roundPaths.reviewNotes} and ${roundPaths.reviewDelta}. Do NOT write or modify the draft — findings only. The review_delta must end with an explicit disposition of either accept or a self-loop.${duplicateCandidatesBlock}${seedBlock}`
}

async function writeCollapseEvidenceAdvisories(featureId, runDir) {
  const path = join(runDir, 'context', 'collapse_evidence_advisories.md')
  let spine = {}
  try { spine = JSON.parse(await readFile(join(runDir, 'coverage_spine.json'), 'utf8')) } catch { /* legacy/no-spine */ }
  const names = await readdir(join(runDir, 'context')).catch(() => [])
  const entries = await Promise.all(names.map(async (name) => [name, await readFile(join(runDir, 'context', name), 'utf8').catch(() => '')]))
  const advisories = collectCollapseEvidenceTopicalityAdvisories({ spine, artifacts: new Map(entries) })
  const body = advisories.length === 0
    ? '# Collapse evidence topicality advisories\n\n_no off-topic collapse evidence detected_\n'
    : `# Collapse evidence topicality advisories\n\n${advisories.map((advisory) => `- ${advisory.code}: ${advisory.message}`).join('\n')}\n`
  await writeFile(path, body, 'utf8')
  return path
}

// Batch-5 split of buildSinglePhaseReviewAgent's phase5b branch: the phase5b review
// description text (no duplicate-gate pre-pass -- phase5b is a checkpoint audit, not a
// duplicate scan).
function buildPhase5bReviewDescription(featureId, paths, phase5aArtifacts, roundPaths, frozen = false) {
  const researchRule = frozen
    ? 'use only prepared frozen supplemental evidence when checkpoint evidence is insufficient'
    : 'use one bounded supplemental research pass only when checkpoint evidence is insufficient'
  const foundationPath = join(dirname(phase5aArtifacts.reviewNotes), `foundational_readiness_${featureId}.json`)
  return `Read ${paths.inputDraftPath}, ${phase5aArtifacts.reviewNotes}, ${phase5aArtifacts.reviewDelta}, and the digest-bound foundation certificate ${foundationPath}. Evaluate every checkpoint from ${join(SKILL_ROOT, 'references', 'review-rubric-phase5b.md')}, and write ${roundPaths.reviewNotes} and ${roundPaths.reviewDelta}. Do NOT write or modify the draft — findings only. Every failing Checkpoint N audit row must map to the exact canonical P5B-CP<NN> delta ID with owner=phase5b, open/blocked status, evidence, and the exact same required action; supporting-context failure uses P5B-SUPPORTING-CONTEXT. Reuse those exact IDs across self-loops. A current audit failure requires return phase5b; accept is allowed only when the current audit has no failed checkpoints. Include a Release Recommendation, ${researchRule}, and end checkpoint_delta with one of: accept or return phase5b.`
}

async function resolveReviewRoundContext(phaseId, featureId, runDir, task, options) {
  await assertPhasePrerequisites(phaseId, featureId, runDir)
  const basePaths = resolvePhasePaths(phaseId, featureId, runDir, task)
  const firstValidPhase5b = phaseId === 'phase5b' && (Number(task?.phase5b_round || 0) === 0 || task?.latest_draft_phase === 'phase5a')
  const certifiedDraft = firstValidPhase5b
    ? await resolveCertifiedPhase5aDraftPath(runDir, featureId)
    : ''
  const paths = certifiedDraft ? { ...basePaths, inputDraftPath: certifiedDraft } : basePaths
  const round = options.round ?? getNextPhaseRound(task, phaseId)
  return {
    paths,
    roundPaths: reviewRoundPaths({ phaseId, featureId, runDir, round }),
    phase5aArtifacts: phaseId === 'phase5b'
      ? await resolveReadableReviewRoundPaths({
        phaseId: 'phase5a',
        featureId,
        runDir,
        round: Number(task?.phase5a_round || parseDraftRound(paths.inputDraftPath)),
      })
      : null,
  }
}

// Build a review-only agent descriptor for phase5a and phase5b.
// The subagent writes review/delta artifacts only — it does NOT write the output draft.
// The orchestrator dispatches qa-refactor to apply the accepted delta to a new draft.
// Batch-5: this was 61 lines (over the 50-line limit) before the phase5a/phase5b
// description branches moved to buildPhase5aReviewDescription/buildPhase5bReviewDescription.
export async function buildSinglePhaseReviewAgent(phaseId, featureId, runDir, task, options = {}) {
  if (phaseId !== 'phase5a' && phaseId !== 'phase5b') {
    throw new Error(`buildSinglePhaseReviewAgent only supports phase5a and phase5b, got: ${phaseId}`)
  }
  const { paths, roundPaths, phase5aArtifacts } = await resolveReviewRoundContext(phaseId, featureId, runDir, task, options)
  const refBlock = getPhaseReferenceInstructions(phaseId, SKILL_ROOT)
  const checklistPath = join(SKILL_ROOT, 'references', 'subagent-quick-checklist.md')
  const phase5aReviewSeed = options.phase5aReviewSeed === true || isPhase5aReviewSeedEnabled(task)
  const frozenSupplementalBlock = await buildFrozenSupplementalResearchBlock(phaseId, runDir)
  const description = phaseId === 'phase5a'
    ? await buildPhase5aReviewDescription(featureId, runDir, paths, roundPaths, { phase5aReviewSeed })
    : buildPhase5bReviewDescription(featureId, paths, phase5aArtifacts, roundPaths, Boolean(frozenSupplementalBlock))
  const supplementalRule = frozenSupplementalBlock
    ? 'Do not invoke a live supplemental-research skill.'
    : 'Use only the shared skills `confluence`, `jira-cli`, and `tavily-search` for any bounded supplemental research.'

  const prompt = `Role: ${phaseId} reviewer for feature QA planning (report-only).

Feature ID: ${featureId}
Run directory: ${runDir}

${refBlock}

Requirements:
- Write findings only — do NOT edit or write the draft file.
- Do not edit artifact-lookup phase columns or checkmarks. The orchestrator regenerates producer and consumer claims from append-only trace I/O after each completed phase.
- ${supplementalRule}${frozenSupplementalBlock}
- Return the written artifact paths in the session result.

Preflight before you write or return any artifact:
- Read ${checklistPath} and apply it as a short validator-safe self-check.

Task:
${description}

${USAGE_REPORTING_INSTRUCTION}`

  const finalPrompt = await prependRoundFeedback(prompt, runDir, phaseId, task)
  return {
    agentId: phaseId,
    // From the shared map rather than a literal, so phase5a/5b are named in the
    // same place every other phase is and the two cannot drift apart.
    agentName: agentNameForPhase(phaseId),
    prompt: finalPrompt,
    outputFile: roundPaths.reviewOutput,
    outputDraftPath: roundPaths.draft,
    inputDraftPath: paths.inputDraftPath || '',
  }
}
