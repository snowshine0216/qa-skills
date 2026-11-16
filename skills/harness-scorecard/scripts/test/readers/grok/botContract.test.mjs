// The Grok bot setup contract (docs/2026-11-14-claim-ledger/grok-bot-changes.md): every example
// format the bots are told to write must score as intended through the real parsers. If a parser
// changes, this fails before the bots and the scorecard stop agreeing.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { classifyFile } from '../../../lib/readers/grok/classify.mjs'
import { parseHandReport } from '../../../lib/readers/grok/handReport.mjs'
import { parseImplementSummary } from '../../../lib/readers/grok/fixProgress.mjs'
import { parseReviewHtml } from '../../../lib/readers/grok/reviewHtml.mjs'
import { normalizeTriage } from '../../../lib/readers/grok/shapes/common.mjs'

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
