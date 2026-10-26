import { join } from 'node:path'
import { digestValue } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { immutable, json, save } from './storage.mjs'
import { verifyCapture } from './attempts.mjs'
export function retainedCapture(root) {
  const seal = json(join(root, 'ledger/capture.json'))
  if (!/^reports\/capture-[a-f0-9]{64}\.json$/.test(seal.reportPath)) throw new Error('INTEGRITY_FAILURE')
  return verifyCapture(root, json(join(root, seal.reportPath)))
}
export function publishCapture(root, result, fault) {
  const reportDigest = digestValue(result)
  const reportPath = `reports/capture-${reportDigest}.json`
  immutable(join(root, reportPath), result)
  fault?.('before-capture-manifest')
  save(join(root, 'ledger/capture.json'), { reportDigest, reportPath })
  save(join(root, 'reports/capture.json'), result)
}
