import { describe, it, expect } from 'vitest'
import { renderMarkdown, formatDuration, totalsLine } from '../../lib/cost/renderReport.mjs'

const tokens = (input, output, cacheRead, cacheCreation) => ({ input, output, cacheRead, cacheCreation })
const META = { key: 'BCVE-1', run: '20261121T1000Z-claude', runtime: 'claude', sessionId: 'sess-1', rateAsOf: '2026-08-26' }

const measured = {
  steps: [
    { name: 'read-ticket', status: 'ok', open: false, wallMs: 192_000, gateWaitMs: 0, tokens: tokens(2, 853, 28261, 43757), byModel: {}, usd: 0.123456 },
    { name: 'approve-cases', status: 'ok', open: false, wallMs: 0, gateWaitMs: 300_000, tokens: tokens(0, 0, 0, 0), byModel: {}, usd: 0 },
    { name: 'verdict', status: 'failed', open: false, wallMs: 5_000, gateWaitMs: 0, tokens: tokens(1, 1, 0, 0), byModel: {}, usd: null },
  ],
  totals: { wallMs: 197_000, gateWaitMs: 300_000, tokens: tokens(3, 854, 28261, 43757), usd: null, unpricedModels: ['mystery-model'] },
  rateAsOf: '2026-08-26',
}

const unmeasured = {
  steps: [{ name: 'read-ticket', status: 'open', open: true, wallMs: 60_000, gateWaitMs: 0, tokens: null, byModel: null, usd: null, notMeasured: 'codex session: no token log reader' }],
  totals: { wallMs: 60_000, gateWaitMs: 0, tokens: null, usd: null, unpricedModels: [], notMeasured: 'codex session: no token log reader' },
  rateAsOf: '2026-08-26',
}

describe('formatDuration', () => {
  it('renders seconds, minutes and hours', () => {
    expect(formatDuration(0)).toBe('0s')
    expect(formatDuration(12_400)).toBe('12s')
    expect(formatDuration(192_000)).toBe('3m 12s')
    expect(formatDuration(3_723_000)).toBe('1h 2m 3s')
  })
})

describe('renderMarkdown', () => {
  const md = renderMarkdown(measured, META)

  it('has a header with key, run, runtime, session and rate as_of', () => {
    for (const text of ['BCVE-1', '20261121T1000Z-claude', 'claude', 'sess-1', '2026-08-26']) expect(md).toContain(text)
  })

  it('has the table header with every column', () => {
    expect(md).toContain('| step | status | wall | gate wait | input | output | cache read | cache write | USD |')
  })

  it('renders a row with human durations and USD to 4 decimals', () => {
    expect(md).toMatch(/\| read-ticket \| ok \| 3m 12s \| 0s \| 2 \| 853 \| 28,261 \| 43,757 \| 0\.1235 \|/)
    expect(md).toMatch(/\| approve-cases \| ok \| 0s \| 5m 0s \|/)
  })

  it('shows an unpriced USD as unpriced, and lists unpriced models', () => {
    expect(md).toMatch(/\| verdict \| failed \|.*\| unpriced \|/)
    expect(md).toMatch(/unpriced models.*mystery-model/i)
  })

  it('has a totals row', () => {
    expect(md).toMatch(/\| \*\*total\*\* \|\s+\| 3m 17s \| 5m 0s \| 3 \| 854 \| 28,261 \| 43,757 \| unpriced \|/)
  })

  it('writes not measured with the reason where tokens are null', () => {
    const text = renderMarkdown(unmeasured, { ...META, runtime: 'codex' })
    expect(text).toMatch(/\| read-ticket \| open \| 1m 0s \| 0s \| not measured: codex session: no token log reader \|/)
    expect(text).toMatch(/\| \*\*total\*\* \|.*not measured: codex session: no token log reader/)
  })
})

describe('totalsLine', () => {
  it('summarizes wall, gate wait, tokens and USD in one line', () => {
    const priced = { ...measured, totals: { ...measured.totals, usd: 1.23456, unpricedModels: [] } }
    const line = totalsLine(priced)
    expect(line).not.toContain('\n')
    expect(line).toBe('cost: wall 3m 17s, gate wait 5m 0s, tokens in 3 / out 854 / cache read 28,261 / cache write 43,757, USD 1.2346')
  })

  it('says unpriced or not measured instead of a number', () => {
    expect(totalsLine(measured)).toMatch(/USD unpriced \(mystery-model\)$/)
    expect(totalsLine(unmeasured)).toBe('cost: wall 1m 0s, gate wait 0s, tokens not measured: codex session: no token log reader')
  })
})
