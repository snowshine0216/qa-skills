import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { digestBytes, digestValue } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { assertNoLinks } from '../../../../../lib/q4-workflow/evidence/safety.mjs'
import { json } from './storage.mjs'
export function verifyReceipt(root, reference) {
  const path = verifyFile(root, reference)
  const receipt = json(path)
  for (const file of receipt.evidence ?? []) verifyFile(root, file)
  for (const fact of receipt.observations) if (digestValue(fact.payload) !== fact.hash) throw new Error('INTEGRITY_FAILURE')
  return receipt
}

function verifyFile(root, reference) {
  if (typeof reference.path !== 'string' || reference.path.startsWith('/') || reference.path.split('/').includes('..')) throw new Error('INTEGRITY_FAILURE')
  const path = assertNoLinks(join(root, reference.path))
  if (!existsSync(path) || digestBytes(readFileSync(path)) !== reference.hash) throw new Error('INTEGRITY_FAILURE')
  return path
}
