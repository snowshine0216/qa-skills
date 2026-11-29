import { describe, expect, it } from 'vitest'
import { STEP_LABELS, renderRefreshProgress } from '../../../ui/js/render/refreshProgress.js'

const running = (current, extra = {}) => ({
  state: 'running', startedAt: '2026-11-29T01:00:00.000Z', updatedAt: '2026-11-29T01:01:05.000Z',
  sources: ['jira', 'github', 'delivery'], completed: [{ source: 'jira', seconds: 62 }], current, ...extra,
})
const NOW = Date.parse('2026-11-29T01:01:10.000Z')

describe('renderRefreshProgress', () => {
  it('renders nothing when idle', () => {
    expect(renderRefreshProgress({ state: 'idle' }, NOW)).toBe('')
  })

  it('shows source position, step label, counts, a determinate bar and elapsed time', () => {
    const html = renderRefreshProgress(running({ source: 'github', index: 2, step: 'defect-search', done: 250, total: 1000 }), NOW)
    expect(html).toContain('Source 2 of 3: <b>github</b>')
    expect(html).toContain(`${STEP_LABELS['defect-search']} 250 / 1000`)
    expect(html).toMatch(/<progress[^>]*value="250"[^>]*max="1000"/)
    expect(html).toContain('1m 10s')
    expect(html).toContain('jira 1m 2s')
  })

  it('uses an indeterminate bar when the step has no count', () => {
    const html = renderRefreshProgress(running({ source: 'jira', index: 1, step: null, done: null, total: null }), NOW)
    expect(html).toMatch(/<progress(?![^>]*value=)[^>]*>/)
  })

  it('names the settle and write stages after the sources', () => {
    expect(renderRefreshProgress(running({ source: null, index: null, step: 'write' }), NOW)).toContain('Writing the ledger')
  })

  it('says a stale collect stopped without finishing', () => {
    expect(renderRefreshProgress({ ...running(null), state: 'stale' }, NOW)).toContain('stopped before it finished')
  })

  it('says a collect ended with an error, and names it', () => {
    const html = renderRefreshProgress({ ...running(null), state: 'error', error: 'ROWS_REJECTED <1>', seconds: 30 }, NOW)
    expect(html).toContain('The last refresh ended with an error after 30s: ROWS_REJECTED &lt;1&gt;')
  })

  it('escapes source and step names', () => {
    const html = renderRefreshProgress(running({ source: '<x>', index: 1, step: '<y>', done: 1, total: 2 }), NOW)
    expect(html).not.toContain('<x>')
    expect(html).not.toContain('<y>')
  })
})
