import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileExists } from '../../../../../lib/json-io.mjs'

const transactionDir = (runDir) => join(runDir, '.staging', 'refine-authority-transaction')
const transactionPaths = (runDir) => {
  const root = transactionDir(runDir)
  return {
    root,
    active: join(root, 'active.json'),
    spine: join(root, 'prior_coverage_spine.json'),
    bindings: join(root, 'prior_spine_obligation_bindings.json'),
    receipt: join(root, 'prior_spine_coverage_receipt.json'),
  }
}

export async function beginRefineAuthorityTransaction(runDir, transaction) {
  const paths = transactionPaths(runDir)
  if (await fileExists(paths.active)) return
  await rm(paths.root, { recursive: true, force: true })
  await mkdir(paths.root, { recursive: true })
  await Promise.all([
    writeFile(paths.spine, transaction.priorAuthority.spineBytes),
    writeFile(paths.bindings, transaction.priorAuthority.bindingsBytes),
    writeFile(paths.receipt, transaction.priorReceipt),
  ])
  await writeFile(paths.active, '{}\n')
}

export async function rollbackRefineAuthorityTransaction(runDir) {
  const paths = transactionPaths(runDir)
  if (!(await fileExists(paths.active))) return false
  const [spine, bindings, receipt] = await Promise.all([
    readFile(paths.spine), readFile(paths.bindings), readFile(paths.receipt),
  ])
  await Promise.all([
    writeFile(join(runDir, 'coverage_spine.json'), spine),
    writeFile(join(runDir, 'context', 'spine_obligation_bindings.json'), bindings),
    writeFile(join(runDir, 'context', 'spine_coverage_receipt.json'), receipt),
  ])
  await rm(paths.root, { recursive: true, force: true })
  return true
}

export async function completeRefineAuthorityTransaction(runDir) {
  await rm(transactionDir(runDir), { recursive: true, force: true })
}
