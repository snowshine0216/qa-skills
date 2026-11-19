// Evidence dialog for an automation-review row (SPEC-scorecard-areview §5, T22). Pure HTML.
import { describe, expect, it } from 'vitest'
import { evidencePanel } from '../../../ui/js/render/evidencePanel.js'

const RUN = 'automation-review/afternoon/2026-11-18-17'
const bundle = (patch = {}) => ({
  id: 'pipeline-tc:areview:afternoon:2026-11-18:ReportEditor:TC1', kind: 'areview',
  header: {
    tc: 'TC1', job: 'ReportEditor', runId: 'afternoon:2026-11-18-17', card: 'c3', date: '2026-11-18', triage: 'possible-prod', hand: 'product',
    handBy: 'hand-check', decidedBy: 'llm', rule: null, fieldsComplete: false, unresolvedFields: ['account.user'], clearance: null,
  },
  report: { path: `${RUN}/report.html`, anchor: 'c3' },
  case: { ref: `${RUN}/cases/a.json`, value: { caseId: 'x', title: '<img src=x onerror=alert(1)>', account: { password: { redacted: true } } }, problem: null },
  ...patch,
})

describe('evidencePanel: automation-review', () => {
  const html = evidencePanel(bundle())

  it('heads with the TC, job, run, card and the call facts', () => {
    expect(html).toContain('Evidence · automation-review')
    ;['TC1', 'ReportEditor', 'afternoon:2026-11-18-17', 'card c3', 'first call possible-prod', 'hand product', 'decided by llm', 'unresolved: account.user']
      .forEach((text) => expect(html).toContain(text))
  })

  it('links the card in report.html through the evidence-file route, in a new tab', () => {
    expect(html).toContain(`href="/api/evidence-file?path=${encodeURIComponent(`${RUN}/report.html`)}#c3"`)
    expect(html).toContain('target="_blank" rel="noopener noreferrer"')
    expect(html).toContain('Open card c3 in report.html')
  })

  it('shows the case\'s public form escaped, says secrets are withheld, and offers no file button for cases/', () => {
    expect(html).toContain('&quot;redacted&quot;: true')
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;')
    expect(html).not.toContain('<img src=x')
    expect(html).toContain('Secret fields show as { redacted: true }')
    expect(html).not.toContain('data-evidence-open')
  })

  it('a case that could not be read says why; a row without a ref says there is nothing to open', () => {
    const failed = evidencePanel(bundle({ case: { ref: `${RUN}/cases/a.json`, value: null, problem: { reason: 'INVALID_CASE', detail: 'account.password: must be marked secret: true' } } }))
    expect(failed).toContain('Case not shown: INVALID_CASE (account.password: must be marked secret: true)')
    const bare = evidencePanel(bundle({ report: null, case: null }))
    expect(bare).toContain('This row names no run case file')
    expect(bare).not.toContain('report.html#')
  })
})
