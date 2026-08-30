import { basename, dirname, join } from 'node:path'
import { readdir, readFile } from 'node:fs/promises'
import { USAGE_REPORTING_INSTRUCTION } from '../../../../../lib/cost-tracker/usageReportingInstruction.mjs'
import { fileExists } from '../../../../../lib/json-io.mjs'
import {
  resolvePhasePaths,
} from '../promptDrafting/phasePaths.mjs'
import { getNextPhaseRound } from '../workflowState/phaseOrder.mjs'
import { getSkillRoot } from '../workflowState/runStateIO.mjs'
import {
  resolveReadableReviewRoundPaths,
  reviewRoundPaths,
} from './reviewRoundPaths.mjs'
import { loadPendingRefactorRepair } from './refactorRepairPaths.mjs'
import { resolveCertifiedPhase5aDraftPath } from '../reviewContracts/foundationalReadinessStore.mjs'
import { isSimplifiedGenerator } from '../generator/simplifiedSkip.mjs'

const SUPPORTED_PHASES = new Set(['phase5a', 'phase5b'])
const DRAFT_USAGE_RULE = 'Write `## Usage` only in output_file (the refactor summary). output_draft_path must not contain `## Usage`.'

function buildRefactorPrompt({ phaseId, inputDraftPath, outputDraftPath, paths, readable, repairBlock }) {
  return `Role: ${phaseId} qa-refactor (edit-only).

Read and obey these exact paths:
- current_draft_path: ${inputDraftPath}
- review_notes_path: ${readable.reviewNotes}
- review_delta_path: ${readable.reviewDelta}
- output_draft_path: ${outputDraftPath}
- output_file: ${paths.refactorOutput}
- preservation_audit_path: ${paths.preservationAudit}
- journey_synthesis_contract: ${join(getSkillRoot(), 'references', 'journey-synthesis-contract.md')}

Apply every reviewer rewrite request without re-judging it. Never modify the input draft or either review artifact. If the disposition is accept, preserve the seeded output draft byte-for-byte and write a refactor summary saying no edits were required. If scenarios are removed, write the exact preservation_audit_path. Always write the refactor summary to output_file.

${repairBlock}

${USAGE_REPORTING_INSTRUCTION}

${DRAFT_USAGE_RULE}`
}

async function buildRepairBlock(phaseId, runDir, round) {
  const repair = await loadPendingRefactorRepair({ phaseId, runDir, round })
  if (!repair) return ''
  const pending = repair.attempts.find((attempt) => attempt.status === 'pending')
  const feedbackPath = String(pending?.feedback_path || '')
  const feedback = feedbackPath ? await readFile(feedbackPath, 'utf8') : ''
  return `REFACTOR-ONLY REPAIR ${pending?.attempt || '?'} OF 2: reviewer artifacts are digest-pinned and must not be re-judged. Read ${feedbackPath} and apply this exact feedback:\n\n${feedback}`
}

async function resolveInputDraftPath({ phaseId, featureId, runDir, task, repair, repairInput, fallback }) {
  const protectedDraft = String(repair?.protected_output_files?.[0] || '')
  if (protectedDraft) return protectedDraft
  if (repair) return resolveRepairInputDraftPath(repair, repairInput)
  const firstValidPhase5b = Number(task?.phase5b_round || 0) === 0 || task?.latest_draft_phase === 'phase5a'
  if (phaseId !== 'phase5b' || !firstValidPhase5b || isSimplifiedGenerator(task)) return fallback
  return await resolveCertifiedPhase5aDraftPath(runDir, featureId) || fallback
}

async function resolveRepairInputDraftPath(repair, fallback) {
  const pending = repair?.attempts?.find((attempt) => attempt.status === 'pending')
  const input = String(pending?.input_draft_path || repair?.input_draft_path || fallback)
  if (await fileExists(input)) return input
  const prefix = `${basename(input)}.rejected-`
  const archived = (await readdir(dirname(input)).catch(() => []))
    .filter((name) => name.startsWith(prefix))
    .sort()
    .at(-1)
  return archived ? join(dirname(input), archived) : input
}

export async function buildReviewRefactorAgent(phaseId, featureId, runDir, task, options = {}) {
  if (!SUPPORTED_PHASES.has(phaseId)) {
    throw new Error(`buildReviewRefactorAgent only supports phase5a and phase5b, got: ${phaseId}`)
  }
  const round = options.round ?? getNextPhaseRound(task, phaseId)
  const phasePaths = resolvePhasePaths(phaseId, featureId, runDir, task)
  const paths = reviewRoundPaths({ phaseId, featureId, runDir, round })
  const readable = await resolveReadableReviewRoundPaths(
    { phaseId, featureId, runDir, round },
    { allowLegacy: false }
  )
  const repair = await loadPendingRefactorRepair({ phaseId, runDir, round })
  const repairBlock = repair ? await buildRepairBlock(phaseId, runDir, round) : ''
  const pending = repair?.attempts.find((attempt) => attempt.status === 'pending')
  const outputDraftPath = String(repair?.output_draft_path || paths.draft)
  const inputDraftPath = await resolveInputDraftPath({
    phaseId, featureId, runDir, task, repair, repairInput: paths.draft, fallback: phasePaths.inputDraftPath,
  })
  const outputFile = String(pending?.refactor_output_path || paths.refactorOutput)
  const preservationAuditPath = String(pending?.preservation_audit_path || paths.preservationAudit)

  return {
    agentId: pending ? `${phaseId}-refactor-repair-a${pending.attempt}` : `${phaseId}-refactor`,
    agentName: 'qa-refactor',
    prompt: buildRefactorPrompt({
      phaseId,
      inputDraftPath,
      outputDraftPath,
      paths: { ...paths, refactorOutput: outputFile, preservationAudit: preservationAuditPath },
      readable,
      repairBlock,
    }),
    inputDraftPath,
    outputDraftPath,
    outputFile,
    reviewNotesPath: readable.reviewNotes,
    reviewDeltaPath: readable.reviewDelta,
    preservationAuditPath: paths.preservationAudit,
  }
}
