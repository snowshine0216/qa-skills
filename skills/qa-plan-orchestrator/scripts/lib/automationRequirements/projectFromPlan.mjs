import { clarificationDigest } from '../clarification/closure.mjs'
import { executionScenariosFromPlan } from '../execution/executionPlanProjection.mjs'
import { PLATFORM_ROUTES } from '../execution/platformRoutes.mjs'
import { AUTOMATION_REQUIREMENTS_VERSION, planSha256 } from './schema.mjs'
import { requirementFromScenario } from './requirementFromScenario.mjs'

export function projectFromPlanWithRegistry(args = {}, platformRoutes = PLATFORM_ROUTES) {
  const scenarios = executionScenariosFromPlan(args.planText)
  return {
    version: AUTOMATION_REQUIREMENTS_VERSION,
    feature_id: args.featureId,
    plan_sha256: planSha256(args.planText),
    clarification_sha256: args.clarification_sha256 ?? clarificationDigest([]),
    requirements: scenarios.map((scenario) => requirementFromScenario(scenario, {
      featureId: args.featureId,
      platformRoutes,
      escalations: args.escalations,
      coverings: args.coverings,
    })),
  }
}

export function projectFromPlan(args = {}) {
  return projectFromPlanWithRegistry(args, args.platformRoutes ?? PLATFORM_ROUTES)
}
