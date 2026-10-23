import { writeQaRunSpecs } from './writeQaRunSpecs.mjs'
// I/O: contract-driven author close gate. Marker strings are not part of it.
import { execFileSync } from 'node:child_process'
import { readJson } from '../../../../../lib/json-io.mjs'
import { ensureReusePreedit } from '../../../../../lib/wdio/reuse/reuseAuthorization.mjs'
import { contractDigest, contractPath } from '../contract/paths.mjs'
import { verifyCurrentPolicy } from '../policy/currentPolicy.mjs'
import { approvedPathAllowlist } from './approvedPaths.mjs'
import {
  changedAuthorPaths,
  gatherAuthorInput,
  listed,
  readAuthorReceipt,
} from './authorInput.mjs'
import { applyAuthorHelpers } from './applyAuthorHelpers.mjs'
import { ensureWorktree } from './ensureWorktree.mjs'
import { evaluateAuthorCompletion } from './evaluateAuthorCompletion.mjs'
import { persistAuthorValidation } from './persistAuthorValidation.mjs'
import { writeAuthorDiff } from './writeAuthorDiff.mjs'

function gitBranch(cwd) {
  return execFileSync(
    'git', ['branch', '--show-current'],
    { cwd, encoding: 'utf8', timeout: 4000 },
  ).trim()
}

function mergeHelperEvaluation(evaluation, helperErrors) {
  const extra = listed(helperErrors)
  return extra.length === 0
    ? evaluation
    : { ok: false, errors: [...extra, ...listed(evaluation?.errors)] }
}

async function loadContract(runDir) {
  const contract = await readJson(contractPath(runDir), null)
  if (contract == null) throw new Error('automation contract is required')
  return contract
}

function policyDecision(policy, allowRepair) {
  if (!allowRepair) return { ok: policy.ok, errors: policy.errors }
  return {
    ok: policy.preEditOk ?? policy.ok,
    errors: policy.preEditErrors ?? policy.errors,
  }
}

async function rejectPolicy(fields) {
  const { runDir, contract, changedPaths, errors, worktreePath, policy } = fields
  const evaluation = { ok: false, errors }
  await persistAuthorValidation({
    runDir, evaluation, changedPaths,
    allowlist: approvedPathAllowlist(contract), policy,
  })
  return {
    worktreePath,
    evaluation,
    receiptMissing: true,
    helperErrors: [],
    authorizationErrors: errors,
  }
}

async function preflight(fields) {
  const { runDir, worktreePath, contract, task, policyFn } = fields
  const diff = await writeAuthorDiff({ worktreePath, runDir, base: contract.base })
  const changedPaths = changedAuthorPaths(diff.text)
  const receipt = await readAuthorReceipt(runDir)
  const reuse = await ensureReusePreedit({
    runDir, contract, contractDigest: contractDigest(contract), task,
    worktreePath, changedPaths,
  })
  if (!reuse.ok) return { ok: false, errors: reuse.errors, changedPaths }
  const policy = await policyFn({
    worktreePath, runDir, contract, task, changedPaths,
    allowMissingSpecs: !receipt.exists,
  })
  const decision = policyDecision(policy, !receipt.exists)
  return { ...decision, changedPaths, policy, receipt }
}

async function postHelperPolicy(fields) {
  const { worktreePath, runDir, contract, task, policyFn, allowMissingSpecs } = fields
  const diff = await writeAuthorDiff({ worktreePath, runDir, base: contract.base })
  const changedPaths = changedAuthorPaths(diff.text)
  const policy = await policyFn({
    worktreePath, runDir, contract, task, changedPaths, allowMissingSpecs,
  })
  return {
    changedPaths,
    policy,
    decision: policyDecision(policy, allowMissingSpecs),
  }
}

async function evaluateAfterHelpers(fields) {
  const { runDir, worktreePath, contract, checksOk, changedPaths, helperErrors } = fields
  const gathered = await gatherAuthorInput({
    runDir, worktreePath, contract, changedPaths,
    checksOk, branch: gitBranch(worktreePath),
  })
  const evaluation = mergeHelperEvaluation(
    evaluateAuthorCompletion(gathered.evaluationInput), helperErrors,
  )
  return { gathered, evaluation }
}

export async function confirmAuthor(options = {}) {
  const { runDir, env, task = {}, checksOk = true } = options
  const policyFn = options.policyFn ?? verifyCurrentPolicy
  const contract = await loadContract(runDir)
  const { worktreePath } = ensureWorktree({ env, branch: contract.head, base: contract.base })
  const before = await preflight({ runDir, worktreePath, contract, task, policyFn })
  if (!before.ok) {
    return rejectPolicy({
      runDir, contract, changedPaths: before.changedPaths,
      errors: before.errors, worktreePath, policy: before.policy,
    })
  }
  const helpers = await applyAuthorHelpers({ worktreePath, runDir, contract })
  const after = await postHelperPolicy({
    worktreePath, runDir, contract, task, policyFn,
    allowMissingSpecs: !before.receipt.exists,
  })
  if (!after.decision.ok) {
    return rejectPolicy({
      runDir, contract, changedPaths: after.changedPaths,
      errors: after.decision.errors, worktreePath, policy: after.policy,
    })
  }
  const helperErrors = listed(helpers.binding?.errors)
  const checked = await evaluateAfterHelpers({
    runDir, worktreePath, contract, checksOk,
    changedPaths: after.changedPaths, helperErrors,
  })
  const evaluation = await writeQaRunSpecs({
    runDir, task, contract, evaluation: checked.evaluation,
  })
  await persistAuthorValidation({
    runDir, evaluation, changedPaths: after.changedPaths,
    allowlist: approvedPathAllowlist(contract), policy: after.policy,
  })
  return {
    worktreePath,
    evaluation,
    receiptMissing: !checked.gathered.receipt.exists,
    helperErrors,
    authorizationErrors: [],
    policy: after.policy,
  }
}
