import { test, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fixture, completed, malformedReplacement, captureCase, authoritativeTree, digestBytes } from '../../../../monthly-scorecard/scripts/test/cli/fixtures/byte-integrity/workflow.mjs'

// Seven measured 20s public children plus 5s setup headroom.
test.each(['document', 'context'])('weekly completed %s rejects FF replacing valid U+FFFD despite equal decoded text', async kind => {
  const f = await completed('weekly')
  try {
    const read = f.invoke('read'), replay = f.invoke('resume', f.adoption)
    expect(read.exit).toBe(0); expect(replay.exit).toBe(0)
    expect(read.result.review.state).toBe('accepted')
    expect(readFileSync(read.result.artifacts.weekly).equals(f.originalBytes)).toBe(true)
    const path = kind === 'document' ? read.result.artifacts.weekly : read.result.artifacts.context
    const tamper = malformedReplacement(path), before = authoritativeTree(f.root)
    const rejected = f.invoke('read'), replayRejected = f.invoke('resume', f.adoption), durable = await f.apiRead()
    captureCase('weekly-publication-' + kind, f, { tamper, rejected, replayRejected, durable, before, after: authoritativeTree(f.root) })
    expect(rejected.exit, JSON.stringify(rejected)).toBe(3)
    expect(replayRejected.exit).toBe(3)
    expect(rejected.result).toMatchObject({ error: 'ARTIFACT_CONFLICT', outputStatus: 'failed', save: { verified: true } })
    expect(durable.review.state).toBe('accepted'); expect(durable.documents.weekly.markdown).toBe(f.originalBytes.toString('utf8'))
    expect(authoritativeTree(f.root)).toEqual(before)
  } finally { f.cleanup() }
}, 145000)

// One START plus one RESUME: two bounded 20s children + 5s headroom.
test('weekly raw authored source digest rejects a lossy first adoption without appending', async () => {
  const f = await fixture('weekly')
  try {
    const tamper = malformedReplacement(f.sourcePath), before = authoritativeTree(f.root), rejected = f.invoke('resume', f.adoption)
    const durable = await f.apiRead()
    captureCase('weekly-source-first', f, { tamper, rejected, durable, before, after: authoritativeTree(f.root) })
    expect(rejected.exit, JSON.stringify(rejected)).toBe(1); expect(rejected.result.error).toBe('INVALID_DOCUMENT_DIGEST')
    expect(durable.snapshot.phase).toBe('awaiting-authoring'); expect(durable.resultRevisionId).toBe(f.started.result.revisionId)
    expect(authoritativeTree(f.root)).toEqual(before)
  } finally { f.cleanup() }
}, 45000)

// Three completion children plus one replay: 4 x 20s + 5s headroom.
test('weekly completed same-source replay rechecks original literal authored source bytes', async () => {
  const f = await completed('weekly')
  try {
    expect(digestBytes(f.originalBytes)).toBe(f.adoption.authored.weekly.sha256)
    const tamper = malformedReplacement(f.sourcePath), before = authoritativeTree(f.root), rejected = f.invoke('resume', f.adoption)
    const durable = await f.apiRead()
    captureCase('weekly-source-replay', f, { tamper, rejected, durable, before, after: authoritativeTree(f.root) })
    expect(rejected.exit, JSON.stringify(rejected)).toBe(1); expect(rejected.result.error).toBe('INVALID_DOCUMENT_DIGEST')
    expect(durable.review.state).toBe('accepted'); expect(authoritativeTree(f.root)).toEqual(before)
  } finally { f.cleanup() }
}, 85000)
