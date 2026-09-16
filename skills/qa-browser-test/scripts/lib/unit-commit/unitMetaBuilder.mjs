// Pure: the meta.json document a committed unit leaves behind. Extracted from
// atomicUnitCommit.mjs's commitUnitLocked, where it was an eighteen-key object literal
// carrying three separate `kind === 'object'` ternaries and reachable only through a
// full commit against a real run directory.
import { normalizeTiming } from './normalizeTiming.mjs'
import { unitRelativePaths } from './unitContainer.mjs'

const DEFAULT_AGENT = { object: 'qa-object-creator', scenario: 'qa-scenario-executor' }
const DEFAULT_RUNTIME = 'claude'

/**
 * Pure. `result` is the committed (already validated) result.json; `priorMeta` is the
 * meta.json from a previous commit of the same unit, or null on first commit — it supplies
 * the fallback `started_at` when this result's own timestamps are inverted (see
 * normalizeTiming). `writtenAt` is passed in rather than read from the clock so this stays
 * deterministic.
 *
 * The identity key is `object_name` for an object and `scenario_id` for a scenario; both
 * kinds otherwise share the shape exactly.
 */
export function buildUnitMeta({
  kind, unitId, agentName, agentRuntime, fallbackUsed, attempt,
  result, priorMeta, findings, screenshotsCount, writtenAt, dispatchStartedAt, commitEndedAt,
  admittedCompletedAt, objectStartAt, objectEndAt,
}) {
  const isObject = kind === 'object'
  const { resultPath, usagePath } = unitRelativePaths(kind, unitId)
  const timing = normalizeTiming({
    startedAt: result.started_at ?? null,
    completedAt: result.completed_at ?? null,
    priorStartedAt: priorMeta?.started_at ?? null,
    orchestratorStartedAt: dispatchStartedAt ?? null,
    orchestratorCompletedAt: commitEndedAt ?? null,
    admittedCompletedAt: admittedCompletedAt ?? null,
    objectStartAt: objectStartAt ?? null,
    objectEndAt: objectEndAt ?? null,
  })

  return {
    [isObject ? 'object_name' : 'scenario_id']: unitId,
    agent_name: agentName ?? DEFAULT_AGENT[isObject ? 'object' : 'scenario'],
    agent_runtime: agentRuntime ?? DEFAULT_RUNTIME,
    fallback_used: fallbackUsed,
    attempt,
    started_at: timing.started_at,
    completed_at: timing.completed_at,
    orchestrator_started_at: dispatchStartedAt ?? null,
    orchestrator_completed_at: commitEndedAt ?? null,
    timing_source: timing.timing_source,
    timing_anomaly: timing.timing_anomaly,
    timing_anomaly_detail: timing.timing_anomaly_detail,
    timing_contract_violation: timing.timing_contract_violation,
    findings_before: findings.findingsBefore,
    findings_after: findings.findingsAfter,
    findings_captured: findings.findingsCaptured,
    findings_synced_files: findings.findingsSynced,
    nothing_durable: result.nothing_durable ?? false,
    screenshots_count: screenshotsCount,
    result_path: resultPath,
    usage_path: usagePath,
    written_at: writtenAt,
  }
}
