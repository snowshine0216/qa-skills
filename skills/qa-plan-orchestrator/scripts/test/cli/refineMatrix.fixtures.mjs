import { join } from 'node:path'
import { withPublishedPlan } from '../../lib/final/publishedPlanRecord.mjs'
import { withCanonicalLayers } from '../fixtures/planTree/withCanonicalLayers.mjs'

export function modernPublishedRefineFixture({ featureId, runDir, plan, now }) {
  const canonicalPlan = withCanonicalLayers(plan.replace(/^- Cat$/m, '- Core Functional Flows'))
  return {
    plan: canonicalPlan,
    task: withPublishedPlan({ feature_id: featureId }, join(runDir, 'qa_plan_final.md'), canonicalPlan, now),
  }
}
