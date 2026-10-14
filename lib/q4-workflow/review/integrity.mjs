import { resolve, relative, isAbsolute } from 'node:path'
import { isReviewRecord } from './projection.mjs'
import { digestBytes, digestValue } from '../evidence/codec.mjs'
import { assertJsonValue } from '../evidence/values.mjs'
import { assertNoLinks } from '../evidence/safety.mjs'
import { isControlledCapture, readCaptureBytes, validateCaptureContent } from '../evidence/capture-readback.mjs'

function verifiedReference(bytes, reference, root) {
  const sha256 = digestBytes(bytes), content = bytes.toString('utf8')
  const governed = isControlledCapture(content) || isControlledCapture(reference.content)
  if (sha256 !== reference.sha256) return { status: 'mismatch', sha256, ...(governed ? { unsafe: true } : {}) }
  if (governed) {
    try { validateCaptureContent(content, root, reference.path) }
    catch (error) { return { status: error.code === 'ENOENT' ? 'missing' : 'unavailable', unsafe: true } }
  }
  return { status: 'verified', sha256 }
}

export function createEvidenceReader({ root } = {}) {
  return async reference => {
    try {
      if (reference.path) {
        if (!root) return { status: 'not-checked', ...(isControlledCapture(reference.content) ? { unsafe: true } : {}) }
        const base = assertNoLinks(resolve(root)), path = resolve(base, reference.path)
        const location = relative(base, path)
        if (location.startsWith('..') || isAbsolute(location)) return { status: 'unsafe-path' }
        return verifiedReference(readCaptureBytes(path), reference, root)
      }
      if (reference.inaccessible) return { status: 'inaccessible' }
      if (typeof reference.content !== 'string') return { status: 'not-checked' }
      return verifiedReference(Buffer.from(reference.content, 'utf8'), reference, root)
    } catch (error) { return { status: error.code === 'ENOENT' ? 'missing' : 'unavailable',
      ...(error.message === 'UNSAFE_SYMLINK' || isControlledCapture(reference.content) ? { unsafe: true } : {}) } }
  }
}

function evidenceReferences(value) {
  if (!value || typeof value !== 'object') return []
  if (Array.isArray(value)) return value.flatMap(evidenceReferences)
  return Object.entries(value).flatMap(([key, item]) => ['reviewOperation', 'correction'].includes(key) ? [] :
    key === 'evidence' && Array.isArray(item) ? item : evidenceReferences(item))
}

function validateReceipt(receipt) {
  if (!receipt || !['verified', 'mismatch', 'missing', 'unavailable', 'inaccessible', 'not-checked', 'unsafe-path'].includes(receipt.status) ||
    (receipt.sha256 != null && (typeof receipt.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(receipt.sha256))) ||
    (['verified', 'mismatch'].includes(receipt.status) && !receipt.sha256)) throw new Error('INVALID_CONTRACT')
  if (receipt.binding !== undefined) assertJsonValue(receipt.binding)
}

export async function inspectEvidence(snapshot, reader = createEvidenceReader(), confirmationPolicy, reviewedBindings) {
  const checks = await Promise.all(evidenceReferences(snapshot).map(async (reference, index) => {
    const receipt = await reader(structuredClone(reference))
    validateReceipt(receipt)
    const bytesVerified = receipt.status === 'verified' && receipt.sha256 === reference.sha256 && reference.sanitized === true
    const binding = { referenceDigest: digestValue(reference), status: receipt.status,
      sha256: receipt.sha256 ?? null, sourceBindingDigest: receipt.binding === undefined ? null : digestValue(receipt.binding) }
    const retainedBytesChanged = receipt.sha256 != null && reference.sanitized === true &&
      typeof reference.content === 'string' && receipt.sha256 !== digestBytes(reference.content)
    const drift = retainedBytesChanged || (reviewedBindings !== undefined && digestValue(binding) !== digestValue(reviewedBindings[index] ?? null))
    const valid = bytesVerified && reference.matchingTarget !== false && reference.integrity !== false && reference.accessible !== false && !drift
    const knownBindingGap = bytesVerified && reference.matchingTarget === false
    const declaredGap = reference.integrity === false || reference.accessible === false || knownBindingGap
    return { evidenceId: reference.evidenceId ?? null, path: reference.path ?? null,
      status: valid ? 'verified' : receipt.status === 'verified' ? 'invalid-binding' : receipt.status,
      valid, reviewable: !drift && receipt.status !== 'unsafe-path' && receipt.unsafe !== true && (valid || declaredGap), binding, drift }
  }))
  const confirmationProven = typeof confirmationPolicy === 'function' && confirmationPolicy(structuredClone(snapshot)) === true
  const verificationGaps = snapshot.verdict !== 'confirmed' || confirmationProven ? [] :
    [confirmationPolicy ? 'Saved verdict lacks required behavioral proof' : 'Confirmation policy not supplied']
  return { confirmationProven, verificationGaps, valid: checks.every(item => item.valid), reviewable: checks.every(item => item.reviewable),
    bindings: checks.map(item => item.binding), issues: checks.filter(item => !item.valid) }
}

export async function inspectReviewedHistory(records, reader, confirmationPolicy) {
  const result = records.findLast(record => !isReviewRecord(record))
  const event = records.filter(isReviewRecord).map(record => record.snapshot.reviewOperation)
    .findLast(item => item.revisionId === result.revisionId && item.digest === result.digest)
  return inspectEvidence(result.snapshot, reader, confirmationPolicy, event?.evidenceReadback)
}
