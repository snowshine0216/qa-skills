import { describe, it, expect } from 'vitest'
import { resolved, unresolved } from '../../../../../lib/qa-review/index.mjs'
import { hostSet } from '../../lib/render/escape.mjs'
import { renderSteps } from '../../lib/render/steps.mjs'
import { exampleInput } from './fixtures/exampleInput.mjs'
import { makeCase } from './fixtures/synthetic.mjs'

const exampleCase = (tcId) => exampleInput().cases.find((c) => c.tcId === tcId)
const hostsOf = (kase) => hostSet([kase.build.url, kase.baseUrl.value])

describe('renderSteps (Manual verification block)', () => {
  it('resolved: environment kv with name (GUID), the open URL as a link, judge steps and actual', () => {
    const kase = exampleCase('TC99187_04')
    const html = renderSteps(kase, hostsOf(kase))
    expect(html).toMatch(/^<div class="steps"><b>Manual verification — environment<\/b>\n<table class="kv">/)
    expect(html).toContain('<tr><th>project</th><td>Tutorial Project (B7CA92F04B9FAE8D941C3E9B7E0CD754)</td></tr>')
    expect(html).toMatch(/<tr><th>exact open URL<\/th><td><a href="https:\/\/library\.example\.test\/[^"]+" target="_blank">https:\/\/library\.example\.test\//)
    expect(html).toContain('<b>Steps (from spec)</b><ol><li>Open https://library.example.test/')
    expect(html).toContain('<li>Click the favorite star in the dossier header.</li>')
    expect(html).toContain('<p><b>Actual:</b> A server error dialog appears and the dossier is not favorited.</p></div>')
    expect(html).toMatchSnapshot()
  })

  it('unresolved: UNRESOLVED — need … values, spec actions fallback, first attempt message as actual', () => {
    const kase = makeCase({ job: 'X_WDIO', n: 3, tcId: 'TC1', title: 't', signature: 'aaaa1111' })
    const html = renderSteps(kase, hostsOf(kase))
    expect(html).toContain('<tr><th>project</th><td>UNRESOLVED — need spec source (not read yet)</td></tr>')
    expect(html).toContain('<tr><th>exact open URL</th><td>UNRESOLVED — need project.guid, object.guid</td></tr>')
    expect(html).toContain('<tr><th>Library/server</th><td>Library 11.6.1200.01281 / iServer 11.6.1200.0104</td></tr>')
    expect(html).toContain('<b>Steps (from spec)</b><ol><li>UNRESOLVED — need spec source (not read yet)</li></ol>')
    expect(html).toContain('<p><b>Actual:</b> Error: boom</p>')
    expect(html).toMatchSnapshot()
  })

  it('without judge steps, lists the spec actions', () => {
    const base = makeCase({ job: 'X_WDIO', n: 3, tcId: 'TC1', title: 't', signature: 'aaaa1111' })
    const kase = { ...base, actions: resolved(['open the report', 'click <Save>'], 'spec:tests/wdio/specs/a.spec.js@01234567:L4') }
    expect(renderSteps(kase, hostsOf(kase))).toContain('<ol><li>open the report</li><li>click &lt;Save&gt;</li></ol>')
  })

  // Coordinator decision (b): not needed, not UNRESOLVED.
  it('says project and object are not needed when the script stays on the Library home', () => {
    const base = makeCase({ job: 'X_WDIO', n: 3, tcId: 'TC1', title: 't', signature: 'aaaa1111' })
    const kase = { ...base, openUrl: resolved(`${base.baseUrl.value}app`, 'library-home (script stays on the Library home)') }
    const html = renderSteps(kase, hostsOf(kase))
    expect(html).toContain('<tr><th>project</th><td>not needed (the script stays on the Library home)</td></tr>')
    expect(html).toContain('<tr><th>object</th><td>not needed (the script stays on the Library home)</td></tr>')
  })

  it('shows a GUID whose name is unresolved with both parts', () => {
    const base = makeCase({ job: 'X_WDIO', n: 3, tcId: 'TC1', title: 't', signature: 'aaaa1111' })
    const kase = { ...base, object: { name: unresolved('need reportConstants.x.name'), guid: resolved('C0FFEE00C0FFEE00C0FFEE00C0FFEE00', 'constant:reportConstants.x') } }
    expect(renderSteps(kase, hostsOf(kase))).toContain('<tr><th>object</th><td>UNRESOLVED — need reportConstants.x.name (C0FFEE00C0FFEE00C0FFEE00C0FFEE00)</td></tr>')
  })

  it('never links a javascript: or off-allowlist open URL, and escapes it', () => {
    const base = makeCase({ job: 'X_WDIO', n: 3, tcId: 'TC1', title: 't', signature: 'aaaa1111' })
    const evil = { ...base, openUrl: resolved('javascript:alert("x")', 'derived:baseUrl,project.guid,object.guid') }
    const off = { ...base, openUrl: resolved('https://evil.test/app/1', 'derived:baseUrl,project.guid,object.guid') }
    expect(renderSteps(evil, hostsOf(evil))).not.toMatch(/href="javascript/i)
    expect(renderSteps(evil, hostsOf(evil))).toContain('<td>javascript:alert(&quot;x&quot;)</td>')
    expect(renderSteps(off, hostsOf(off))).toContain('<td>https://evil.test/app/1</td>')
  })

  it('escapes a <script> in judge prose', () => {
    const base = makeCase({ job: 'X_WDIO', n: 3, tcId: 'TC1', title: 't', signature: 'aaaa1111' })
    const kase = { ...base, prose: { notes: 'n', steps: ['1. <script>x</script>'], expect: '', actual: '<img src=x onerror=1>', authoredBy: 'llm:c' } }
    const html = renderSteps(kase, hostsOf(kase))
    expect(html).not.toContain('<script')
    expect(html).not.toContain('<img')
    expect(html).toContain('<li>&lt;script&gt;x&lt;/script&gt;</li>')
  })
})
