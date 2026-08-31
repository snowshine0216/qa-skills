// I/O: contract-driven author close gate. Marker strings are not part of it.
import { execFileSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileExists, readJson, readJsonOrFailure } from '../../../../../lib/json-io.mjs'
import { contractPath } from '../contract/paths.mjs'
import { requiredExistingPaths, approvedPathAllowlist } from './approvedPaths.mjs'
import { authorCoverageReceiptPath, authorReceiptPath } from './artifactPaths.mjs'
import { applyAuthorHelpers } from './applyAuthorHelpers.mjs'
import { ensureWorktree } from './ensureWorktree.mjs'
import { evaluateAuthorCompletion } from './evaluateAuthorCompletion.mjs'
import { persistAuthorValidation } from './persistAuthorValidation.mjs'
import { writeAuthorDiff } from './writeAuthorDiff.mjs'

const GIT_TIMEOUT_MS = 4000

function git(cwd, args, timeout = GIT_TIMEOUT_MS) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', timeout }).trim()
}

function listed(value) {
  return Array.isArray(value) ? value : []
}

function mergeHelperEvaluation(evaluation, helperErrors) {
  const extra = listed(helperErrors)
  if (extra.length === 0) return evaluation
  return { ok: false, errors: [...extra, ...listed(evaluation?.errors)] }
}

function changedNames(diffText) {
  return String(diffText ?? '').split('\n').map((line) => line.trim()).filter(Boolean)
}

function unique(values) {
  return [...new Set(values.filter((value) => String(value ?? '').trim() !== ''))]
}

function textPaths(contract) {
  return unique([
    contract.config_path,
    ...listed(contract.spec_paths),
    ...listed(contract.selected_cases).map((item) => item?.spec_path),
    ...approvedPathAllowlist(contract),
  ])
}

async function loadContract(runDir) {
  const contract = await readJson(contractPath(runDir), null)
  if (contract == null) throw new Error('automation contract is required')
  return contract
}

async function readReceipt(runDir) {
  const path = authorReceiptPath(runDir)
  if (!await fileExists(path)) return { exists: false, value: null }
  const { value, failure } = await readJsonOrFailure(path)
  if (failure) return { exists: true, value: null }
  return { exists: true, value }
}

async function existingOf(worktreePath, paths) {
  const found = await Promise.all(paths.map(async (relative) => {
    if (!relative) return null
    return await fileExists(join(worktreePath, relative)) ? relative : null
  }))
  return found.filter(Boolean)
}

async function textsOf(worktreePath, paths) {
  const unique = [...new Set(paths.filter(Boolean))]
  const entries = await Promise.all(unique.map(async (relative) => {
    const full = join(worktreePath, relative)
    if (!await fileExists(full)) return null
    return [relative, await readFile(full, 'utf8')]
  }))
  return Object.fromEntries(entries.filter(Boolean))
}

async function readCoverageReceipt(runDir) {
  const path = authorCoverageReceiptPath(runDir)
  if (!await fileExists(path)) return null
  const { value, failure } = await readJsonOrFailure(path)
  if (failure) return null
  return value
}

async function gatherInput({ runDir, worktreePath, contract, changedPaths, checksOk }) {
  const receipt = await readReceipt(runDir)
  return {
    receipt,
    evaluationInput: {
      receipt: receipt.value,
      coverageReceipt: await readCoverageReceipt(runDir),
      existingPaths: await existingOf(worktreePath, requiredExistingPaths(contract)),
      fileTexts: await textsOf(worktreePath, textPaths(contract)),
      changedPaths,
      branch: git(worktreePath, ['branch', '--show-current']),
      contract,
      checksOk,
    },
  }
}

export async function confirmAuthor({ runDir, env, checksOk = true } = {}) {
  const contract = await loadContract(runDir)
  const { worktreePath } = ensureWorktree({
    env,
    branch: contract.head,
    base: contract.base,
  })
  const helpers = await applyAuthorHelpers({ worktreePath, runDir, contract })
  const helperErrors = listed(helpers.binding?.errors)
  const diff = await writeAuthorDiff({ worktreePath, runDir, base: contract.base })
  const changedPaths = changedNames(diff.text)
  const gathered = await gatherInput({
    runDir,
    worktreePath,
    contract,
    changedPaths,
    checksOk,
  })
  const evaluation = mergeHelperEvaluation(
    evaluateAuthorCompletion(gathered.evaluationInput),
    helperErrors,
  )
  await persistAuthorValidation({
    runDir,
    evaluation,
    changedPaths,
    allowlist: approvedPathAllowlist(contract),
  })
  return {
    worktreePath,
    evaluation,
    receiptMissing: !gathered.receipt.exists,
    helperErrors,
  }
}
