import { createHash } from 'node:crypto'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import {
  ATTEMPT_KINDS,
  CASE_KEYS,
  validateCaseProofSearchConfig,
} from './caseProofSearchConfig.mjs'

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
const json = (value) => `${JSON.stringify(value, null, 2)}\n`

async function filesBelow(root) {
  const entries = await readdir(root, { withFileTypes: true })
  const children = await Promise.all(entries.map(async (entry) => {
    const path = resolve(root, entry.name)
    if (entry.isSymbolicLink()) return []
    if (entry.isDirectory()) return filesBelow(path)
    return entry.isFile() ? [path] : []
  }))
  return children.flat()
}

async function allowlistedFiles(manifest) {
  const groups = await Promise.all(manifest.allowedRoots.map(async (root) => (
    Array.isArray(root.files)
      ? { directory: false, files: root.files.map((file) => resolve(root.root, file)) }
      : { directory: true, files: await filesBelow(root.root) }
  )))
  const directoryCount = groups.filter((group) => group.directory)
    .reduce((sum, group) => sum + group.files.length, 0)
  return {
    files: groups.flatMap((group) => group.files).toSorted(),
    directoryCount,
  }
}

function driftIssues(manifest, inventory) {
  const proposed = manifest.fileCountAtProposal?.directoryRoots
  return [
    ...(inventory.files.length > manifest.budget.maxFiles
      ? [{ code: 'MAX_FILES_EXCEEDED', expected: manifest.budget.maxFiles, actual: inventory.files.length }]
      : []),
    ...(Number.isInteger(proposed) && proposed !== inventory.directoryCount
      ? [{ code: 'ALLOWLIST_DIRECTORY_DRIFT', expected: proposed, actual: inventory.directoryCount }]
      : []),
  ]
}

async function captureReceipts({ files, reader, budget, startedAt, now }) {
  const allowed = new Set(files)
  const step = async (state, path) => {
    if (!allowed.has(path)) throw new Error(`path-not-allowlisted:${path}`)
    if (now() - startedAt > budget.elapsedMsCeiling) throw new Error('elapsed-budget-exceeded')
    const bytes = await reader(path)
    const nextBytes = state.bytes + bytes.length
    if (nextBytes > budget.maxBytes) throw new Error('byte-budget-exceeded')
    const text = Buffer.from(bytes).toString('utf8')
    return {
      bytes: nextBytes,
      receipts: [...state.receipts, {
        receiptId: `sha256:${sha256(bytes)}`,
        path,
        sha256: sha256(bytes),
        bytes: bytes.length,
        caseKeys: CASE_KEYS.filter((key) => text.includes(key)),
      }],
      bodies: [...state.bodies, { path, text }],
    }
  }
  let state = { bytes: 0, receipts: [], bodies: [] }
  for (const path of files) state = await step(state, path)
  return state
}

function evidenceFor(bodies, caseKey) {
  return bodies.filter((row) => row.text.includes(caseKey))
}

function dispositionFor(caseKey, attemptKind, evidence) {
  const text = evidence.map((row) => row.text).join('\n').toLowerCase()
  const matched = attemptKind === 'hypothesis eligibility'
    ? /hypothesis|eligib/.test(text)
    : attemptKind === 'case proof search'
      ? /cda.?receipt|discriminating|reproduction/.test(text)
      : /action|proposed|approved|implemented/.test(text)
  return {
    caseKey,
    attemptKind,
    disposition: matched ? 'captured-partial' : 'unavailable-after-search',
    receiptIds: evidence.map((row) => row.path),
    searchedScope: evidence.map((row) => row.path),
    acceptedLimitationRef: null,
    reason: matched ? null : 'no-matching-retained-evidence',
  }
}

function dispositionsOf(bodies) {
  return CASE_KEYS.flatMap((caseKey) => {
    const evidence = evidenceFor(bodies, caseKey)
    return ATTEMPT_KINDS.map((attemptKind) => dispositionFor(caseKey, attemptKind, evidence))
  })
}

async function writePlan(outputRoot, manifest, dryRun) {
  await mkdir(outputRoot, { recursive: true })
  await writeFile(resolve(outputRoot, 'proof-search-plan.json'), json({
    schemaVersion: 'cdt-stage6-proof-search-plan/v1',
    dryRun,
    caseKeys: [...CASE_KEYS],
    mandatoryAttempts: [...ATTEMPT_KINDS],
    allowedRoots: manifest.allowedRoots.map((root) => ({
      root: root.root,
      files: Array.isArray(root.files) ? [...root.files] : null,
    })),
    remoteReads: 0,
  }))
}

async function writeResults(outputRoot, receipts, dispositions) {
  const checkpoint = {
    schemaVersion: 'cdt-stage6-proof-search-checkpoint/v1',
    status: 'complete',
    laterExactLocators: [],
    publication: false,
  }
  await Promise.all([
    writeFile(resolve(outputRoot, 'receipts.json'), json({
      schemaVersion: 'cdt-stage6-proof-search-receipts/v1', receipts,
    })),
    writeFile(resolve(outputRoot, 'case-dispositions.json'), json({
      schemaVersion: 'cdt-stage6-case-dispositions/v1', dispositions,
    })),
    writeFile(resolve(outputRoot, 'discovery-checkpoint.json'), json(checkpoint)),
  ])
}

async function writeInterrupted(outputRoot, issues) {
  await mkdir(outputRoot, { recursive: true })
  await writeFile(resolve(outputRoot, 'discovery-checkpoint.json'), json({
    schemaVersion: 'cdt-stage6-proof-search-checkpoint/v1',
    status: 'interrupted',
    issues,
    publication: false,
  }))
}

export async function runCaseProofSearch({
  manifest,
  outputRoot,
  dryRun = false,
  readFile: readFileImpl = readFile,
  now = Date.now,
} = {}) {
  const validation = validateCaseProofSearchConfig(manifest)
  if (!validation.valid) return { exitCode: 2, issues: validation.issues, receipts: [], dispositions: [], reads: 0 }
  await writePlan(outputRoot, manifest, dryRun)
  if (dryRun) return { exitCode: 0, dryRun: true, receipts: [], dispositions: [], reads: 0 }
  try {
    const inventory = await allowlistedFiles(manifest)
    const drift = driftIssues(manifest, inventory)
    if (drift.length) {
      await writeInterrupted(outputRoot, drift)
      return { exitCode: 3, issues: drift, receipts: [], dispositions: [], reads: 0 }
    }
    const captured = await captureReceipts({
      files: inventory.files,
      reader: readFileImpl,
      budget: manifest.budget,
      startedAt: now(),
      now,
    })
    const dispositions = dispositionsOf(captured.bodies)
    await writeResults(outputRoot, captured.receipts, dispositions)
    return {
      exitCode: 0,
      receipts: captured.receipts,
      dispositions,
      reads: captured.receipts.length,
      bytes: captured.bytes,
    }
  } catch (error) {
    const issues = [{ code: 'PROOF_SEARCH_INTERRUPTED', actual: error?.message ?? String(error) }]
    await writeInterrupted(outputRoot, issues)
    return { exitCode: 3, issues, receipts: [], dispositions: [], reads: 0 }
  }
}
