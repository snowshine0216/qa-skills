import { join } from 'node:path'
import { USAGE_REPORTING_INSTRUCTION } from '../../../../../lib/cost-tracker/usageReportingInstruction.mjs'
import {
  resolvePhasePaths,
} from '../promptDrafting/phasePaths.mjs'
import { getNextPhaseRound } from '../workflowState/phaseOrder.mjs'
import { getSkillRoot } from '../workflowState/runStateIO.mjs'
import {
  resolveReadableReviewRoundPaths,
  reviewRoundPaths,
} from './reviewRoundPaths.mjs'

const SUPPORTED_PHASES = new Set(['phase5a', 'phase5b'])

function buildRefactorPrompt({ phaseId, inputDraftPath, paths, readable }) {
  return `Role: ${phaseId} qa-refactor (edit-only).

Read and obey these exact paths:
- current_draft_path: ${inputDraftPath}
- review_notes_path: ${readable.reviewNotes}
- review_delta_path: ${readable.reviewDelta}
- output_draft_path: ${paths.draft}
- output_file: ${paths.refactorOutput}
- preservation_audit_path: ${paths.preservationAudit}
- journey_synthesis_contract: ${join(getSkillRoot(), 'references', 'journey-synthesis-contract.md')}

Apply every reviewer rewrite request without re-judging it. Never modify the input draft or either review artifact. If the disposition is accept, preserve the seeded output draft byte-for-byte and write a refactor summary saying no edits were required. If scenarios are removed, write the exact preservation_audit_path. Always write the refactor summary to output_file.

${USAGE_REPORTING_INSTRUCTION}`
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

  return {
    agentId: `${phaseId}-refactor`,
    agentName: 'qa-refactor',
    prompt: buildRefactorPrompt({
      phaseId,
      inputDraftPath: phasePaths.inputDraftPath,
      paths,
      readable,
    }),
    inputDraftPath: phasePaths.inputDraftPath,
    outputDraftPath: paths.draft,
    outputFile: paths.refactorOutput,
    reviewNotesPath: readable.reviewNotes,
    reviewDeltaPath: readable.reviewDelta,
    preservationAuditPath: paths.preservationAudit,
  }
}
