// The Grok bot setup contract (docs/2026-11-14-claim-ledger/grok-bot-changes.md): every example
// format the bots are told to write must score as intended through the real parsers. If a parser
// changes, this fails before the bots and the scorecard stop agreeing.
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { SMALL_BINARY_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { describe, expect, it } from 'vitest'
import { classifyFile } from '../../../lib/readers/grok/classify.mjs'
import { parseHandReport } from '../../../lib/readers/grok/handReport.mjs'
import { parseImplementSummary } from '../../../lib/readers/grok/fixProgress.mjs'
import { parseReviewHtml } from '../../../lib/readers/grok/reviewHtml.mjs'
import { normalizeTriage } from '../../../lib/readers/grok/shapes/common.mjs'
import { parseReceiptRef } from '../../../lib/readers/grok/usageReceipts.mjs'
import { readGrokUsage } from '../../../lib/readers/usage/grok.mjs'
import { receiptStamps } from '../../../lib/readers/usage/grokReceipts.mjs'

const DOC = join(import.meta.dirname, '../../../../../../docs/2026-11-14-claim-ledger/grok-bot-changes.md')

const example = (name) => {
  const match = readFileSync(DOC, 'utf8').match(new RegExp('```\\w+ bot-contract:' + name + '\\n([\\s\\S]*?)\\n```'))
  if (!match) throw new Error(`no bot-contract:${name} block in ${DOC}`)
  return match[1]
}

const byTc = (entries, key) => Object.fromEntries(entries.map((e) => [e.tc, e[key]]))

describe('Review Bot contract', () => {
  it('scores the example page: possible-prod, known with a key, script; no warnings', () => {
    const parsed = parseReviewHtml(example('review-page'), { fileName: 'afternoon-review-2026-11-20.html' })
    expect(parsed.ok).toBe(true)
    expect(parsed.warnings).toEqual([])
    expect(byTc(parsed.entries, 'triage')).toEqual({
      TC70781_08: 'possible-prod', TC99187_04: 'known', TC99187_05: 'known', TC90864_08: 'script',
    })
  })

  it.each([
    ['POSSIBLE PROD', 'possible-prod'], ['SCRIPT', 'script'], ['IMAGE', 'image'], ['ENV', 'env'],
    ['KNOWN', 'known'], ['KNOWN (BCIN-10526)', 'known'],
  ])('summary JSON class %s → %s', (raw, triage) => expect(normalizeTriage(raw)).toBe(triage))

  it('why rule 2 forbids "product" in a KNOWN cell: it reads as possible-prod', () => {
    expect(normalizeTriage('Known product issue')).toBe('possible-prod')
  })
})

describe('Test Bot contract', () => {
  const parsed = parseHandReport(example('hand-report'))
  const verdicts = Object.fromEntries(parsed.verdicts.map((v) => [v.tc, [v.verdict, v.fallbackReason]]))

  it('every row yields a verdict with no quarantine, dated by the When line', () => {
    expect(parsed.quarantine).toEqual([])
    expect(parsed.date).toBe('2026-11-21')
  })

  it('maps each verdict word to the intended scorecard verdict', () => {
    expect(verdicts).toEqual({
      TC70781_08: ['product', null],
      TC96197_04: ['fallback', 'credentials'],
      TC96197_08: ['fallback', 'credentials'],
      TC90864_08: ['hand-pass', null],
      TC99187_04: ['hand-pass', null],
      TC99187_05: ['fallback', 'inconclusive'],
      TC85654_02: ['known', null],
    })
  })

  it('a review-day folder is a hand report; validation, rfv and Jira-key folders are not', () => {
    expect(classifyFile('20261120-afternoon/HAND-REPORT.md')).toBe('hand-report')
    expect(classifyFile('20261120-validation/HAND-REPORT.md')).toBe('verification-report')
    expect(classifyFile('rfv-1120/HAND-REPORT.md')).toBe('verification-report')
    expect(classifyFile('BCIN-10526/HAND-REPORT.md')).toBe('verification-report')
  })
})

describe('Fix Bot contract', () => {
  it('the summary title names the job, full TC ids and date; the gates parse', () => {
    const parsed = parseImplementSummary(example('fix-summary'))
    expect(parsed).toMatchObject({
      job: 'FolderLevelSharing_WDIO', date: '2026-11-21', tcs: ['TC90087_03', 'TC90087_04'],
      approved: true, localReruns: '3/3', safetyFlags: [],
    })
  })
})

describe('Usage receipt contract (all three bots)', () => {
  const lines = example('usage-paths').split('\n').map((l) => l.trim()).filter(Boolean)
  const refs = Object.fromEntries(lines.map((ref) => [ref, parseReceiptRef(ref)]))

  it('every example path is a receipt: the bot, the session id and the report day of its folder', () => {
    expect(Object.values(refs).map((r) => r && [r.bot, r.sessionId, r.isError, r.folderRef, r.reportDay])).toEqual([
      ['review', '0199f3c2-7a41-7d10-9e55-2b8c4f1a6d03', false, '20261120-afternoon', '2026-11-20'],
      ['test', '0199f3d8-1b07-7c22-8f10-6a4e2d9b7c15', false, '20261120-afternoon', '2026-11-20'],
      ['fix', '0199f411-55aa-7e01-b3c4-0d9e8f7a6b21', true, '20261121-folderlevelsharing', '2026-11-21'],
      ['test', 'unknown', false, '20261120-reporteditor', '2026-11-20'],
    ])
  })

  it('the example receipt reads as a reported cost with disjoint tokens and no warnings', () => {
    expect(readGrokUsage({ sessionId: 'x', json: example('usage-receipt'), readAt: 'T' })).toMatchObject({
      status: 'reported', costUsd: 2.17345, costSource: 'reported', primaryModel: 'grok-4.5', warnings: [],
      tokens: { input: 231306, output: 41877, cacheRead: 1611904, cacheCreation: 0 },
    })
  })

  it('the unset-id receipt is not a session: no stamp, and its text reads as no usage', () => {
    const unknown = refs[lines[3]]
    expect(receiptStamps([{ ...unknown, ref: lines[3], json: example('usage-unset') }])).toEqual([])
    expect(readGrokUsage({ sessionId: 'unknown', json: example('usage-unset'), readAt: 'T' })).toMatchObject({ status: 'not-covered', costSkipReason: 'NO_USAGE' })
  })
})

describe('Usage receipt contract: the paste-ready shell lines (fake grok on PATH)', () => {
  // The snippet is the indented block from `bot=review` to `fi` in the pasted text.
  const snippet = () => {
    const text = example('usage-text').split('\n')
    const start = text.findIndex((l) => l.trim() === 'bot=review')
    const end = text.findIndex((l, i) => i > start && l.trim() === 'fi')
    return text.slice(start, end + 1).map((l) => l.replace(/^ {5}/, '')).join('\n')
  }
  const run = (env) => {
    const dir = mkdtempSync(join(tmpdir(), 'hs-bot-usage-'))
    const bin = join(dir, 'bin')
    const folder = join(dir, '20261120-afternoon')
    mkdirSync(bin)
    mkdirSync(folder)
    writeFileSync(join(dir, 'receipt.json'), example('usage-receipt'))
    writeFileSync(join(bin, 'grok'), `#!/bin/sh\nif [ "$FAKE_FAIL" = 1 ]; then echo 'Error: No usage recorded' >&2; exit 1; fi\ncat '${join(dir, 'receipt.json')}'\n`)
    chmodSync(join(bin, 'grok'), 0o755)
    try {
      const result = spawnSync('/bin/bash', ['-c', snippet()], { cwd: folder, env: { PATH: `${bin}:/usr/bin:/bin`, ...env }, encoding: 'utf8', timeout: SMALL_BINARY_TIMEOUT_MS })
      const files = readdirSync(join(folder, 'usage')).sort()
      const texts = Object.fromEntries(files.map((name) => [name, readFileSync(join(folder, 'usage', name), 'utf8')]))
      return { status: result.status, files, read: (name) => texts[name] }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }

  it('with a session id: saves stdout unchanged as review-<id>.json, and no error file', () => {
    const out = run({ GROK_SESSION_ID: 'g-1' })
    expect(out.status).toBe(0)
    expect(out.files).toEqual(['review-g-1.json'])
    expect(out.read('review-g-1.json')).toBe(example('usage-receipt'))
    expect(parseReceiptRef('20261120-afternoon/usage/review-g-1.json')).toMatchObject({ bot: 'review', sessionId: 'g-1' })
  })

  it('without a session id: writes review-unknown.json with the unset error', () => {
    const out = run({ GROK_SESSION_ID: '' })
    expect(out.files).toEqual(['review-unknown.json'])
    expect(out.read('review-unknown.json').trim()).toBe(example('usage-unset'))
  })

  it.each([
    ['a path', '../x'], ['a space', 'g 1'], ['a newline', 'g-1\nx'], ['a glob', 'g*'], ['a non-ASCII letter', 'gé1'],
    ['129 characters', 'g'.repeat(129)],
  ])('a session id with %s counts as unset: only review-unknown.json', (_, id) => {
    const out = run({ GROK_SESSION_ID: id })
    expect(out.files).toEqual(['review-unknown.json'])
    expect(out.read('review-unknown.json').trim()).toBe(example('usage-unset'))
  })

  it('a 128-character session id is used as is', () => {
    const id = 'g'.repeat(128)
    expect(run({ GROK_SESSION_ID: id }).files).toEqual([`review-${id}.json`])
  })

  it('when grok usage fails: keeps only review-<id>.error.txt with the error text', () => {
    const out = run({ GROK_SESSION_ID: 'g-1', FAKE_FAIL: '1' })
    expect(out.files).toEqual(['review-g-1.error.txt'])
    expect(out.read('review-g-1.error.txt')).toContain('No usage recorded')
  })
})
