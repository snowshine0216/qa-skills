import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { classifyRunInvalidation } from '../run-context/runInvalidation.mjs'
import { isRunCompleted } from '../run-context/workflowState.mjs'
import { validateExecutionScope } from '../scenario-execution/executionScope.mjs'
import { resolveScopeContinuation } from '../scenario-execution/scopeSegments.mjs'
import { scenarioIdsForExpression } from '../scenario-execution/scopeScenarioIds.mjs'

function refuse(reason, detail) {
  return { ok: false, reason, detail }
}

function presentSha(value) {
  return typeof value === 'string' && value.length > 0
}

function mismatchDetail(recorded, current) {
  return `recorded ${String(recorded).slice(0, 8)} differs from current ${String(current).slice(0, 8)}; use --reuse-plan-from to copy a matching plan`
}

export function envIdentitySha256(identity) {
  return sha256Bytes(canonicalLeanJson(identity?.envs ?? identity ?? null))
}

function continuationCandidates(context) {
  return context.coverageManifest?.execution_units ?? context.candidates ?? []
}

function addedScenarioIdsFor({ previousExpression, unionExpression, scenarios }) {
  const previous = new Set(scenarioIdsForExpression({
    expression: previousExpression, scenarios,
  }) ?? [])
  const union = scenarioIdsForExpression({ expression: unionExpression, scenarios }) ?? []
  return union.filter((id) => !previous.has(id))
}

function earlyRefusals(context) {
  if (context.task == null || context.run == null) {
    return refuse('run_not_found', 'no task.json/run.json in the resolved dir')
  }
  if (context.coverageManifest?.coverage_contract_version === 3) {
    return refuse('unsupported_coverage_contract_version', 'coverage_contract_version 3 cannot be continued')
  }
  if (!isRunCompleted(context.task)) {
    return refuse('run_not_completed', 'run is not completed; use --resume to re-enter an unfinalized run')
  }
  const classification = classifyRunInvalidation({
    run: context.run,
    task: context.task,
    entryNames: context.extraMarkerNames,
    dirName: context.layout?.dirName ?? null,
    underRuns: context.layout?.underRuns === true,
  })
  if (classification.state !== 'active') {
    return refuse(
      'source_invalidated',
      `source run is invalidated and cannot be continued (${classification.source})`,
    )
  }
  return null
}

function identityRefusals(context) {
  const recordedPlan = context.aggregate?.source_plan_sha256
  const currentPlan = context.current?.planSha256
  if (!presentSha(recordedPlan)) {
    return refuse('plan_sha256_unavailable', 'objects_to_create aggregate.source_plan_sha256 is missing')
  }
  if (recordedPlan !== currentPlan) {
    return refuse('plan_sha256_mismatch', mismatchDetail(recordedPlan, currentPlan))
  }
  const recordedEnv = context.recorded?.envIdentity
  const currentEnv = context.current?.envIdentity
  if (recordedEnv == null || currentEnv == null) {
    return refuse('env_build_identity_unavailable', 'env identity is missing; continuation cannot compare envs')
  }
  const recordedHash = envIdentitySha256(recordedEnv)
  const currentHash = envIdentitySha256(currentEnv)
  if (recordedHash !== currentHash) {
    return refuse('env_build_identity_mismatch', mismatchDetail(recordedHash, currentHash))
  }
  return null
}

function scopeRefusals(context, { expression, now }) {
  const scope = context.scope
  if (scope == null) return refuse('execution_scope_missing', 'execution_scope.json is missing')
  const candidates = continuationCandidates(context)
  try {
    validateExecutionScope(scope, { candidates, sourceDigest: null })
  } catch (error) {
    return refuse('execution_scope_invalid', error.message)
  }
  const contentHash = context.coverageManifest?.content_hash ?? null
  if (scope.source_digest != null && contentHash != null && scope.source_digest !== contentHash) {
    return refuse('source_digest_mismatch', `scope.source_digest ${scope.source_digest} does not match content_hash ${contentHash}`)
  }
  const resolved = resolveScopeContinuation({
    existing: scope,
    expression,
    candidates,
    sourceDigest: contentHash ?? scope.source_digest ?? null,
    now,
  })
  if (resolved.ok === false) return resolved
  return {
    ok: true,
    plan: {
      scope: resolved.scope,
      segment: resolved.segment,
      addedIds: resolved.addedIds,
      addedScenarioIds: addedScenarioIdsFor({
        previousExpression: scope.expression,
        unionExpression: resolved.scope.expression,
        scenarios: context.scenarios,
      }),
    },
  }
}

export function decideContinuation(context, { expression, now } = {}) {
  return earlyRefusals(context)
    ?? identityRefusals(context)
    ?? scopeRefusals(context, { expression, now })
}
