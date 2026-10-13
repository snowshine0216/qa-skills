import { canonicalJson, digestValue } from '../../evidence/codec.mjs'
import { authoringManifest } from './authoring.mjs'
import { validateReportSnapshot } from './snapshot.mjs'
import { Buffer } from 'node:buffer'

const jsonBytes = value => JSON.stringify(value, null, 2) + '\n'
const requireArtifact = condition => { if (!condition) throw new Error('ARTIFACT_CONFLICT') }

function originalOrdering(bytes, snapshot) {
  const manifest = JSON.parse(bytes), task = manifest?.requests?.[0]?.dispatch?.args?.task
  const fields = typeof task === 'string' && task.match(/\nBinding: ([^\n]+)\nProjection: ([^\n]+)$/)
  requireArtifact(fields)
  const authoringBinding = JSON.parse(fields[1]), projection = JSON.parse(fields[2])
  requireArtifact(canonicalJson(authoringBinding) === canonicalJson(snapshot.authoringBinding) &&
    canonicalJson(projection) === canonicalJson(snapshot.projection))
  return { ...snapshot, authoringBinding, projection }
}

export function verifiedPendingManifest(snapshot, digest, contextBytes, manifestBytes, selector) {
  if (selector !== 'weekly' && selector !== 'monthly') throw new Error('INVALID_REPORT_PROFILE')
  try {
    requireArtifact(Buffer.isBuffer(contextBytes) && Buffer.isBuffer(manifestBytes))
    validateReportSnapshot(snapshot, snapshot?.reportId, selector)
    requireArtifact(snapshot.phase === 'awaiting-authoring' && digestValue(snapshot) === digest &&
      Buffer.compare(contextBytes, Buffer.from(jsonBytes(snapshot))) === 0)
    const expected = authoringManifest(originalOrdering(manifestBytes.toString('utf8'), snapshot), selector)
    requireArtifact(Buffer.compare(manifestBytes, Buffer.from(jsonBytes(expected))) === 0)
    return expected
  } catch { throw new Error('ARTIFACT_CONFLICT') }
}
