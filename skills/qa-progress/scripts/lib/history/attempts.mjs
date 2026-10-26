import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { digestValue } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { immutable, json, save } from './storage.mjs'
import { verifyReceipt } from './verify.mjs'
import { preflightHistory } from './preflight.mjs'
import { recordingReaders } from './pages.mjs'
import { retainFacts } from './registry.mjs'
import { acquireSource } from './acquire.mjs'
import { sourceFinished } from './source-status.mjs'
export async function captureSource(root, definition, dependencies) {
  const key = digestValue(definition).slice(0, 24)
  const ledgerPath = join(root, 'ledger', `${key}.json`)
  const ledger = existsSync(ledgerPath) ? json(ledgerPath) : { attempts: [] }
  const prior = ledger.attempts.map(reference => verifyReceipt(root, reference))
  if (sourceFinished(prior.at(-1))) return prior.at(-1)
  const attempt = nextAttempt(root, key)
  const directory = `source/${key}/attempt-${attempt}`
  const recording = recordingReaders({ ...dependencies, root, directory, definition })
  const acquired = await acquireSource(definition, { ...dependencies, readers: recording.readers })
  recording.assertHealthy()
  dependencies.fault?.('source-acquired', { definition })
  const receipt = await retainSourceFacts(root, { ...acquired, window: dependencies.window, definition,
    attempt, evidence: recording.evidence() })
  const path = `${directory}/receipt.json`
  const hash = immutable(join(root, path), receipt)
  save(ledgerPath, { ...ledger, attempts: [...ledger.attempts, { path, hash }] })
  dependencies.fault?.('source-completed', { definition, receipt })
  return receipt
}
export function verifyCapture(root, result) {
  const seal = json(join(root, 'ledger/capture.json'))
  if (digestValue(result) !== seal.reportDigest) throw new Error('INTEGRITY_FAILURE')
  const binding = json(join(root, 'context/request.json'))
  if (digestValue(binding) !== result.requestDigest) throw new Error('INTEGRITY_FAILURE')
  preflightHistory(root, binding, result.receipts)
  for (const reference of result.receipts) verifyReceipt(root, reference)
  return result
}
export function sourceReferences(root, definitions) {
  return definitions.flatMap(definition => json(join(root, 'ledger', `${digestValue(definition).slice(0, 24)}.json`)).attempts)
}

function nextAttempt(root, key) {
  const directory = join(root, 'source', key)
  if (!existsSync(directory)) return 1
  return 1 + Math.max(0, ...readdirSync(directory).map(name => Number(/^attempt-(\d+)$/.exec(name)?.[1] ?? 0)))
}

async function retainSourceFacts(root, receipt) {
  try {
    await retainFacts(root, receipt.observations)
    return receipt
  } catch (error) {
    if (error.message !== 'SOURCE_CONFLICT' || typeof error.identity !== 'string' || typeof error.key !== 'string') throw error
    return { ...receipt, read: 'failed', historicalCoverage: 'failed', observations: [],
      gaps: [...receipt.gaps, { code: 'source-conflict', identity: error.identity, key: error.key,
        action: 'Preserve accepted immutable facts and inspect this source attempt; conflicting facts are excluded.' }] }
  }
}
