import { readFile, readFileSync } from 'node:fs'
import { dirname, isAbsolute, relative, resolve } from 'node:path'
import { promisify } from 'node:util'

const readFileAsync = promisify(readFile)
export const gateInputDefaults = {
  contract: 'docs/plans/customer-defect-trends-recovery/execution-contract.json',
  receipts: stage => `docs/handoffs/evidence/customer-defect-trends-recovery/s${stage}/stage-receipt.json`,
}
const missing = (code, expected, actual) => ({
  code, requirementId: null, evidenceId: null, expected, actual,
})
const readPacket = async (readJson, path, code) => {
  try { return { value: await readJson(path), issues: [] } } catch (error) {
    return { value: null, issues: [missing(code, path, error?.message ?? String(error))] }
  }
}

export const defaultReadJson = async path => JSON.parse(await readFileAsync(path, 'utf8'))
export const defaultReadText = path => readFileAsync(path, 'utf8')
export const defaultReadArtifact = (root, path) => {
  const target = resolve(root, path); const fromRoot = relative(root, target)
  if (fromRoot.startsWith('..') || isAbsolute(fromRoot)) throw new Error('artifact path escapes evidence root')
  return readFileSync(target)
}
export const defaultReadRepositoryBytes = (root, path) => readFileSync(resolve(root, path))
export const defaultReadBytes = path => readFileAsync(path)
export const artifactRoot = ({ requestedRoot, repositoryRoot, receiptPath }) => requestedRoot === undefined
  ? dirname(resolve(repositoryRoot, receiptPath)) : resolve(repositoryRoot, requestedRoot)

const resolveSourcePath = (repositoryRoot, sourcePath) => {
  if (typeof sourcePath !== 'string' || isAbsolute(sourcePath)) {
    return { path: null, issues: [missing('INVALID_REQUIREMENT_SOURCE_PATH', 'repository-relative path', sourcePath)] }
  }
  const path = resolve(repositoryRoot, sourcePath); const repositoryRelative = relative(repositoryRoot, path)
  return repositoryRelative.startsWith('..') || isAbsolute(repositoryRelative)
    ? { path: null, issues: [missing('INVALID_REQUIREMENT_SOURCE_PATH', repositoryRoot, path)] }
    : { path, issues: [] }
}

export const readRequirementSource = async ({ contract, readText, repositoryRoot }) => {
  const resolved = resolveSourcePath(repositoryRoot, contract.requirementBaseline?.sourcePath)
  if (resolved.issues.length > 0) return { sourceText: null, issues: resolved.issues }
  try { return { sourceText: await readText(resolved.path), issues: [] } } catch (error) {
    return { sourceText: null,
      issues: [missing('MISSING_REQUIREMENT_SOURCE', resolved.path, error?.message ?? String(error))] }
  }
}

export const loadGateInput = async ({ options, readJson }) => {
  const contractPath = options.contract ?? gateInputDefaults.contract
  const contractRead = await readPacket(readJson, contractPath, 'MISSING_CONTRACT')
  if (contractRead.issues.length > 0) return { exitCode: 2, issues: contractRead.issues }
  const contract = contractRead.value; const declaredStage = contract?.stages?.[options.stage]
  if (!declaredStage) return { exitCode: 4,
    issues: [missing('REQUESTED_STAGE_MISSING', Object.keys(contract?.stages ?? {}), options.stage)] }
  const receiptPath = options.receipts ?? gateInputDefaults.receipts(options.stage)
  const receiptRead = await readPacket(readJson, receiptPath, 'MISSING_RECEIPTS')
  return receiptRead.issues.length > 0 ? { exitCode: 2, issues: receiptRead.issues }
    : { exitCode: 0, issues: [], contract, receipts: receiptRead.value,
      receiptPath, stage: { ...declaredStage, id: options.stage } }
}

export const readGateFile = async (readBytes, path) => {
  try {
    const bytes = await readBytes(path)
    return { bytes, value: JSON.parse(Buffer.from(bytes).toString('utf8')) }
  } catch { return { bytes: null, value: null } }
}
