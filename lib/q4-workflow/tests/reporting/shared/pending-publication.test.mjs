import { test, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { verifiedPendingManifest } from '../../../reporting/shared/pending-publication.mjs'
import { historicalFixture as monthly } from '../../../../../skills/monthly-scorecard/scripts/test/cli/fixtures/pending-publication/history.mjs'
import { historicalFixture as weekly } from '../../../../../skills/weekly-alignment/scripts/test/cli/fixtures/pending-publication/workflow.mjs'
import { digestValue } from '../../../evidence/codec.mjs'
import { join } from 'node:path'

const publication = f => {
  const context = readFileSync(join(f.publication, 'projection.json')), bytes = readFileSync(join(f.publication, 'manifest.json'))
  const snapshot = JSON.parse(context)
  return { snapshot, digest: digestValue(snapshot), context, bytes }
}
test.each([['weekly', weekly], ['monthly', monthly]])('closed %s validator preserves complete historical manifest and input values', (selector, fixture) => {
  const f = fixture()
  try {
    const p = publication(f), before = JSON.stringify(p.snapshot)
    const manifest = verifiedPendingManifest(p.snapshot, p.digest, p.context, p.bytes, selector)
    expect(Buffer.from(JSON.stringify(manifest, null, 2) + '\n').equals(p.bytes)).toBe(true)
    expect(JSON.stringify(p.snapshot)).toBe(before)
    expect(() => verifiedPendingManifest(p.snapshot, p.digest, Buffer.concat([p.context, Buffer.from(' ')]), p.bytes, selector)).toThrow('ARTIFACT_CONFLICT')
    expect(() => verifiedPendingManifest(p.snapshot, '0'.repeat(64), p.context, p.bytes, selector)).toThrow('ARTIFACT_CONFLICT')
    expect(() => verifiedPendingManifest(p.snapshot, p.digest, p.context, Buffer.from(p.bytes.toString('utf8').replace('markdown', 'forged')), selector)).toThrow('ARTIFACT_CONFLICT')
  } finally { f.cleanup() }
})
test.each([undefined, null, '__proto__', 'constructor', 'toString', '', 'weekly-report', 'monthly-report', {}, () => 'weekly'])('unknown selector %s cannot infer a profile or invoke caller code', selector => {
  const f = weekly()
  try {
    const p = publication(f)
    expect(() => verifiedPendingManifest(p.snapshot, p.digest, p.context, p.bytes, selector)).toThrow('INVALID_REPORT_PROFILE')
  } finally { f.cleanup() }
})
test('native raw artifact bytes validate without first losing their UTF-8 byte identity', () => {
  const f = weekly()
  try {
    const p = publication(f)
    const manifest = verifiedPendingManifest(p.snapshot, p.digest, Buffer.from(p.context), Buffer.from(p.bytes), 'weekly')
    expect(Buffer.from(JSON.stringify(manifest, null, 2) + '\n').equals(Buffer.from(p.bytes))).toBe(true)
  } finally { f.cleanup() }
})
