import { buildDispatchRequest } from '../../../../../lib/dispatchEnvelope.mjs'

export function buildEditedPlanManifest({ unit, prompt, outputFile, attempt, session, sourceSnapshot, sourceDigest, snapshotDigest, screenshotDir }) {
  const request = {
    ...buildDispatchRequest({
      agentName: 'qa-scenario-executor',
      args: {
        label: `edited-plan-${unit.id}`,
        task: prompt,
        output_file: outputFile,
        output_format: 'json',
      },
      env: {
        QA_BROWSER_PW_SESSION: session,
        QA_BROWSER_SCREENSHOT_DIR: screenshotDir,
        QA_BROWSER_UNIT_ID: unit.id,
      },
      requires_env: [],
    }),
    scenario_id: unit.id,
    generation: attempt,
    execution_mode: 'edited_plan',
  }
  return {
    type: 'edited_plan_execution', execution_mode: 'edited_plan', parallel: false,
    source_snapshot: sourceSnapshot, source_sha256: sourceDigest,
    source_snapshot_sha256: snapshotDigest, requests: [request],
  }
}
