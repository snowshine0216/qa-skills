// The re-dispatch I/O helpers (SPEC-hand-check F1); startRetry end to end is in resume.test.mjs.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { markRetried, verifyRetry } from '../../lib/hand/retryIo.mjs'
import { manifestSha } from '../../lib/hand/verify.mjs'

let run
beforeEach(() => { run = mkdtempSync(join(tmpdir(), 'retry-io-')) })
afterEach(() => rmSync(run, { recursive: true, force: true }))

describe('verifyRetry', () => {
  it('passes with no retry, or a retry manifest with the recorded sha', async () => {
    expect(await verifyRetry(run, undefined)).toBeNull()
    mkdirSync(join(run, 'hand'))
    writeFileSync(join(run, 'hand', 'manifest-retry.json'), '{"a":1}\n')
    expect(await verifyRetry(run, { manifestSha256: manifestSha('{"a":1}\n') })).toBeNull()
  })

  it('refuses a missing or changed retry manifest', async () => {
    expect(await verifyRetry(run, { manifestSha256: 'x' })).toBe('hand/manifest-retry.json is missing')
    mkdirSync(join(run, 'hand'))
    writeFileSync(join(run, 'hand', 'manifest-retry.json'), '{"a":2}\n')
    expect(await verifyRetry(run, { manifestSha256: manifestSha('{"a":1}\n') })).toMatch(/sha256 differs/)
  })
})

describe('markRetried', () => {
  it('marks only the retried checks', () => {
    const results = [{ caseId: 'a', verdict: 'PASS' }, { caseId: 'b', verdict: 'PASS' }]
    const retry = { first: [{ caseId: 'a', slug: 'sa', verdict: 'INCONCLUSIVE (no output)' }] }
    expect(markRetried(results, retry)).toEqual([{ caseId: 'a', verdict: 'PASS', retryOf: 'hand:sa', firstVerdict: 'INCONCLUSIVE (no output)' }, { caseId: 'b', verdict: 'PASS' }])
    expect(markRetried(results, undefined)).toEqual(results)
  })
})
