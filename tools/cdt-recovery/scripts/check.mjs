#!/usr/bin/env node
import { fileURLToPath } from 'node:url'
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
import { artifactRoot, defaultReadArtifact, defaultReadBytes, defaultReadJson, defaultReadRepositoryBytes,
  defaultReadText, gateInputDefaults, loadGateInput, readGateFile, readRequirementSource } from './lib/evidence/gateInput.mjs'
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
const defaultWrite = value => process.stdout.write(`${JSON.stringify(value)}\n`)

export const runCheck = async ({
  argv, readJson = defaultReadJson, readText = defaultReadText,
  readArtifact, evidenceRoot,
  repositoryRoot = process.cwd(),
  readRepositoryBytes = path => defaultReadRepositoryBytes(repositoryRoot, path),
  write = defaultWrite,
  collectCurrentInventory = collectRuntimeInventory,
  readRepositoryState = readRuntimeRepository,
  readModelState = readRuntimeModel,
  evaluate = evaluateClosure,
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
  const resolvedArtifactRoot = artifactRoot({ requestedRoot: requestedEvidenceRoot,
    repositoryRoot, receiptPath: input.receiptPath })
  const artifactReader = readArtifact ?? (path => defaultReadArtifact(resolvedArtifactRoot, path))
  const resolvedInstallationReaders = installationReaders ?? createInstallationReaders({ evidenceRoot: resolvedArtifactRoot })
  const sourceRead = await readRequirementSource({ contract, readText, repositoryRoot })
  const sourceOutcome = sourceRead.issues.length > 0
    ? { valid: false, issues: sourceRead.issues }
    : validators.verifyRequirementBaselineSource({ contract, sourceText: sourceRead.sourceText })
  const outcomes = await evaluate({ contract, stage, receipts, sourceOutcome, readArtifact: artifactReader,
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
    acceptedLimitations: outcomes.acceptedLimitations ?? [],
  } })
  write(checked.output)
  return checked
}

export const runGateHook = async ({ argv, run = runCheck,
  readBytes = defaultReadBytes, write = defaultWrite }) => {
  const options = parseGateArguments(argv)
  if (!options) {
    const output = createGateResult({ stageId: null, exitCode: 2,
      issues: [typedIssue(missing('INVALID_INVOCATION', '--stage <N>', argv))] })
    write(output)
    return { exitCode: 2, output }
  }
  const contractPath = options.contract ?? gateInputDefaults.contract
  const receiptPath = options.receipts ?? gateInputDefaults.receipts(options.stage)
  const [contractSource, receiptSource, checked] = await Promise.all([
    readGateFile(readBytes, contractPath), readGateFile(readBytes, receiptPath),
    run({ argv, evidenceRoot: options.evidenceRoot, write: () => {} }),
  ])
  const output = createGateResult({ stageId: options.stage, exitCode: checked.exitCode,
    issues: checked.output.issues, contract: contractSource.value, contractBytes: contractSource.bytes,
    receipt: receiptSource.value, packetValidation: checked.gateContext,
    acceptedLimitations: checked.gateContext?.acceptedLimitations ?? [] })
  write(output)
  return { exitCode: checked.exitCode, output }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const checked = await runGateHook({ argv: process.argv.slice(2) })
  process.exitCode = checked.exitCode
}
