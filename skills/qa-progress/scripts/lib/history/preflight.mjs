import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { digestValue } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { assertNoLinks } from '../../../../../lib/q4-workflow/evidence/safety.mjs'
import { json } from './storage.mjs'
import { verifyReceipt } from './verify.mjs'
function publishedReceipts(root, key) {
  const directory = assertNoLinks(join(root, 'source', key))
  if (!existsSync(directory)) return []
  return readdirSync(directory).flatMap(name => {
    const match = /^attempt-(\d+)$/.exec(name)
    if (!match) return []
    const attempt = Number(match[1])
    if (!Number.isSafeInteger(attempt) || attempt < 1 || String(attempt) !== match[1]) throw new Error('INTEGRITY_FAILURE')
    const path = `source/${key}/${name}/receipt.json`
    return existsSync(assertNoLinks(join(root, path))) ? [{ path, attempt }] : []
  }).sort((a, b) => a.attempt - b.attempt)
}
function verifySource(root, definition, anchors) {
  const key = digestValue(definition).slice(0, 24)
  const published = publishedReceipts(root, key)
  const ledgerPath = join(root, 'ledger', `${key}.json`)
  if (!existsSync(ledgerPath) && !published.length && !anchors.length) return
  const ledger = json(ledgerPath)
  if (!Array.isArray(ledger.attempts) || ledger.attempts.length !== published.length || anchors.some((reference, index) =>
    !ledger.attempts[index] || digestValue(reference) !== digestValue(ledger.attempts[index]))) throw new Error('INTEGRITY_FAILURE')
  for (const [index, file] of published.entries()) {
    const reference = ledger.attempts[index]
    if (reference.path !== file.path) throw new Error('INTEGRITY_FAILURE')
    const receipt = verifyReceipt(root, reference)
    if (digestValue(receipt.definition) !== digestValue(definition) || receipt.attempt !== file.attempt) throw new Error('INTEGRITY_FAILURE')
  }
}
export function preflightHistory(root, binding, anchors = []) {
  for (const definition of binding.definitions) {
    const key = digestValue(definition).slice(0, 24)
    verifySource(root, definition, anchors.filter(reference => reference.path.startsWith(`source/${key}/`)))
  }
}
