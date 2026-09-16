import { sha256Hex } from '../evidence/identity.mjs'
import { localReplayReceipt } from './metricAcquisitionReceipts.mjs'

const listed = (value) => (Array.isArray(value) ? value : [])

export async function replayLocalFiles({
  localReplay, readFile, budget, clock, maxFileBytes, sources = [],
} = {}) {
  const receipts = []
  for (const row of listed(localReplay)) {
    const charged = budget.charge({ family: 'local', kind: 'file', contentId: row.path })
    if (!charged.allowed) {
      receipts.push(localReplayReceipt({
        row, status: 'truncated', reason: charged.reason, requestCount: 0, contentDigests: [], clock,
        nextAction: 'continue-local-replay',
      }))
      continue
    }
    try {
      const bytes = await readFile(row.path)
      if (bytes.length > maxFileBytes) {
        receipts.push(localReplayReceipt({
          row, status: 'truncated', reason: 'file-byte-ceiling', requestCount: 0, contentDigests: [], clock,
        }))
        continue
      }
      const digest = sha256Hex(bytes)
      if (digest !== row.sha256) {
        receipts.push(localReplayReceipt({
          row, status: 'identity-unresolved', reason: 'digest-mismatch', requestCount: 0, contentDigests: [], clock,
        }))
        continue
      }
      sources.push({ digest, sourceKind: row.sourceKind, body: bytes.toString('utf8') })
      receipts.push(localReplayReceipt({
        row, status: 'captured', reason: null, requestCount: 0, clock,
        contentDigests: [{
          representation: 'canonical-provider-json/v1', contentDigest: digest,
          byteLength: bytes.length, wireBytesDigest: null, sanitizedDerivativeDigest: null,
        }],
      }))
    } catch {
      receipts.push(localReplayReceipt({
        row, status: 'not-attempted', reason: 'not-attempted', requestCount: 0, contentDigests: [], clock,
        nextAction: 'supply-source-adapter',
      }))
    }
  }
  return receipts
}
