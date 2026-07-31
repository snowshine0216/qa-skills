import { join } from 'node:path'

/** Pure paths written by Phase 0 after state creation. */
export function resolvePhase0MaterialOutputs(featureId, runDir, task = {}) {
  const contextDir = join(runDir, 'context')
  return [
    ...(task.wiki_knowledge_artifact_written === true
      ? [join(contextDir, `wiki_knowledge_${featureId}.md`)]
      : []),
    join(contextDir, `runtime_setup_${featureId}.json`),
    join(contextDir, `runtime_setup_${featureId}.md`),
    join(contextDir, `request_fulfillment_${featureId}.json`),
    join(contextDir, `request_fulfillment_${featureId}.md`),
    join(contextDir, `evidence_state_${featureId}.json`),
    join(contextDir, `supporting_issue_request_${featureId}.md`),
  ]
}
