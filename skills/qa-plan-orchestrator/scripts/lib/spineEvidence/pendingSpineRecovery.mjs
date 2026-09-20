import { lstat, readFile, rm, writeFile } from 'node:fs/promises'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { fileExists, readJsonOrFailure, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { runSingleAgent } from '../spawnAgents.mjs'
import { applyApplicabilityDecisionEffects } from './applicabilityDecisionEffect.mjs'
import { findRecoveryGaps, validateRecoveredPair } from './recoveredPairValidation.mjs'
import { archiveRecoveryOutput, recoveryRejectionPath, rejectRecoveryOutput } from './recoveryRejection.mjs'
import { decideSiblingRecovery, recoveryAdvisoryPath } from './recoverySiblingPolicy.mjs'
import { recordSiblingCitationWarning } from './finalizedSpineRepair.mjs'
import { sha256 } from './spineCoverageReceipt.mjs'
import {
  spineCoverageAttemptPath, spineCoverageBindingsAttemptPath,
  stageSpineCoverageAttempt, stageSpineCoverageBindingsAttempt,
} from './spineCoverageAttempt.mjs'

const recoverySpinePath = (runDir, key) => join(runDir, `coverage_spine.recovery-attempt-${key}.json`)
const recoveryBindingsPath = (runDir, key) => join(runDir, 'context', `spine_obligation_bindings.recovery-attempt-${key}.json`)
const recoveryStatePath = (runDir) => join(runDir, 'context', 'spine_pending_recovery_state.json')

function confinedDependencyPath(runDir, path) {
  if (!path || isAbsolute(path)) return null
  const absolute = resolve(runDir, path)
  const rel = relative(resolve(runDir), absolute)
  return rel.startsWith('..') || isAbsolute(rel) ? null : absolute
}

async function restoreRoleFromLineage({ runDir, receipt, role, target }) {
  if (await fileExists(target)) return
  const row = (receipt?.dependencies ?? []).find((entry) => entry.role === role)
  const source = confinedDependencyPath(runDir, row?.path)
  if (!source || source === target) return
  const stat = await lstat(source).catch(() => null)
  if (!stat?.isFile()) return
  const bytes = await readFile(source)
  if (sha256(bytes) !== row.sha256) throw new Error(`SPINE_RECOVERY_LINEAGE_INVALID: ${role} dependency hash mismatch at ${row.path}`)
  JSON.parse(bytes)
  await writeFile(target, bytes)
}

async function loadPair(spinePath, bindingsPath) {
  const [spine, bindings] = await Promise.all([
    readJsonOrFailure(spinePath, null), readJsonOrFailure(bindingsPath, null),
  ])
  return { spine: spine.value, bindings: bindings.value, failures: [spine.failure, bindings.failure].filter(Boolean) }
}

async function exactAttemptDigests(runDir) {
  const optionalHash = async (path) => readFile(path).then(sha256).catch((error) => {
    if (error?.code === 'ENOENT') return null
    throw error
  })
  return {
    spine_sha256: await optionalHash(spineCoverageAttemptPath(runDir)),
    bindings_sha256: await optionalHash(spineCoverageBindingsAttemptPath(runDir)),
  }
}

function recoveryStateMatches(state, digests, authoritySha256) {
  return state?.schema === 'qpo-spine-pending-recovery-state/v1'
    && state.output_spine_sha256 === digests.spine_sha256
    && state.output_bindings_sha256 === digests.bindings_sha256
    && state.authority_sha256 === authoritySha256
}

function recoveryPrompt({ featureId, runDir, spineOutputPath, bindingsOutputPath, context }) {
  return [
    `Recover the paired pending coverage-spine authority for ${featureId}.`,
    `Accepted decisions and exact scope: ${join(runDir, 'clarification', 'decisions.json')}.`,
    `Clarification mapping: ${join(runDir, 'context', 'spine_clarification_coverage.json')}.`,
    `Accepted source ledger: ${join(runDir, 'context', 'spine_source_obligations.json')}.`,
    `Accepted source review: ${join(runDir, 'context', 'spine_source_review.json')}.`,
    `Retained spine attempt when present: ${spineCoverageAttemptPath(runDir)}.`,
    `Retained bindings attempt when present: ${spineCoverageBindingsAttemptPath(runDir)}.`,
    `Recovery context (do not infer beyond it): ${JSON.stringify(context)}.`,
    'Create evidence-backed exact targets for accepted in-scope unresolved obligations. Preserve all other accepted obligation coverage.',
    'Preserve every unrelated retained spine and binding row; do not rebuild from an older cached recovery output.',
    `Write the complete recovered spine to ${spineOutputPath}.`,
    `Write the complete recovered bindings to ${bindingsOutputPath}.`,
  ].join('\n')
}

async function dispatchRecovery(args) {
  const prompt = recoveryPrompt(args)
  return runSingleAgent(`spine-pending-recovery-${args.featureId}`, prompt, args.spineOutputPath, {
    phaseId: 'phase2_5', runDir: args.runDir, agentName: 'qa-spine-resolver',
  })
}

async function materializeRecoveredPair({
  featureId, runDir, context, authoritySha256, recoverResolver, finalizeRecoveredSpine,
}) {
  const key = sha256(JSON.stringify(context)).slice(0, 12)
  const spineOutputPath = recoverySpinePath(runDir, key)
  const bindingsOutputPath = recoveryBindingsPath(runDir, key)
  let pair = await loadPair(spineOutputPath, bindingsOutputPath)
  if (!(pair.spine && pair.bindings)) {
    await Promise.all([archiveRecoveryOutput(spineOutputPath), archiveRecoveryOutput(bindingsOutputPath)])
    const recover = recoverResolver ?? dispatchRecovery
    await recover({ featureId, runDir, spineOutputPath, bindingsOutputPath, context })
    pair = await loadPair(spineOutputPath, bindingsOutputPath)
  }
  if (!(pair.spine && pair.bindings) || pair.failures.length) {
    throw new Error(`SPINE_RECOVERY_OUTPUT_INVALID: expected paired JSON at ${spineOutputPath} and ${bindingsOutputPath}; resume after qa-spine-resolver writes both outputs`)
  }
  const retained = await loadPair(spineCoverageAttemptPath(runDir), spineCoverageBindingsAttemptPath(runDir))
  const checked = await validateRecoveredPair({ candidateSpine: pair.spine, candidateBindings: pair.bindings,
    retainedSpine: retained.spine, retainedBindings: retained.bindings, context, finalizeRecoveredSpine })
  if (!checked.ok) {
    await rejectRecoveryOutput({ runDir, key, failures: checked.failures, pair, spineOutputPath,
      bindingsOutputPath, authoritySha256, context })
    throw new Error(`SPINE_RECOVERY_OUTPUT_REJECTED: ${checked.failures.join('; ')}`)
  }
  const sibling = decideSiblingRecovery({ siblingConsumption: checked.siblingConsumption,
    siblingFeedback: checked.siblingFeedback, rejection: context.prior_recovery_rejection,
    authoritySha256, context })
  if (sibling.action === 'retry-with-feedback') {
    await rejectRecoveryOutput({ runDir, key, kind: 'sibling-citation', failures: [sibling.advisory], pair,
      spineOutputPath, bindingsOutputPath, authoritySha256, context })
    throw new Error(`SPINE_RECOVERY_SIBLING_FEEDBACK: ${sibling.advisory}`)
  }
  const promotedSpine = sibling.action === 'proceed-with-advisory'
    ? recordSiblingCitationWarning(checked.spine) : checked.spine
  if (sibling.advisory) {
    await writeJsonAtomic(recoveryAdvisoryPath(runDir), { schema: 'qpo-spine-pending-recovery-advisory/v1',
      authority_sha256: authoritySha256, messages: [sibling.advisory] })
  } else await rm(recoveryAdvisoryPath(runDir), { force: true })
  await Promise.all([stageSpineCoverageAttempt(runDir, promotedSpine), stageSpineCoverageBindingsAttempt(runDir, checked.bindings)])
  const output = await exactAttemptDigests(runDir)
  await writeJsonAtomic(recoveryStatePath(runDir), {
    schema: 'qpo-spine-pending-recovery-state/v1',
    authority_sha256: authoritySha256,
    output_spine_sha256: output.spine_sha256,
    output_bindings_sha256: output.bindings_sha256,
  })
  await rm(recoveryRejectionPath(runDir), { force: true })
}

async function applyEffectivePair({ runDir, pair, ledger, coverage, decisions }) {
  if (!(pair.spine && pair.bindings)) return pair
  const effective = applyApplicabilityDecisionEffects({
    spine: pair.spine, bindings: pair.bindings, ledger, coverage, decisions,
  })
  await Promise.all([
    stageSpineCoverageAttempt(runDir, effective.spine),
    stageSpineCoverageBindingsAttempt(runDir, effective.bindings),
  ])
  return effective
}

export async function recoverPendingSpineAttempts({ featureId, runDir, receipt, recoverResolver, finalizeRecoveredSpine }) {
  if (receipt?.status !== 'pending_clarification') return
  const spinePath = spineCoverageAttemptPath(runDir)
  const bindingsPath = spineCoverageBindingsAttemptPath(runDir)
  await Promise.all([
    restoreRoleFromLineage({ runDir, receipt, role: 'spine', target: spinePath }),
    restoreRoleFromLineage({ runDir, receipt, role: 'bindings', target: bindingsPath }),
  ])
  const pair = await loadPair(spinePath, bindingsPath)
  const contextDir = join(runDir, 'context')
  const [ledger, coverage, decisions] = await Promise.all([
    readJsonOrFailure(join(contextDir, 'spine_source_obligations.json'), {}),
    readJsonOrFailure(join(contextDir, 'spine_clarification_coverage.json'), { mappings: [] }),
    readJsonOrFailure(join(runDir, 'clarification', 'decisions.json'), {}),
  ])
  const inputFailures = [ledger.failure, coverage.failure, decisions.failure].filter(Boolean)
  if (inputFailures.length) throw new Error(`SPINE_RECOVERY_INPUT_INVALID: ${inputFailures.join('; ')}`)
  const effective = await applyEffectivePair({ runDir, pair, ledger: ledger.value,
    coverage: coverage.value, decisions: decisions.value })
  const exactDigests = await exactAttemptDigests(runDir)
  const authority = {
    accepted_decisions: decisions.value,
    clarification_scope: coverage.value,
    ledger: ledger.value,
  }
  const authoritySha256 = sha256(JSON.stringify(authority))
  const state = await readJsonOrFailure(recoveryStatePath(runDir), null)
  if (state.failure) throw new Error(`SPINE_RECOVERY_STATE_INVALID: ${state.failure}`)
  const gaps = effective.bindings ? findRecoveryGaps({ spine: effective.spine, ledger: ledger.value,
    bindings: effective.bindings, coverage: coverage.value, decisions: decisions.value }) : []
  const missing = [pair.spine ? null : 'spine', pair.bindings ? null : 'bindings'].filter(Boolean)
  const recoveredAuthorityDrifted = state.value && !recoveryStateMatches(state.value, exactDigests, authoritySha256)
  if (missing.length === 0 && gaps.length === 0 && !recoveredAuthorityDrifted) return
  const rejection = await readJsonOrFailure(recoveryRejectionPath(runDir), null)
  if (rejection.failure) throw new Error(`SPINE_RECOVERY_REJECTION_INVALID: ${rejection.failure}`)
  await materializeRecoveredPair({
    featureId, runDir, recoverResolver, authoritySha256, finalizeRecoveredSpine,
    context: {
      missing_attempt_roles: missing,
      accepted_in_scope_gaps: gaps,
      effective_spine_sha256: exactDigests.spine_sha256,
      effective_bindings_sha256: exactDigests.bindings_sha256,
      prior_recovery_drifted: Boolean(recoveredAuthorityDrifted),
      prior_recovery_rejection_sha256: rejection.value ? sha256(JSON.stringify(rejection.value)) : null,
      prior_recovery_rejection: rejection.value,
      ...authority,
    },
  })
}
