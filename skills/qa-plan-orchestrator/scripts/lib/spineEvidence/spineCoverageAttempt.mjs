import { readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileExists, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { runSingleAgent } from '../spawnAgents.mjs'
import { sha256 } from './spineCoverageReceipt.mjs'

export const spineCoverageAttemptPath = (runDir) => join(runDir, 'coverage_spine.review-attempt.json')
export const spineCoverageBindingsAttemptPath = (runDir) => join(runDir, 'context', 'spine_obligation_bindings.review-attempt.json')
const spineCoverageReceiptPath = (runDir) => join(runDir, 'context', 'spine_coverage_receipt.json')

export async function loadSpineCoverageAttempt(runDir) {
  const path = spineCoverageAttemptPath(runDir)
  if (!(await fileExists(path))) return null
  return JSON.parse(await readFile(path, 'utf8'))
}

export async function loadSpineCoverageBindingsAttempt(runDir) {
  const path = spineCoverageBindingsAttemptPath(runDir)
  if (!(await fileExists(path))) return null
  return JSON.parse(await readFile(path, 'utf8'))
}

async function acceptedReceipt(runDir) {
  const path = spineCoverageReceiptPath(runDir)
  if (!(await fileExists(path))) return null
  let receipt
  try { receipt = JSON.parse(await readFile(path, 'utf8')) } catch { return null } // corrupt = not accepted
  return receipt?.status === 'accepted' ? receipt : null
}

/**
 * I/O: true while the spine coverage receipt awaits clarification (not yet
 * accepted). An unreadable or corrupt receipt is not pending: it returns false,
 * so strict refine reaches its normal "accepted spine receipt is missing" halt.
 */
export async function hasPendingClarificationReceipt(runDir) {
  const path = spineCoverageReceiptPath(runDir)
  if (!(await fileExists(path))) return false
  try {
    return JSON.parse(await readFile(path, 'utf8'))?.status === 'pending_clarification'
  } catch {
    return false
  }
}

export async function captureAcceptedSpineAuthority(runDir) {
  if (!(await acceptedReceipt(runDir))) return { spineBytes: null, bindingsBytes: null }
  return {
    spineBytes: await readFile(join(runDir, 'coverage_spine.json')),
    bindingsBytes: await readFile(join(runDir, 'context', 'spine_obligation_bindings.json')),
    receiptBytes: await readFile(spineCoverageReceiptPath(runDir)),
  }
}

export async function captureCurrentSpineAuthority(runDir) {
  const spinePath = join(runDir, 'coverage_spine.json')
  const bindingsPath = join(runDir, 'context', 'spine_obligation_bindings.json')
  const receiptPath = spineCoverageReceiptPath(runDir)
  return {
    spineBytes: await readFile(spinePath).catch((error) => error?.code === 'ENOENT' ? null : Promise.reject(error)),
    bindingsBytes: await readFile(bindingsPath).catch((error) => error?.code === 'ENOENT' ? null : Promise.reject(error)),
    receiptBytes: await readFile(receiptPath).catch((error) => error?.code === 'ENOENT' ? null : Promise.reject(error)),
  }
}

async function restoreFile(path, bytes) {
  if (bytes) await writeFile(path, bytes)
  else await rm(path, { force: true })
}

export async function restoreAcceptedSpineAuthority(runDir, authority) {
  await Promise.all([
    restoreFile(join(runDir, 'coverage_spine.json'), authority.spineBytes),
    restoreFile(join(runDir, 'context', 'spine_obligation_bindings.json'), authority.bindingsBytes),
    restoreFile(spineCoverageReceiptPath(runDir), authority.receiptBytes),
  ])
}

export async function activateSpineCoverageBindingsAttempt(runDir) {
  const bindings = await loadSpineCoverageBindingsAttempt(runDir)
  if (bindings) await writeJsonAtomic(join(runDir, 'context', 'spine_obligation_bindings.json'), bindings)
}

export async function stageSpineCoverageAttempt(runDir, spine) {
  const path = spineCoverageAttemptPath(runDir)
  await writeJsonAtomic(path, spine)
  return path
}

export async function stageSpineCoverageBindingsAttempt(runDir, bindings) {
  const path = spineCoverageBindingsAttemptPath(runDir)
  await writeJsonAtomic(path, bindings)
  return path
}

export async function promoteSpineCoverageAttempt(runDir) {
  const attemptPath = spineCoverageAttemptPath(runDir)
  await rename(attemptPath, join(runDir, 'coverage_spine.json'))
  const bindingAttempt = spineCoverageBindingsAttemptPath(runDir)
  if (await fileExists(bindingAttempt)) await rename(bindingAttempt, join(runDir, 'context', 'spine_obligation_bindings.json'))
}

async function archiveAttempt(path) {
  const bytes = await readFile(path)
  const archived = `${path}.changes-required-${sha256(bytes).slice(0, 12)}`
  await rename(path, archived)
  return archived
}

export async function redispatchSpineCoverageAttempt({ featureId, runDir, reviewPath }) {
  const attemptPath = spineCoverageAttemptPath(runDir)
  const bindingsPath = spineCoverageBindingsAttemptPath(runDir)
  const [rejectedAttempt, rejectedBindings] = await Promise.all([archiveAttempt(attemptPath), archiveAttempt(bindingsPath)])
  const prompt = [
    `Repair the rejected coverage spine for ${featureId}.`,
    `Read the independent changes-required review at ${reviewPath}.`,
    `Read the rejected attempt ${rejectedAttempt}, rejected bindings ${rejectedBindings}, and the accepted source packet.`,
    'Address every review finding without dropping source obligations or required client journey metadata.',
    `Write the corrected coverage spine attempt to ${attemptPath}.`,
    `Write corrected exact obligation bindings to ${bindingsPath}.`,
  ].join('\n')
  return runSingleAgent(`spine-review-repair-${featureId}`, prompt, attemptPath, {
    phaseId: 'phase2_5', runDir, agentName: 'qa-spine-resolver',
  })
}
