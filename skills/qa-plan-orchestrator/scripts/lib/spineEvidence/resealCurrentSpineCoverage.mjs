import { readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileExists, readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { resolveDecisionContext } from '../featureRouting/decisionContext.mjs'
import { resolveRefineSpine } from '../refine/resolveRefineSpine.mjs'
import { loadState } from '../workflowState/runStateIO.mjs'
import { prepareSpineCoverageReceipt } from './prepareSpineCoverageReceipt.mjs'
import {
  loadSpineCoverageAttempt, promoteSpineCoverageAttempt, redispatchSpineCoverageAttempt,
  spineCoverageBindingsAttemptPath, stageSpineCoverageAttempt, stageSpineCoverageBindingsAttempt,
  spineCoverageAttemptPath,
} from './spineCoverageAttempt.mjs'
import { applyApplicabilityDecisionEffects } from './applicabilityDecisionEffect.mjs'
import { recoverPendingSpineAttempts } from './pendingSpineRecovery.mjs'
import { finalizeRecoveredSpineCandidate } from './finalizeRecoveredSpineCandidate.mjs'
import { recoveryAdvisoryPath } from './recoverySiblingPolicy.mjs'

async function applyPendingDecisionEffects(runDir) {
  const context = join(runDir, 'context')
  const [spine, bindings, ledger, coverage, decisions] = await Promise.all([
    readJson(spineCoverageAttemptPath(runDir)), readJson(spineCoverageBindingsAttemptPath(runDir)),
    readJson(join(context, 'spine_source_obligations.json')), readJson(join(context, 'spine_clarification_coverage.json'), { mappings: [] }),
    readJson(join(runDir, 'clarification', 'decisions.json'), {}),
  ])
  const next = applyApplicabilityDecisionEffects({ spine, bindings, ledger, coverage, decisions })
  await Promise.all([writeJsonAtomic(spineCoverageAttemptPath(runDir), next.spine),
    writeJsonAtomic(spineCoverageBindingsAttemptPath(runDir), next.bindings)])
}

async function withRecoveryAdvisories(runDir, receipt) {
  const advisory = await readJson(recoveryAdvisoryPath(runDir), null)
  return advisory?.messages?.length ? { ...receipt, recovery_advisories: advisory.messages } : receipt
}

async function promoteFreshPendingAuthority({ featureId, runDir, current, redispatchResolver, beforeReview }) {
  const spinePath = join(runDir, 'coverage_spine.json')
  const hasPendingAttempts = current?.status === 'pending_clarification'
    && await fileExists(spineCoverageAttemptPath(runDir))
    && await fileExists(spineCoverageBindingsAttemptPath(runDir))
  if (!hasPendingAttempts) return null
  await applyPendingDecisionEffects(runDir)
  let receipt = await prepareSpineCoverageReceipt({
    featureId, runDir, spinePath: spineCoverageAttemptPath(runDir), receiptSpinePath: spinePath,
    bindingsPath: spineCoverageBindingsAttemptPath(runDir),
    receiptBindingsPath: join(runDir, 'context', 'spine_obligation_bindings.json'),
    redispatchResolver, beforeReview,
  })
  if (receipt.status !== 'accepted') {
    throw new Error(`SPINE_COVERAGE_STALE: unresolved obligations remain: ${receipt.unresolved_obligation_ids.join(', ')}`)
  }
  receipt = await withRecoveryAdvisories(runDir, receipt)
  await promoteSpineCoverageAttempt(runDir)
  await writeJsonAtomic(join(runDir, 'context', 'spine_coverage_receipt.json'), receipt)
  return receipt
}

async function prepareAttempt({ featureId, runDir, env, current }) {
  const existing = await loadSpineCoverageAttempt(runDir)
  const existingBindings = await readJson(spineCoverageBindingsAttemptPath(runDir), null)
  if (existing && !existingBindings) {
    const canonical = await readJson(join(runDir, 'context', 'spine_obligation_bindings.json'), null)
    if (canonical) await stageSpineCoverageBindingsAttempt(runDir, canonical)
  }
  if (existing && await fileExists(spineCoverageBindingsAttemptPath(runDir)) && current?.status !== 'pending_clarification') {
    return join(runDir, 'coverage_spine.review-attempt.json')
  }
  const spinePath = join(runDir, 'coverage_spine.json')
  const priorBytes = await readFile(spinePath).catch((error) => error?.code === 'ENOENT' ? null : Promise.reject(error))
  let candidate
  try {
    if (current?.status === 'pending_clarification') {
      if (existing) await writeFile(spinePath, `${JSON.stringify(existing, null, 2)}\n`)
      const state = await loadState(featureId, runDir)
      const decisionContext = await resolveDecisionContext({ featureId, task: state.task, env, allowTaskSelfHeal: false })
      if (!decisionContext.ok) throw new Error(decisionContext.haltText)
      await resolveRefineSpine(featureId, runDir, decisionContext)
    }
    candidate = await readJson(spinePath)
  } finally {
    if (priorBytes) await writeFile(spinePath, priorBytes)
    else await rm(spinePath, { force: true })
  }
  const attemptPath = await stageSpineCoverageAttempt(runDir, candidate)
  const bindingAttemptPath = spineCoverageBindingsAttemptPath(runDir)
  const attemptBindings = await readJson(bindingAttemptPath, null)
  if (!attemptBindings) {
    await stageSpineCoverageBindingsAttempt(runDir, await readJson(join(runDir, 'context', 'spine_obligation_bindings.json')))
  }
  return attemptPath
}

export async function resealCurrentSpineCoverage({
  featureId, runDir, env = process.env, redispatchResolver, beforeReview, recoverResolver,
  finalizeRecoveredSpineFn = finalizeRecoveredSpineCandidate,
}) {
  const state = await loadState(featureId, runDir)
  if (state.task.spine_coverage_contract_version !== 1) return null
  const current = await readJson(join(runDir, 'context', 'spine_coverage_receipt.json'), null)
  const redispatch = redispatchResolver ?? (({ reviewPath }) => (
    redispatchSpineCoverageAttempt({ featureId, runDir, reviewPath })
  ))
  await recoverPendingSpineAttempts({
    featureId, runDir, receipt: current, recoverResolver,
    finalizeRecoveredSpine: (candidate) => finalizeRecoveredSpineFn({ featureId, runDir, env, ...candidate }),
  })
  const direct = await promoteFreshPendingAuthority({ featureId, runDir, current, redispatchResolver: redispatch, beforeReview })
  if (direct) return direct
  const spinePath = join(runDir, 'coverage_spine.json')
  const attemptPath = await prepareAttempt({ featureId, runDir, env, current })
  await applyPendingDecisionEffects(runDir)
  let receipt = await prepareSpineCoverageReceipt({
    featureId, runDir, spinePath: attemptPath, receiptSpinePath: spinePath,
    bindingsPath: spineCoverageBindingsAttemptPath(runDir),
    receiptBindingsPath: join(runDir, 'context', 'spine_obligation_bindings.json'),
    redispatchResolver: redispatch, beforeReview,
  })
  if (receipt.status !== 'accepted') throw new Error(`SPINE_COVERAGE_STALE: unresolved obligations remain: ${receipt.unresolved_obligation_ids.join(', ')}`)
  receipt = await withRecoveryAdvisories(runDir, receipt)
  await promoteSpineCoverageAttempt(runDir)
  await writeJsonAtomic(join(runDir, 'context', 'spine_coverage_receipt.json'), receipt)
  return receipt
}
