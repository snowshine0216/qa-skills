import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileExists, readJsonOrFailure } from '../../../../../lib/json-io.mjs'
import { approvedPathAllowlist, requiredExistingPaths } from './approvedPaths.mjs'
import { authorCoverageReceiptPath, authorReceiptPath } from './artifactPaths.mjs'

export const listed = (value) => Array.isArray(value) ? value : []

export function changedAuthorPaths(diffText) {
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

export async function readAuthorReceipt(runDir) {
  const path = authorReceiptPath(runDir)
  if (!await fileExists(path)) return { exists: false, value: null }
  const { value, failure } = await readJsonOrFailure(path)
  return { exists: true, value: failure ? null : value }
}

async function existingOf(worktreePath, paths) {
  const found = await Promise.all(paths.map(async (relative) => {
    if (!relative) return null
    return await fileExists(join(worktreePath, relative)) ? relative : null
  }))
  return found.filter(Boolean)
}

async function textsOf(worktreePath, paths) {
  const entries = await Promise.all(unique(paths).map(async (relative) => {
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
  return failure ? null : value
}

export async function gatherAuthorInput(fields) {
  const { runDir, worktreePath, contract, changedPaths, checksOk, branch } = fields
  const receipt = await readAuthorReceipt(runDir)
  return {
    receipt,
    evaluationInput: {
      receipt: receipt.value,
      coverageReceipt: await readCoverageReceipt(runDir),
      existingPaths: await existingOf(worktreePath, requiredExistingPaths(contract)),
      fileTexts: await textsOf(worktreePath, textPaths(contract)),
      changedPaths,
      branch,
      contract,
      checksOk,
    },
  }
}
