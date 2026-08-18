import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  assertPhasePrerequisites,
  resolvePhasePaths,
} from './phasePaths.mjs'
import { getNextPhaseRound } from '../workflowState/phaseOrder.mjs'
import {
  parseDraftRound,
  resolveReadableReviewRoundPaths,
  reviewRoundPaths,
} from '../reviewLoop/reviewRoundPaths.mjs'
import { resolveCertifiedPhase5aDraftPath } from '../reviewContracts/foundationalReadinessStore.mjs'
import { isSimplifiedGenerator } from '../generator/simplifiedSkip.mjs'

const SKILL_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

function checkpointResearchRule(frozen) {
  return frozen
    ? 'use only prepared frozen supplemental evidence when checkpoint evidence is insufficient'
    : 'use one bounded supplemental research pass only when checkpoint evidence is insufficient'
}

function checkpointReviewSuffix(roundPaths, frozen) {
  const researchRule = checkpointResearchRule(frozen)
  const rubric = join(SKILL_ROOT, 'references', 'review-rubric-phase5b.md')
  return `Evaluate every checkpoint from ${rubric}, and write ${roundPaths.reviewNotes} and ${roundPaths.reviewDelta}. Do NOT write or modify the draft — findings only. Every failing Checkpoint N audit row must map to the exact canonical P5B-CP<NN> delta ID with owner=phase5b, open/blocked status, evidence, and the exact same required action; supporting-context failure uses P5B-SUPPORTING-CONTEXT. Reuse those exact IDs across self-loops. A current audit failure requires return phase5b; accept is allowed only when the current audit has no failed checkpoints. Include a Release Recommendation, ${researchRule}, and end checkpoint_delta with one of: accept or return phase5b.`
}

export function buildPhase5bReviewDescription(featureId, paths, phase5aArtifacts, roundPaths, frozen = false) {
  const suffix = checkpointReviewSuffix(roundPaths, frozen)
  if (!phase5aArtifacts) return `Read ${paths.inputDraftPath}. ${suffix}`
  const foundationPath = join(dirname(phase5aArtifacts.reviewNotes), `foundational_readiness_${featureId}.json`)
  return `Read ${paths.inputDraftPath}, ${phase5aArtifacts.reviewNotes}, ${phase5aArtifacts.reviewDelta}, and the digest-bound foundation certificate ${foundationPath}. ${suffix}`
}

async function withCertifiedPhase5aInput({ phaseId, featureId, runDir, task, basePaths }) {
  if (phaseId !== 'phase5b' || isSimplifiedGenerator(task)) return basePaths
  const firstValidPhase5b = Number(task?.phase5b_round || 0) === 0 || task?.latest_draft_phase === 'phase5a'
  if (!firstValidPhase5b) return basePaths
  const certifiedDraft = await resolveCertifiedPhase5aDraftPath(runDir, featureId)
  return certifiedDraft ? { ...basePaths, inputDraftPath: certifiedDraft } : basePaths
}

async function resolvePhase5bFoundationArtifacts({ phaseId, featureId, runDir, task, paths }) {
  if (phaseId !== 'phase5b' || isSimplifiedGenerator(task)) return null
  return resolveReadableReviewRoundPaths({
    phaseId: 'phase5a',
    featureId,
    runDir,
    round: Number(task?.phase5a_round || parseDraftRound(paths.inputDraftPath)),
  })
}

export async function resolveReviewRoundContext(phaseId, featureId, runDir, task, options = {}) {
  await assertPhasePrerequisites(phaseId, featureId, runDir)
  const basePaths = resolvePhasePaths(phaseId, featureId, runDir, task)
  const paths = await withCertifiedPhase5aInput({ phaseId, featureId, runDir, task, basePaths })
  const round = options.round ?? getNextPhaseRound(task, phaseId)
  return {
    paths,
    roundPaths: reviewRoundPaths({ phaseId, featureId, runDir, round }),
    phase5aArtifacts: await resolvePhase5bFoundationArtifacts({
      phaseId, featureId, runDir, task, paths,
    }),
  }
}
