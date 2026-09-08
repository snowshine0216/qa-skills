import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export function writePlannerRun(plannerRoot, featureKey, runId, {
  plan,
  startedAt,
  finalizedAt = null,
}) {
  const runDir = join(plannerRoot, featureKey, 'runs', runId)
  mkdirSync(runDir, { recursive: true })
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({
    run_key: featureKey,
    started_at: startedAt,
    finalized_at: finalizedAt,
  }))
  writeFileSync(join(runDir, 'qa_plan_final.md'), plan)
  return runDir
}

export function writeFlatPlan(plannerRoot, featureKey, plan) {
  const dir = join(plannerRoot, featureKey)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'qa_plan_final.md'), plan)
  return join(dir, 'qa_plan_final.md')
}
