import { completionRules } from './qa-plan-orchestrator/completionRules.mjs'
import { contextRules } from './qa-plan-orchestrator/contextRules.mjs'
import { draftRules } from './qa-plan-orchestrator/draftRules.mjs'
import { lifecycleRules } from './qa-plan-orchestrator/lifecycleRules.mjs'
import { stages } from './qa-plan-orchestrator/stages.mjs'

export { stages }

export const rules = [
  ...contextRules,
  ...draftRules,
  ...lifecycleRules,
  ...completionRules,
]

export default {
  id: 'qa-plan-orchestrator',
  pathPrefix: 'output/qa-plan-orchestrator/',
  docsRef: {
    path: 'skills/qa-plan-orchestrator/docs/qa-plan-orchestrator-workflow.html',
    // The workflow doc's first-run guide carries its closest date marker.
    asOf: '2026-07-24',
  },
  stages,
  rules,
}
