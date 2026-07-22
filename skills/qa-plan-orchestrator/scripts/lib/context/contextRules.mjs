// Re-export facade. contextRules.mjs used to hold every context-governance
// rule (approved-source policy, required-reference-fetch completeness,
// runtime-setup contract, spawn-policy contract, evidence-completeness
// contract, request-fulfillment contract, research-integrity contract) as
// one file; it has been split by contract into the modules re-exported
// below, each importing the shared approved-source policy/record readers
// from contextSourcePolicy.mjs (their physical home) rather than through
// this facade. Every existing named export keeps working from this path —
// facade removal is Batch 9.
export {
  normalizeIssueKey,
  APPROVED_SOURCE_RULES,
  normalizeSourceFamily,
  getApprovedSourceRule,
} from './contextSourcePolicy.mjs'

export {
  extractIssueKeysFromText,
  collectRequiredIssueKeys,
  evaluateIssueFetch,
  extractGithubUrlsFromText,
  collectRequiredGithubUrls,
  evaluateGithubFetch,
} from './requiredReferenceFetch.mjs'

export { evaluateRuntimeSetup } from './contextRuntimeSetupContract.mjs'

export { evaluateSpawnPolicy } from './contextSpawnPolicyContract.mjs'

export {
  evaluateSourceArtifactCompleteness,
  evaluateEvidenceCompleteness,
} from './contextEvidenceCompletenessContract.mjs'

export {
  validateRequestFulfillmentManifest,
  validateRequestFulfillmentStatus,
} from './contextRequestFulfillmentContract.mjs'

export {
  validateResearchOrder,
  validateSupportingContextIntegrity,
} from './contextResearchIntegrityContract.mjs'
