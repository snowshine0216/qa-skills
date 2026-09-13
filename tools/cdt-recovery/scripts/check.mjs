#!/usr/bin/env node
import { readFile, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, isAbsolute, relative, resolve } from 'node:path'
import { promisify } from 'node:util'
import { validateContract, verifyRequirementBaselineSource } from './lib/contract/schema.mjs'
import { assessReadiness } from './lib/contract/readiness.mjs'
import { validateModelPolicy } from './lib/contract/modelPolicy.mjs'
import { validateApproval } from './lib/evidence/approval.mjs'
import { adaptBrowserCapture } from './lib/evidence/browserCapture.mjs'
import { evaluateClosure } from './lib/evidence/gateClosure.mjs'
import { validatePacketArtifact, verifyRepositoryBindings } from './lib/evidence/packet.mjs'
import { createGateResult, parseGateArguments } from './lib/evidence/gateResult.mjs'
import { validateOwnershipEvidence, validateReceipts } from './lib/evidence/receipts.mjs'
import { collectCurrentInventory as collectRuntimeInventory, readModelState as readRuntimeModel,
  readRepositoryState as readRuntimeRepository } from './lib/evidence/runtime.mjs'
import { validateTopology } from './lib/git/topology.mjs'
import { createInstallationReaders } from './lib/evidence/installationRuntime.mjs'
const readFileAsync = promisify(readFile)
const defaults = {
  contract: 'docs/plans/customer-defect-trends-recovery/execution-contract.json',
  receipts: stage => `docs/handoffs/evidence/customer-defect-trends-recovery/s${stage}/stage-receipt.json`,
}
const typedIssue = value => ({
  code: value?.code ?? 'UNKNOWN_GATE_ISSUE',
  requirementId: value?.requirementId ?? null,
  evidenceId: value?.evidenceId ?? null,
  expected: value?.expected ?? null,
  actual: value?.actual ?? null,
})
export { parseGateArguments }
const result = (exitCode, stageId, issues) => ({
  exitCode,
  output: {
    status: exitCode === 0 ? 'valid' : 'invalid',
    stageId: stageId ?? null,
    gate: 'stage-evidence',
    issues: issues.map(typedIssue),
  },
})
const missing = (code, expected, actual) => ({
  code, requirementId: null, evidenceId: null, expected, actual,
})
const identityIssue = code => [
  'INVALID_STAGE_BRANCH', 'INVALID_INTEGRATION_TARGET', 'STAGE_TOPOLOGY_MISMATCH',
  'STALE_EVIDENCE_BINDING', 'USER_APPROVAL_REQUIRED', 'APPROVAL_SCOPE_MISMATCH',
  'APPROVAL_PACKET_MISMATCH', 'APPROVAL_STAGE_MISMATCH', 'APPROVAL_EVIDENCE_MISMATCH',
  'OWNERSHIP_MISMATCH',
  'REQUIREMENT_SOURCE_BASELINE_MISMATCH', 'REQUIREMENT_SOURCE_DIGEST_MISMATCH',
  'MISSING_REQUIREMENT_SOURCE', 'INVALID_REQUIREMENT_SOURCE_PATH',
  'REQUESTED_STAGE_MISSING', 'PACKET_BINDING_MISMATCH', 'PACKET_DIGEST_MISMATCH',
  'PLAN_DIGEST_MISMATCH', 'REFERENCE_DIGEST_MISMATCH', 'APPROVAL_PACKET_INVALID',
  'STAGE_BRANCH_MISMATCH', 'ACCEPTED_HEAD_STALE', 'PROTECTED_STAGE_BASE',
  'WRONG_INTEGRATION_TARGET', 'ACCEPTED_TOPOLOGY_STALE', 'EXPECTED_PR_MISSING',
].includes(code)
const validationExit = issues => issues.some(({ code }) => identityIssue(code)) ? 4 : 3
const readPacket = async (readJson, path, code) => {
  try {
    return { value: await readJson(path), issues: [] }
  } catch (error) {
    return { value: null, issues: [missing(code, path, error?.message ?? String(error))] }
  }
}
const defaultReadJson = async path => JSON.parse(await readFileAsync(path, 'utf8'))
const defaultReadText = path => readFileAsync(path, 'utf8')
const defaultReadArtifact = (root, path) => {
  const target = resolve(root, path); const fromRoot = relative(root, target)
  if (fromRoot.startsWith('..') || isAbsolute(fromRoot)) throw new Error('artifact path escapes evidence root')
  return readFileSync(target)
}
const defaultReadRepositoryBytes = (root, path) => readFileSync(resolve(root, path))
const defaultWrite = value => process.stdout.write(`${JSON.stringify(value)}\n`)

const resolveSourcePath = (repositoryRoot, sourcePath) => {
  if (typeof sourcePath !== 'string' || isAbsolute(sourcePath)) {
    return { path: null, issues: [missing('INVALID_REQUIREMENT_SOURCE_PATH', 'repository-relative path', sourcePath)] }
  }
  const path = resolve(repositoryRoot, sourcePath)
  const repositoryRelative = relative(repositoryRoot, path)
  return repositoryRelative.startsWith('..') || isAbsolute(repositoryRelative)
    ? { path: null, issues: [missing('INVALID_REQUIREMENT_SOURCE_PATH', repositoryRoot, path)] }
    : { path, issues: [] }
}

const readRequirementSource = async ({ contract, readText, repositoryRoot }) => {
  const resolved = resolveSourcePath(repositoryRoot, contract.requirementBaseline?.sourcePath)
  if (resolved.issues.length > 0) return { sourceText: null, issues: resolved.issues }
  try {
    return { sourceText: await readText(resolved.path), issues: [] }
  } catch (error) {
    return {
      sourceText: null,
      issues: [missing('MISSING_REQUIREMENT_SOURCE', resolved.path, error?.message ?? String(error))],
    }
  }
}

