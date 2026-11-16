import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SMALL_BINARY_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { dedupeReceipts, findUsageReceipts, parseReceiptRef } from '../../../lib/readers/grok/usageReceipts.mjs'

const SID = '0199f3c2-7a41-7d10-9e55-2b8c4f1a6d03'

describe('parseReceiptRef (pure)', () => {
  it('a usage/<bot>-<session-id>.json in a report folder', () => {
    expect(parseReceiptRef(`20261117-afternoon/usage/review-${SID}.json`)).toEqual({
      bot: 'review', sessionId: SID, isError: false, folderRef: '20261117-afternoon', reportDay: '2026-11-17',
    })
  })

  it('an error receipt, and a session id with dots', () => {
    expect(parseReceiptRef('20261117-reporteditor/usage/fix-a.b_c.error.txt')).toMatchObject({ bot: 'fix', sessionId: 'a.b_c', isError: true, folderRef: '20261117-reporteditor' })
  })

  it('an archive member keeps the archive in its folder ref; the inner folder dates it', () => {
    expect(parseReceiptRef(`_tarballs/x.tgz!./20261118-afternoon/usage/test-${SID}.json`)).toMatchObject({ bot: 'test', folderRef: '_tarballs/x.tgz!./20261118-afternoon', reportDay: '2026-11-18' })
    expect(parseReceiptRef('20261119-afternoon.tgz!./usage/test-g1.json')).toMatchObject({ folderRef: '20261119-afternoon.tgz!.', reportDay: '2026-11-19' })
  })

  it('an undated folder has reportDay null', () => {
    expect(parseReceiptRef('folder/usage/review-g1.json')).toMatchObject({ folderRef: 'folder', reportDay: null })
  })

  it.each([
    'usage/review-g1.json', // no report folder
    '20261117-afternoon/review-g1.json', // not under usage/
    '20261117-afternoon/usage/other-g1.json', // unknown bot
    '20261117-afternoon/usage/review-g1.txt',
    '20261117-afternoon/usage/review-.json',
    '20261117-afternoon/usage/review-a b.json',
    '20261117-afternoon/usage/sub/review-g1.json',
    `20261117-afternoon/usage/review-${'a'.repeat(129)}.json`, // session id longer than 128
  ])('not a receipt: %s', (ref) => expect(parseReceiptRef(ref)).toBeNull())

  it('a 128-character session id is a receipt', () => {
    expect(parseReceiptRef(`20261117-afternoon/usage/review-${'a'.repeat(128)}.json`)).toMatchObject({ sessionId: 'a'.repeat(128) })
  })
})

describe('dedupeReceipts (pure)', () => {
  const r = (ref, sessionId, hash) => ({ ref, sessionId, hash })

  it('the same session and content in a folder and an archive is one receipt; the folder copy wins', () => {
    const out = dedupeReceipts([r('a.tgz!./d/usage/review-g1.json', 'g1', 'h1'), r('d/usage/review-g1.json', 'g1', 'h1'), r('e/usage/review-g2.json', 'g2', 'h1')])
    expect(out.receipts.map((x) => x.ref)).toEqual(['d/usage/review-g1.json', 'e/usage/review-g2.json'])
    expect(out.duplicates).toBe(1)
  })

  it('different content for one session stays (a re-read)', () => {
    expect(dedupeReceipts([r('d/usage/review-g1.json', 'g1', 'h1'), r('f/usage/review-g1.json', 'g1', 'h2')]).receipts).toHaveLength(2)
  })
})

describe('findUsageReceipts (real temp folders and a real archive)', () => {
  let root, extractRoot
  const write = (base, rel, body) => { mkdirSync(join(base, rel, '..'), { recursive: true }); writeFileSync(join(base, rel), body) }

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'hs-usage-receipts-root-'))
    extractRoot = mkdtempSync(join(tmpdir(), 'hs-usage-receipts-extract-'))
  })
  afterEach(() => {
    rmSync(root, { recursive: true, force: true })
    rmSync(extractRoot, { recursive: true, force: true })
  })

  it('collects json and error receipts from folders and archives; ignores other files', () => {
    write(root, `20261117-afternoon/usage/review-${SID}.json`, '{"session":{}}')
    write(root, '20261117-afternoon/usage/fix-g2.error.txt', 'Error: No usage recorded')
    write(root, '20261117-afternoon/afternoon-review-2026-11-17-summary.json', '{}')
    const packed = join(root, 'pack-src')
    write(packed, '20261118-reporteditor/usage/test-g3.json', '{"session":{"inputTokens":1}}')
    execFileSync('tar', ['-czf', join(root, '20261118-reporteditor.tgz'), '-C', packed, '.'], { timeout: SMALL_BINARY_TIMEOUT_MS })
    rmSync(packed, { recursive: true })

    const out = findUsageReceipts({ root, extractRoot })
    expect(out.quarantine).toEqual([])
    expect(out.receipts.map(({ hash, ...rest }) => rest)).toEqual([
      { bot: 'fix', sessionId: 'g2', isError: true, folderRef: '20261117-afternoon', reportDay: '2026-11-17', ref: '20261117-afternoon/usage/fix-g2.error.txt', error: 'Error: No usage recorded' },
      { bot: 'review', sessionId: SID, isError: false, folderRef: '20261117-afternoon', reportDay: '2026-11-17', ref: `20261117-afternoon/usage/review-${SID}.json`, json: '{"session":{}}' },
      { bot: 'test', sessionId: 'g3', isError: false, folderRef: '20261118-reporteditor.tgz!./20261118-reporteditor', reportDay: '2026-11-18', ref: '20261118-reporteditor.tgz!./20261118-reporteditor/usage/test-g3.json', json: '{"session":{"inputTokens":1}}' },
    ])
    expect(out.notes).toMatchObject({ receipts: 3, duplicates: 0, archivesWithReceipts: 1 })
  })

  it('an archive without receipts is never extracted', () => {
    const packed = join(root, 'shots-src')
    write(packed, 'a.png', 'png')
    execFileSync('tar', ['-czf', join(root, 'shots.tgz'), '-C', packed, '.'], { timeout: SMALL_BINARY_TIMEOUT_MS })
    rmSync(packed, { recursive: true })
    expect(findUsageReceipts({ root, extractRoot }).receipts).toEqual([])
    expect(readdirSync(extractRoot)).toEqual([])
  })

  it('a receipt over the size cap is quarantined, never read', () => {
    write(root, '20261117-afternoon/usage/review-g1.json', 'x'.repeat(64))
    const out = findUsageReceipts({ root, extractRoot, maxBytes: 16 })
    expect(out.receipts).toEqual([])
    expect(out.quarantine).toEqual([{ ref: '20261117-afternoon/usage/review-g1.json', reason: 'RECEIPT_UNREADABLE', detail: 'CANDIDATE_TOO_LARGE' }])
  })

  it('a missing root gives no receipts', () => {
    expect(findUsageReceipts({ root: join(root, 'nope'), extractRoot }).receipts).toEqual([])
  })
})
