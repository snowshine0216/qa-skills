import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { loadReading, saveReading } from '../../../lib/readers/usage/cache.mjs'
import { readGrokSession, receiptStamps } from '../../../lib/readers/usage/grokReceipts.mjs'
import { parseReceiptRef } from '../../../lib/readers/grok/usageReceipts.mjs'

const SID = '0199f3c2-7a41-7d10-9e55-2b8c4f1a6d03'
const COMPLETE = readFileSync(join(import.meta.dirname, '../../fixtures/grok-usage/session.json'), 'utf8')
const base = JSON.parse(COMPLETE)
const withFlags = (flags) => JSON.stringify({ ...base, session: { ...base.session, ...flags } })
const INCOMPLETE = withFlags({ usageIsIncomplete: true })
const PARTIAL = withFlags({ costIsPartial: true })

// ref → a receipt as findUsageReceipts returns it.
const receipt = (folder, json) => {
  const ref = `${folder}/usage/review-${SID}.json`
  return { ...parseReceiptRef(ref), ref, hash: `h-${folder}`, json }
}

describe('readGrokSession: the newest receipt wins wholesale (report day, then path)', () => {
  let cacheDir
  beforeEach(() => { cacheDir = mkdtempSync(join(tmpdir(), 'grok-receipts-')) })
  afterEach(() => rmSync(cacheDir, { recursive: true, force: true }))

  const read = (receipts) => readGrokSession({ sessionId: SID, stamps: receiptStamps(receipts) }, { cacheDir, readAt: 'T2' })

  it('a complete newer receipt replaces an incomplete older one, even when its path sorts first', () => {
    const out = read([receipt('a-20261118-afternoon', COMPLETE), receipt('z-20261117-afternoon', INCOMPLETE)])
    expect(out).toMatchObject({ from: 'receipt', reading: { status: 'reported', costUsd: 2.17345 } })
  })

  it('an incomplete newest receipt makes the session not covered', () => {
    const out = read([receipt('20261117-afternoon', COMPLETE), receipt('20261118-afternoon', INCOMPLETE)])
    expect(out.reading).toMatchObject({ status: 'not-covered', costSkipReason: 'USAGE_INCOMPLETE', tokens: null, costUsd: null })
  })

  it('a partial newest receipt keeps the tokens and drops the cost', () => {
    const out = read([receipt('20261117-afternoon', COMPLETE), receipt('20261118-afternoon', PARTIAL)])
    expect(out.reading).toMatchObject({ status: 'tokens-only', costSkipReason: 'COST_PARTIAL', costUsd: null, tokens: { input: 231306 } })
  })

  it('on the same report day the later path wins', () => {
    const out = read([receipt('20261118-reporteditor', COMPLETE), receipt('20261118-afternoon', INCOMPLETE)])
    expect(out.reading).toMatchObject({ status: 'reported' })
  })

  it('a newest receipt replaces a better cached reading', () => {
    read([receipt('20261117-afternoon', COMPLETE)])
    expect(read([receipt('20261118-afternoon', PARTIAL)]).reading).toMatchObject({ status: 'tokens-only', costSkipReason: 'COST_PARTIAL' })
    expect(loadReading(cacheDir, 'grok', SID)).toMatchObject({ costSkipReason: 'COST_PARTIAL' })
  })

  it('no receipt keeps the cached reading', () => {
    const cached = { ...read([receipt('20261117-afternoon', COMPLETE)]).reading }
    saveReading(cacheDir, cached)
    expect(read([])).toEqual({ from: 'cache', reading: cached })
  })
})
