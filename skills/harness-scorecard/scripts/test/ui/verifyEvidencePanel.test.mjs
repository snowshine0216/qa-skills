// The evidence panel for one Defect verify (SPEC-unit-details §2.7). Pure HTML from the verify bundle.
import { describe, expect, it } from 'vitest'
import { evidencePanel } from '../../../ui/js/render/evidencePanel.js'
import { unitsDialog } from '../../../ui/js/render/unitsPanel.js'

const bundle = (patch = {}) => ({
  id: 'verify:BCED-8036', kind: 'verify',
  header: {
    key: 'BCED-8036', title: 'Grid <selector>', status: 'Done', resolution: 'Done', resolved: '2026-11-18', label: 'pass', labelName: 'ai-verify-pass',
    labelDay: '2026-11-18', labelDateBasis: 'changelog', reopened: false, eligible: false, features: ['BCED-87'], why: 'ai-verify-pass on 2026-11-18: decided by the AI (pass)',
  },
  runs: [{
    run: '20261118T0604Z-claude', ref: 'defect-verify/BCED-8036/20261118T0604Z-claude', results: 'defect-verify/BCED-8036/20261118T0604Z-claude/results.md',
    headline: 'BCED-8036 fix confirmation: Pass', shots: ['defect-verify/BCED-8036/20261118T0604Z-claude/screenshots/01-TC01.png'],
    sessions: [{ file: 'defect-verify/BCED-8036/20261118T0604Z-claude/receipts/session-claude-df5ecbea.json', runtime: 'claude', sessionId: 'df5ecbea', model: 'claude-opus-5-5', costUsd: 14.47, transcript: '~/.claude/projects/…/df5ecbea.jsonl', startedAt: '2026-11-18T06:04:59.812Z' }],
  }],
  ...patch,
})

describe('evidencePanel for a verify', () => {
  const html = evidencePanel(bundle())
  it('header: Jira link, escaped title, label, resolution and why', () => {
    expect(html).toContain('href="https://')
    expect(html).toContain('Grid &lt;selector&gt;')
    expect(html).toContain('ai-verify-pass on 2026-11-18: decided by the AI (pass)')
    expect(html).toContain('resolved 2026-11-18')
    expect(html).toContain('feature BCED-87')
  })
  it('each run: headline, results file and screenshots as viewer buttons, the session with its cost', () => {
    expect(html).toContain('BCED-8036 fix confirmation: Pass')
    expect(html).toContain('data-evidence-open="defect-verify/BCED-8036/20261118T0604Z-claude/results.md"')
    expect(html).toContain('data-evidence-open="defect-verify/BCED-8036/20261118T0604Z-claude/screenshots/01-TC01.png"')
    expect(html).toContain('$14.47')
    expect(html).toContain('df5ecbea')
  })
  it('no run folder: says the verify left no strategy-test run under output/defect-verify', () => {
    expect(evidencePanel(bundle({ runs: [] }))).toContain('No strategy-test run folder under output/defect-verify/BCED-8036/')
  })
})

describe('units panel: a verify unit has an Evidence button', () => {
  it('opens verify:<KEY>', () => {
    const unit = { rowId: 'verify:BCED-8036', key: 'BCED-8036', title: 't', feature: null, run: null, date: '2026-11-18', reason: null, corrected: false, answers: [], evidenceId: 'verify:BCED-8036' }
    const html = unitsDialog({ title: 'x', formula: '' }, { hits: [unit], misses: [], pending: [], leftOut: [] }, { filters: {}, sorts: {}, pages: {} })
    expect(html).toContain('data-evidence="verify:BCED-8036"')
  })
})
