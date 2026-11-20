import { describe, expect, it } from 'vitest'
import { buildModel } from '../../lib/render/model.mjs'
import { handNotices, renderHandNotices, renderNotices, withHandChecks } from '../../lib/render/handCheck.mjs'
import { renderPage } from '../../lib/render/shell.mjs'
import { syntheticCases, syntheticInput } from './fixtures/synthetic.mjs'

const RUN = 'synth:2026-11-18'
const id = (tc, run = RUN) => `${run}:wdio-jenkins:Cluster_WDIO:${tc}`
const result = (tc, over = {}) => ({
  caseId: id(tc), tcId: tc, slug: `s_${tc}`, origin: 'run', siblings: [], status: 'checked', verdict: 'PASS', class: null, when: '2026-11-19',
  jira: null, violations: [], agentVerdict: 'PASS', ...over,
})

describe('withHandChecks', () => {
  it('attaches each verdict to the case of the same TC (representative and siblings) as handCheck, nothing else changes', () => {
    const cases = syntheticCases()
    const results = [result('TC1001_01', { verdict: 'FAIL PRODUCT', siblings: [{ caseId: id('TC1001_02'), tcId: 'TC1001_02' }] })]
    const out = withHandChecks(cases, results)
    const byTc = Object.fromEntries(out.map((c) => [c.tcId, c]))
    expect(byTc.TC1001_01.handCheck).toEqual({ verdict: 'FAIL PRODUCT', when: '2026-11-19' })
    expect(byTc.TC1001_02.handCheck).toEqual({ verdict: 'FAIL PRODUCT', when: '2026-11-19' })
    expect(byTc.TC1001_03.handCheck).toBeUndefined()
    expect(out.map(({ handCheck, ...c }) => c)).toEqual(cases)
  })

  it('an earlier open call shows on this run\'s case of the same TC', () => {
    const out = withHandChecks(syntheticCases(), [result('TC1002', { caseId: id('TC1002', 'synth:2026-11-15'), origin: 'earlier' })])
    expect(out.find((c) => c.tcId === 'TC1002').handCheck).toEqual({ verdict: 'PASS', when: '2026-11-19' })
  })
})

describe('handNotices / renderHandNotices', () => {
  it('one notice per scope violation, naming the TC and the voided verdict, never the agent\'s text', () => {
    const notices = handNotices([result('TC1001_01'), result('TC2002', { status: 'scope-violation', verdict: 'INCONCLUSIVE (scope violation)', violations: [{ action: '<script>x</script>' }, { action: 'b' }] })])
    expect(notices).toEqual([`Hand check scope violation: TC2002 (${id('TC2002')}) logged 2 actions outside the allowed list; its verdict is voided as INCONCLUSIVE (scope violation). See hand/s_TC2002.json.`])
    expect(renderHandNotices([])).toBe('')
  })

  it('renderNotices: the same red box under another label (the action inputs warnings, SPEC-actions F3)', () => {
    expect(renderNotices('Actions', ['outcomes.jsonl <bad>'])).toBe('<div class="pat" style="color:#b3261e;background:#fdecea;border-color:#b3261e"><b>Actions.</b> outcomes.jsonl &lt;bad&gt;</div>')
    expect(renderNotices('Actions', [])).toBe('')
  })

  it('renders a red notice box with the existing .pat class, escaped', () => {
    const html = renderHandNotices(['a <b> & c'])
    expect(html).toBe('<div class="pat" style="color:#b3261e;background:#fdecea;border-color:#b3261e"><b>Hand check.</b> a &lt;b&gt; &amp; c</div>')
  })

  it('sits at the top of the page, right after the title', () => {
    const html = renderPage(buildModel(syntheticInput({ handNotices: ['scope violation on TC2002'] })))
    const h1 = html.indexOf('</h1>')
    const notice = html.indexOf('<b>Hand check.</b> scope violation on TC2002')
    expect(notice).toBeGreaterThan(h1)
    expect(notice).toBeLessThan(html.indexOf('<p class="muted">'))
  })

  it('leaves the page unchanged without notices', () => {
    expect(renderPage(buildModel(syntheticInput({ handNotices: [] })))).toBe(renderPage(buildModel(syntheticInput())))
  })
})
