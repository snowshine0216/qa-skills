// PURE: the evidence artifacts phase 1 actually writes, per requested source
// family — the outputs the run has always produced and never declared.
//
// Split out of phaseDeclaredIo.mjs for the module-size ratchet; the reasoning
// is unchanged and lives here with the table it justifies.
import { join } from 'node:path'
import { normalizeIssueKeys, normalizeRequestedSourceFamilies } from '../workflowState/runtimeInputNormalization.mjs'
import { isBacktestRun } from '../evidence/backtestCutoffEnv.mjs'

// Phase 1's REAL evidence, which the run has always written and never declared.
//
// resolvePhaseSpawnOutputFiles answers a different question — "which file does
// each phase-1 agent write its session output to" — and its answer is the four
// `phase1_<family>_output.md` summaries, ~5.6 KB each. Those four were the only
// `out` rows phase1::1 had. Meanwhile the eight rich `context/*.md` artifacts
// the agents actually produce (BCIN-8194's `jira_issue_` alone carries 8 ACs,
// 5 REQs, 10 author test cases and a 12-PR change-surface table) were never
// declared, so the dashboard rendered the summaries and the run read as
// under-evidenced. The annotation said "jira content is sparse"; the evidence
// was not sparse, the DECLARATION was.
//
// NOT added to resolvePhaseSpawnOutputFiles, deliberately: that resolver also
// drives cached-output detection in the max-attempts guardrail and
// archiveFailedRoundOutputs. Widening it would make a phase-1 attempt look
// cached because an evidence artifact survived, which is a different claim.
//
// Every path is per-FAMILY and grounded in the requirement text that orders it
// (promptDrafting/phase1ArtifactRequirements.mjs), because a declared output a
// run was never going to write becomes a permanent missing_declared_artifact
// violation — the exact trap this module's header opens with. A family that was
// not requested writes nothing, so it declares nothing.
const PHASE1_FAMILY_ARTIFACTS = {
  // buildJiraPhase1ArtifactRequirements items 1 and 2.
  jira: (featureId) => [`jira_issue_${featureId}.md`, `jira_related_issues_${featureId}.md`],
  // buildConfluencePhase1ArtifactRequirements items 1 and 2.
  confluence: (featureId) => [`confluence_design_${featureId}.md`, `design_contracts_${featureId}.md`],
  // buildGithubPhase1ArtifactRequirements items 1, 2 and 3. The raw-diff index
  // is required even on an empty search, which is what makes it declarable.
  github: (featureId) => [
    `github_diff_${featureId}.md`,
    join(`github_raw_diff_${featureId}`, 'index.md'),
    `github_traceability_${featureId}.md`,
    // postValidatePhase1 reconcileEvidenceStateArtifacts rewrites this from the
    // github artifact's Evidence-Status marker. Phase 0 creates it; phase 1
    // is the phase that makes it TRUE.
    `evidence_state_${featureId}.json`,
  ],
  // buildFigmaPhase1ArtifactRequirements, both variants — the provisional
  // branch still writes the file, carrying the deferred-evidence sentinel.
  figma: (featureId) => [`figma_metadata_${featureId}.md`],
}

// validateSupportingContextArtifacts in postValidate/postValidatePhase1.mjs
// requires exactly these two whenever supporting issues were requested, so they
// are declared on the same condition it enforces.
const PHASE1_SUPPORTING_ARTIFACTS = (featureId) => [
  `supporting_issue_summary_${featureId}.md`,
  `supporting_issue_relation_map_${featureId}.md`,
]

// The backtest cutoff ledger, written by resolvePhase1Exclusions. Declared on
// the SAME condition it is written — a backtest stamp — for the reason this
// module's header gives: a declared output the run was never going to write is
// a permanent missing_declared_artifact violation, and a normal run writes no
// ledger at all.
//
// It has to be declared, though, because it is the artifact that proves the run
// excluded what it claims to have excluded. Left undeclared it never reaches the
// run-trace dashboard, and the one file distinguishing a clean backtest from a
// leaky one would be missing from the page an operator judges the run on.
const PHASE1_BACKTEST_ARTIFACTS = (featureId) => [
  `backtest_cutoff_${featureId}.json`,
  `backtest_cutoff_${featureId}.md`,
]

export function phase1EvidenceOutputs(featureId, runDir, task) {
  const families = normalizeRequestedSourceFamilies(task?.requested_source_families)
  const perFamily = families.flatMap((family) => PHASE1_FAMILY_ARTIFACTS[family]?.(featureId) ?? [])
  const supporting = normalizeIssueKeys(task?.supporting_issue_keys).length > 0
    ? PHASE1_SUPPORTING_ARTIFACTS(featureId)
    : []
  const backtest = isBacktestRun(task) ? PHASE1_BACKTEST_ARTIFACTS(featureId) : []
  const inventory = [`phase1_key_inventory_${featureId}.json`]
  return [...inventory, ...perFamily, ...supporting, ...backtest].map((name) => join(runDir, 'context', name))
}
