// Phase 4a (subcategory-only draft) description builder. Lifted
// verbatim from promptBuilders.mjs as part of the phase-description
// split (PR #114 follow-up e). The byte-identical snapshot test in
// scripts/test/phaseDescriptions.byteIdentical.test.mjs guards against
// any whitespace drift introduced by this move.
//
// Module decomposition batch 1b: the 191-line prompt-text body was
// extracted verbatim (never retyped) into named section renderers in
// phase4aEvidenceSections.mjs and phase4aScenarioSections.mjs (split in
// two to keep each leaf under the 200-line module limit). This file keeps
// the two directive helpers and is now just the assembler that joins each
// section with '\n\n' — the single blank line that separated every section
// in the original monolithic template literal.
import {
  buildEvidenceIntroSection,
  buildMetadataHeaderSection,
  buildPreRequisitesSection,
  buildCoverageMandateSection,
  buildDesignVocabularySection,
} from './phase4aEvidenceSections.mjs'
import {
  buildScenarioSyntaxSection,
  buildSurfaceModeMatrixSection,
  buildDimensionIterationSection,
  buildCommonSetupSection,
  buildTailIntroSection,
  buildAcceptanceCriteriaJourneySection,
} from './phase4aScenarioSections.mjs'

// Priority budget directive (spec §3): only renders once phase 3 has computed
// task.priority_budget (postValidatePhase3, Task 2.3). Absent in earlier phases
// or fixtures that predate the ledger — inert (empty string) in that case so
// this addition stays surgical and never injects an "aim for ≤ undefined" line.
function buildPriorityBudgetDirective(task) {
  const budget = task?.priority_budget?.budget
  if (!Number.isFinite(budget)) return ''
  return `\n\nPRIORITY BUDGET: aim for ≤ ${budget} scenarios total (N = task.priority_budget.budget). Rank P1/P2/P3; cut below the line with a recorded disposition — \`covered-by: <survivor>\` (subsumed) or \`deferred: below-budget\` (real coverage not taken). Amplifiers propose; the budget decides what is kept.`
}

// Item 5.5: a mandatory pending-review block, present only when
// runPhase2_5.mjs/refine.mjs stamped task.capability_draft_pending_review
// (an unreviewed capability-matrix draft this decision depends on). This is
// a BACKSTOP instruction only — agents are unreliable at reliably including
// operator-facing administrative text, which is exactly why phase 4b
// deterministically re-injects the exact notice regardless of whether the
// agent followed this instruction (applyCapabilityPendingReviewNotice in
// runPhase.mjs is what the guarantee actually rests on).
function buildPendingReviewDirective(task, featureId) {
  const pendingReview = task?.capability_draft_pending_review
  if (!pendingReview) return ''
  const { slug } = pendingReview
  return `\n\nMANDATORY — PENDING CAPABILITY REVIEW: the capability-matrix article this decision depends on is an UNREVIEWED draft. Under \`Out of Scope / Assumptions\`, include this EXACT line verbatim (do not paraphrase, do not omit): "Capability article ${slug} is an UNREVIEWED draft (status: draft). Review knowledge/domain/${slug}.md. Promote: node skills/qa-plan-orchestrator/scripts/capability-draft-admin.mjs promote --feature ${featureId} --slug ${slug}. Demote: node skills/qa-plan-orchestrator/scripts/capability-draft-admin.mjs demote --feature ${featureId} --slug ${slug}."`
}

function isUserFacing(task) {
  return String(task?.feature_classification || '').trim().toLowerCase() !== 'non_user_facing'
}

export function buildPhase4aDescription({ featureId, runDir, paths, task, featureTokenBlock }) {
  const sections = [
    buildEvidenceIntroSection({ featureId, runDir, paths }),
    buildMetadataHeaderSection(),
    buildPreRequisitesSection(),
    buildCoverageMandateSection(),
    buildDesignVocabularySection({ runDir, featureId }),
    buildScenarioSyntaxSection(),
    buildSurfaceModeMatrixSection({ runDir }),
    buildDimensionIterationSection({ runDir }),
    buildCommonSetupSection(),
  ].join('\n\n')

  const acceptanceCriteriaJourney = isUserFacing(task)
    ? `\n\n${buildAcceptanceCriteriaJourneySection({ runDir, featureId, paths })}`
    : ''

  return `${sections}\n\n${buildTailIntroSection({ runDir })}${featureTokenBlock}${acceptanceCriteriaJourney}${buildPriorityBudgetDirective(task)}${buildPendingReviewDirective(task, featureId)}`
}