const loadGateInput = async ({ options, readJson }) => {
  const contractPath = options.contract ?? defaults.contract
  const contractRead = await readPacket(readJson, contractPath, 'MISSING_CONTRACT')
  if (contractRead.issues.length > 0) return { exitCode: 2, issues: contractRead.issues }
  const contract = contractRead.value; const declaredStage = contract?.stages?.[options.stage]
  if (!declaredStage) return { exitCode: 4,
    issues: [missing('REQUESTED_STAGE_MISSING', Object.keys(contract?.stages ?? {}), options.stage)] }
  const receiptPath = options.receipts ?? defaults.receipts(options.stage)
  const receiptRead = await readPacket(readJson, receiptPath, 'MISSING_RECEIPTS')
  return receiptRead.issues.length > 0 ? { exitCode: 2, issues: receiptRead.issues }
    : { exitCode: 0, issues: [], contract, receipts: receiptRead.value,
      receiptPath, stage: { ...declaredStage, id: options.stage } }
}

export const runCheck = async ({
  argv, readJson = defaultReadJson, readText = defaultReadText,
  readArtifact, evidenceRoot,
  repositoryRoot = process.cwd(),
  readRepositoryBytes = path => defaultReadRepositoryBytes(repositoryRoot, path),
  write = defaultWrite,
  collectCurrentInventory = collectRuntimeInventory,
  readRepositoryState = readRuntimeRepository,
  readModelState = readRuntimeModel,
  installationReaders,
  validators = {
    validateContract, verifyRequirementBaselineSource,
    assessReadiness, validateReceipts, validateApproval, validatePacketArtifact,
    verifyRepositoryBindings, validateOwnershipEvidence, validateModelPolicy,
    validateTopology, adaptBrowserCapture,
  },
}) => {
  const options = parseGateArguments(argv)
  if (!options) {
    const invalid = result(2, null, [missing('INVALID_INVOCATION', '--stage <N>', argv)])
    write(invalid.output)
    return invalid
  }
  const input = await loadGateInput({ options, readJson })
  if (input.exitCode !== 0) {
    const invalid = result(input.exitCode, options.stage, input.issues)
    write(invalid.output)
    return invalid
  }
  const { contract, receipts, stage } = input
  const requestedEvidenceRoot = options.evidenceRoot ?? evidenceRoot
  const artifactRoot = requestedEvidenceRoot === undefined
    ? dirname(resolve(repositoryRoot, input.receiptPath)) : resolve(repositoryRoot, requestedEvidenceRoot)
  const artifactReader = readArtifact ?? (path => defaultReadArtifact(artifactRoot, path))
  const resolvedInstallationReaders = installationReaders ?? createInstallationReaders({ evidenceRoot: artifactRoot })
  const sourceRead = await readRequirementSource({ contract, readText, repositoryRoot })
  const sourceOutcome = sourceRead.issues.length > 0
    ? { valid: false, issues: sourceRead.issues }
    : validators.verifyRequirementBaselineSource({ contract, sourceText: sourceRead.sourceText })
  const outcomes = await evaluateClosure({ contract, stage, receipts, sourceOutcome, readArtifact: artifactReader,
    readRepositoryBytes, repositoryRoot, collectCurrentInventory, readRepositoryState, readModelState,
    readText, installationReaders: resolvedInstallationReaders, validators })
  const issues = outcomes.flatMap(outcome => outcome.issues ?? [])
  const checked = result(issues.length === 0 ? 0 : validationExit(issues), options.stage, issues)
  const packet = outcomes[5]; const installation = outcomes.at(-1)
  Object.defineProperty(checked, 'gateContext', { value: {
    packetValid: packet?.valid === true,
    packetDigest: packet?.packetDigest ?? null,
    packet: packet?.valid === true ? packet.packet : null,
    installationValid: installation?.valid === true,
    personalInstallationDigest: installation?.valid === true ? installation.digest : null,
  } })
  write(checked.output)
  return checked
}

const readGateFile = async (readBytes, path) => {
  try {
    const bytes = await readBytes(path)
    return { bytes, value: JSON.parse(Buffer.from(bytes).toString('utf8')) }
  } catch { return { bytes: null, value: null } }
}

export const runGateHook = async ({ argv, run = runCheck,
  readBytes = path => readFileAsync(path), write = defaultWrite }) => {
  const options = parseGateArguments(argv)
  if (!options) {
    const output = createGateResult({ stageId: null, exitCode: 2,
      issues: [typedIssue(missing('INVALID_INVOCATION', '--stage <N>', argv))] })
    write(output)
    return { exitCode: 2, output }
  }
  const contractPath = options.contract ?? defaults.contract
  const receiptPath = options.receipts ?? defaults.receipts(options.stage)
  const [contractSource, receiptSource, checked] = await Promise.all([
    readGateFile(readBytes, contractPath), readGateFile(readBytes, receiptPath),
    run({ argv, evidenceRoot: options.evidenceRoot, write: () => {} }),
  ])
  const output = createGateResult({ stageId: options.stage, exitCode: checked.exitCode,
    issues: checked.output.issues, contract: contractSource.value, contractBytes: contractSource.bytes,
    receipt: receiptSource.value, packetValidation: checked.gateContext })
  write(output)
  return { exitCode: checked.exitCode, output }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const checked = await runGateHook({ argv: process.argv.slice(2) })
  process.exitCode = checked.exitCode
}
