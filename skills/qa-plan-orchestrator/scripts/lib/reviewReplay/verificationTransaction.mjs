import { randomUUID } from 'node:crypto'
import { lstat, mkdir, readFile, readdir, rename, rm } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, resolve } from 'node:path'
import { digest, jsonBytes, readJsonBytes, syncDirectory, writeBytesExclusiveDurable, writeJsonAtomic } from './io.mjs'
import { publishImmutableArchive, readRegularNoFollow } from './safeArchive.mjs'
export { withVerificationLock } from './verificationLock.mjs'

const journalPath = (root) => join(root, '.verification-transaction.json')
const STAGE_RE = /^\.verification-stage-[a-f0-9]{64}-[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const SHA_RE = /^[a-f0-9]{64}$/
const JOURNAL_FIELDS = ['new_receipt_sha256', 'prior_receipt_present', 'schema', 'stage']

async function exists(path) {
  try { await lstat(path); return true } catch (error) {
    if (error?.code === 'ENOENT') return false
    throw error
  }
}

async function optionalEntry(path) {
  try { return await lstat(path) } catch (error) {
    if (error?.code === 'ENOENT') return null
    throw error
  }
}

function invalidJournal(message) {
  throw new Error(`VERIFICATION_JOURNAL_INVALID: ${message}`)
}

async function directDirectory(outputDir, path, label) {
  const root = resolve(outputDir)
  if (isAbsolute(path) || basename(path) !== path || !STAGE_RE.test(path)) invalidJournal(`${label} name is unsafe`)
  const absolute = resolve(root, path)
  if (dirname(absolute) !== root) invalidJournal(`${label} escapes output directory`)
  const entry = await optionalEntry(absolute)
  if (!entry?.isDirectory() || entry.isSymbolicLink()) invalidJournal(`${label} must be a direct regular directory`)
  return absolute
}

async function validatedStageObject(outputDir, stage, requireDerived = true) {
  const direct = await directDirectory(outputDir, basename(stage.path), 'transaction stage')
  if (resolve(stage.path) !== direct || resolve(stage.derived) !== join(direct, 'derived')) {
    invalidJournal('transaction stage object is inconsistent')
  }
  const derived = await safeFixedEntry(stage.derived, 'directory', 'staged derived')
  if (requireDerived && !derived) invalidJournal('staged derived is missing')
  return direct
}

async function safeFixedEntry(path, kind, label) {
  const entry = await optionalEntry(path)
  if (!entry) return null
  const matches = kind === 'directory' ? entry.isDirectory() : entry.isFile()
  if (!matches || entry.isSymbolicLink()) invalidJournal(`${label} has unsafe file type`)
  return entry
}

async function validatedRecovery(outputDir) {
  const path = journalPath(outputDir)
  const journalEntry = await safeFixedEntry(path, 'file', 'transaction journal')
  if (!journalEntry) return null
  const loaded = await readJsonBytes(path, 'verification transaction journal')
  const value = loaded.value
  const fields = value && !Array.isArray(value) ? Object.keys(value).sort() : []
  if (JSON.stringify(fields) !== JSON.stringify(JOURNAL_FIELDS)) invalidJournal('field set is invalid')
  if (value.schema !== 'qa-plan-review-transaction/v1') invalidJournal('schema is invalid')
  if (typeof value.stage !== 'string' || !SHA_RE.test(value.new_receipt_sha256) || typeof value.prior_receipt_present !== 'boolean') {
    invalidJournal('receipt fields are invalid')
  }
  const stage = await directDirectory(outputDir, value.stage, 'transaction stage')
  const backup = join(stage, 'prior-derived')
  await safeFixedEntry(backup, 'directory', 'prior derived backup')
  await safeFixedEntry(join(outputDir, 'derived'), 'directory', 'current derived')
  const receipt = await safeFixedEntry(join(outputDir, 'verification.json'), 'file', 'current verification')
  return { value, stage, backup, currentReceipt: receipt ? await readFile(join(outputDir, 'verification.json')) : null }
}

export async function assertVerificationJournalSafe(outputDir) {
  await validatedRecovery(outputDir)
}

export async function createVerificationStage(outputDir, receipt) {
  const key = digest(JSON.stringify({ plan: receipt.plan_sha256, input: receipt.input_manifest_sha256,
    mapping: receipt.mapping_sha256, brief: receipt.brief_sha256, status: receipt.status }))
  const path = join(outputDir, `.verification-stage-${key}-${randomUUID()}`)
  await mkdir(join(path, 'derived'), { recursive: true })
  return { outputDir, path, derived: join(path, 'derived'), key }
}

export async function writeStagedFile(stage, name, bytes, hooks = {}) {
  await hooks.beforeDerivedWrite?.(name)
  await writeBytesExclusiveDurable(join(stage.derived, name), bytes)
}

function priorKey(prior) {
  return digest(JSON.stringify({ plan: prior.value.plan_sha256, input: prior.value.input_manifest_sha256,
    mapping: prior.value.mapping_sha256, brief: prior.value.brief_sha256 }))
}

async function archivePrior(outputDir, prior) {
  if (!prior || !(await exists(join(outputDir, 'derived')))) return
  const current = join(outputDir, 'derived')
  const entries = await readdir(current, { withFileTypes: true })
  const derived = await Promise.all(entries.map(async (entry) => {
    if (!entry.isFile() || entry.isSymbolicLink()) throw new Error(`UNSAFE_ARCHIVE_FILE: derived/${entry.name}`)
    return { path: `derived/${entry.name}`, bytes: await readRegularNoFollow(join(current, entry.name), `derived/${entry.name}`) }
  }))
  const provenance = {
    schema: 'qa-plan-review-history/v1', identity_basis: 'verification-hashes', verification_sha256: digest(prior.bytes),
  }
  await publishImmutableArchive(outputDir, 'history', priorKey(prior), [
    ...derived, { path: 'verification.json', bytes: prior.bytes },
    { path: 'provenance.json', bytes: jsonBytes(provenance) },
  ])
}

async function recoverTransaction(outputDir) {
  const recovery = await validatedRecovery(outputDir)
  if (!recovery) return
  if (recovery.currentReceipt && digest(recovery.currentReceipt) === recovery.value.new_receipt_sha256) {
    await rm(recovery.stage, { recursive: true, force: true }); await rm(journalPath(outputDir), { force: true }); return
  }
  if (await exists(recovery.backup)) {
    await rm(join(outputDir, 'derived'), { recursive: true, force: true })
    await rename(recovery.backup, join(outputDir, 'derived'))
  } else if (!recovery.value.prior_receipt_present) await rm(join(outputDir, 'derived'), { recursive: true, force: true })
  await rm(recovery.stage, { recursive: true, force: true })
  await rm(journalPath(outputDir), { force: true })
  await syncDirectory(outputDir)
}

export async function recoverVerificationTransaction(outputDir) {
  await recoverTransaction(outputDir)
}

export async function commitVerification({ outputDir, stage, receipt, prior, publishDerived }) {
  await validatedStageObject(outputDir, stage)
  await safeFixedEntry(join(outputDir, 'derived'), 'directory', 'current derived')
  await archivePrior(outputDir, prior)
  if (publishDerived) await syncDirectory(stage.derived)
  const receiptBytes = jsonBytes(receipt)
  await writeBytesExclusiveDurable(join(stage.path, 'verification.json'), receiptBytes)
  const journal = { schema: 'qa-plan-review-transaction/v1', stage: basename(stage.path),
    new_receipt_sha256: digest(receiptBytes), prior_receipt_present: Boolean(prior) }
  await writeJsonAtomic(journalPath(outputDir), journal)
  const currentDerived = join(outputDir, 'derived')
  const backup = join(stage.path, 'prior-derived')
  let installed = false
  try {
    if (await exists(currentDerived)) await rename(currentDerived, backup)
    if (publishDerived) { await rename(stage.derived, currentDerived); installed = true }
    await rename(join(stage.path, 'verification.json'), join(outputDir, 'verification.json'))
    await syncDirectory(outputDir)
  } catch (error) {
    if (installed) await rm(currentDerived, { recursive: true, force: true })
    if (await exists(backup)) await rename(backup, currentDerived)
    await rm(journalPath(outputDir), { force: true })
    throw error
  }
  await rm(stage.path, { recursive: true, force: true })
  await rm(journalPath(outputDir), { force: true })
}

export async function discardVerificationStage(stage) {
  if (!stage) return
  await validatedStageObject(stage.outputDir, stage, false)
  await rm(stage.path, { recursive: true, force: true })
}
