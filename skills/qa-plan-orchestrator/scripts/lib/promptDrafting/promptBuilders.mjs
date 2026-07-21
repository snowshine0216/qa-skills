// Batch-5 decomposition: promptBuilders.mjs was 968 lines with 3 oversized functions
// (buildPhase1ArtifactRequirements 125L, buildPhaseTaskText 73L, buildSinglePhaseReviewAgent
// 61L), all against a 200-line module / 50-line function limit. Every symbol below now lives
// in its own domain leaf under this same directory, organized by agent/phase contract:
//   - phaseReferenceInstructions.mjs -- the phase-keyed "Required references" block
//   - phase1ArtifactRequirements.mjs -- per-source-family phase-1 artifact requirements text
//   - phase1RequestBuilders.mjs -- phase-1 evidence-agent request building
//   - supplementalSpawnRequests.mjs -- supporting-issue + deep-research spawn requests
//   - uxAccessProbePrompt.mjs -- the phase-0.5/refine UX access probe prompt
//   - authoringPromptBlocks.mjs -- phase4a/4b authoring supplementary blocks + duplicate-gate
//     scenario collection
//   - phasePaths.mjs -- phase input/output path resolution + prerequisite gating
//   - phaseTaskPrompt.mjs -- the generic per-phase task-text builder
//   - phaseAgentBuilders.mjs -- the two public per-phase agent-descriptor builders
//   - sourceFamilyPolicy.mjs -- source-family artifact/skill/tool-policy lookups
//
// This file is kept ONLY as a compatibility re-export (per the batch-5 plan) -- nothing may
// newly import through it. Every current consumer (runPhase.mjs, refineUxGate.mjs,
// uxAccessProbe.mjs, and the promptDrafting/phaseDescriptions test suites) has been repointed
// to import each name from its leaf directly.
export { USAGE_REPORTING_INSTRUCTION } from '../../../../../lib/cost-tracker/usageReportingInstruction.mjs'
export { buildPhase1Request, buildPhase1Agents, buildFigmaRecapturePrompt } from './phase1RequestBuilders.mjs'
export { buildSupportingIssueSpawnRequest, buildDeepResearchSpawnRequest } from './supplementalSpawnRequests.mjs'
export { UX_MARKER_SNIPPET, buildUxAccessProbePrompt } from './uxAccessProbePrompt.mjs'
export { buildSingleRequest } from './phaseTaskPrompt.mjs'
export { resolvePhaseSpawnOutputFiles } from './phasePaths.mjs'
export { buildSinglePhaseAgent, buildSinglePhaseReviewAgent } from './phaseAgentBuilders.mjs'
export { getSourceFamilyArtifactPaths, getApprovedSkillForFamily, getDisallowedToolsForFamily } from './sourceFamilyPolicy.mjs'
