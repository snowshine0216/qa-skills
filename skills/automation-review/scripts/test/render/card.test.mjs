import { describe, it, expect } from 'vitest'
import { resolved } from '../../../../../lib/qa-review/index.mjs'
import { buildCards } from '../../lib/render/cards.mjs'
import { renderCard } from '../../lib/render/card.mjs'
import { exampleInput, exampleProfile } from './fixtures/exampleInput.mjs'
import { makeCase, syntheticCases, syntheticProfile, syntheticRun } from './fixtures/synthetic.mjs'
import { ruleDecided } from './fixtures/ruleDecided.mjs'
import { imagesOf, shotCase } from './fixtures/shots.mjs'
import { planShots } from '../../lib/render/shotPlan.mjs'

const synthCards = (cases = syntheticCases()) => buildCards(cases, ['ViewA'])
const render = (card, cards = synthCards()) =>
  renderCard(card, { profile: syntheticProfile, children: syntheticRun().gather.children, cards })

describe('renderCard', () => {
  it('renders the ref card skeleton: section, header with badge, kv rows, excerpt', () => {
    const cards = synthCards()
    const html = render(cards[1], cards)
    expect(html).toMatch(/^<section class="card" id="c2" style="border-left-color:#777">\n<div class="ch"><h3>Grid renders \(\+2 more\)<\/h3><span class="badge"/)
    expect(html).toContain('<div class="pat">pending judgment</div>')
    expect(html).toContain('<tr><th>Job / build</th><td><a href="http://jenkins.test:8080/job/Cluster_WDIO/12/" target="_blank">Cluster_WDIO #12</a> · <a href="http://jenkins.test:8080/job/Cluster_WDIO/12/console" target="_blank">console</a> · <a href="http://jenkins.test:8080/job/Cluster_WDIO/12/consoleText" target="_blank">consoleText</a></td></tr>')
    expect(html).toContain('<tr><th>Spec</th><td><code>tests/wdio/specs/a.spec.js</code> · commit <code>0123456789ab</code></td></tr>')
    expect(html).toContain('<tr><th>Test ID</th><td><span class="id">TC1001_01</span><span class="id">TC1001_02</span><span class="id">TC1001_03</span></td></tr>')
    expect(html).toContain('<tr><th>Login</th><td><b>UNRESOLVED — need spec source (not read yet)</b> / empty · CI user ci · web-server user admin</td></tr>')
    expect(html).toMatch(/<pre>attempt 1 — failed: Error: boom\nattempt 2 — failed: Error: boom\n\n\[0-0\] Error: boom<\/pre>\n<div class="steps">[\s\S]*<\/div>\n<\/section>$/)
  })

  it('has an Actions row with the indicators (SPEC-actions F3)', () => {
    const [, a] = syntheticCases()
    const kase = { ...a, indicators: { ticket: { state: 'awaiting-approval' }, fix: { state: 'not-needed' }, evidence: 'hand/x/REPRO.md' } }
    const cards = synthCards([kase])
    const html = renderCard(cards[0], { profile: syntheticProfile, children: [], cards, runFolder: 'output/automation-review/synth/2026-11-18' })
    expect(html).toContain('<tr><th>Actions</th><td>ticket: awaiting approval<br>Evidence: <code>hand/x/REPRO.md</code><br>Approve: <code>bash skills/automation-review/scripts/run.sh approve --run output/automation-review/synth/2026-11-18')
  })

  it('lists a MultiJob parent card\'s children with their state and card links', () => {
    const cards = synthCards()
    const html = render(cards.find((c) => c.job === 'Parent_MultiJob'), cards)
    expect(html).toContain('<tr><th>Children</th><td>Child_WDIO #40 — gathered → see card <a href="#c1">c1</a><br>Other_WDIO #7 — reviewed in profile reporteditor<br>Cluster_WDIO #12 — job is in a source view → see card <a href="#c2">c2</a></td></tr>')
    expect(html).toContain('<tr><th>Test ID</th><td>—</td></tr>')
  })

  it('renders a <script> in a title or excerpt inert', () => {
    const evil = makeCase({ job: 'X_WDIO', n: 1, tcId: 'TC9', title: 'a <script>alert(1)</script>', signature: 'eeee5555', excerpt: '</pre><script>alert(2)</script>' })
    const cards = synthCards([evil])
    const html = render(cards[0], cards)
    expect(html).not.toContain('<script')
    expect(html).toContain('a &lt;script&gt;alert(1)&lt;/script&gt;')
    expect(html).toContain('&lt;/pre&gt;&lt;script&gt;alert(2)&lt;/script&gt;</pre>')
  })

  it('never links a javascript: URL', () => {
    const evil = makeCase({ job: 'X_WDIO', n: 1, tcId: 'TC9', title: 't', signature: 'eeee5555',
      over: { build: { number: 1, url: 'javascript:alert(1)', consoleUrl: 'javascript:alert(2)', consoleTextUrl: 'javascript:alert(3)', timestamp: '2026-11-18T01:00:00Z' } } })
    const cards = synthCards([evil])
    const html = render(cards[0], cards)
    expect(html).not.toMatch(/href="javascript/i)
    expect(html).toContain('X_WDIO #1 · console · consoleText')
  })

  it('shows a resolved password only in the Login row and the decided doubt as .pat', () => {
    const input = exampleInput()
    const cards = buildCards(input.cases, ['LibraryHome', 'ReportEditor'])
    const html = renderCard(cards[0], { profile: exampleProfile, children: [], cards })
    expect(html).toContain('<tr><th>Login</th><td><b>author-user</b> / dummy-pass · CI user ci-user · web-server user web-admin</td></tr>')
    expect(html).toContain('<div class="pat">The object GUID is unresolved, so the open URL could not be checked by hand.</div>')
    expect(html).toMatchSnapshot()
  })

  it('shows a rule-decided card\'s class badge and its rule note as .pat', () => {
    const cards = synthCards([ruleDecided(syntheticCases()[5])])
    const html = render(cards[0], cards)
    expect(html).toContain('>ENV</span></div><div class="pat">Base URL unreachable on every attempt.</div>')
  })

  it('puts the Manual verification block on every card, after the excerpt', () => {
    const cards = synthCards()
    const html = cards.map((card) => render(card, cards))
    expect(html.every((h) => /<\/pre>\n<div class="steps"><b>Manual verification — environment<\/b>/.test(h))).toBe(true)
    expect(html.every((h) => !h.includes('class="shots"'))).toBe(true)
  })

  it('adds .shots after the steps for a planned screenshot case', () => {
    const kase = shotCase()
    const cards = synthCards([kase])
    const shots = planShots(cards, { images: imagesOf([kase]), spectre: [] })
    const html = renderCard(cards[0], { profile: syntheticProfile, children: [], cards, shots })
    expect(html).toMatch(/<\/div><div class="shots"><div class="lbl">Spectre: <a href="http:\/\/spectre\.test:3000\/[^"]+" target="_blank">grid-suite\/runs\/42#test_900<\/a><\/div><figure>/)
    expect(html).toMatch(/<\/div>\n<\/section>$/)
  })

  it('omits the CI user when it equals the spec user', () => {
    const same = makeCase({ job: 'S_WDIO', n: 2, tcId: 'TC8', title: 't', signature: 'ffff6666' })
    const kase = { ...same, account: { ...same.account, user: resolved('ci', 'console:L5') } }
    const cards = synthCards([kase])
    expect(render(cards[0], cards)).toContain('<td><b>ci</b> / empty · web-server user admin</td>')
  })
})
