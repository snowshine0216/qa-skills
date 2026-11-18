import { describe, it, expect } from 'vitest'
import { esc, hostOf, hostSet, link, proseHtml } from '../../lib/render/escape.mjs'

describe('esc', () => {
  it('escapes the five HTML-significant characters', () => {
    expect(esc(`<script>alert("x")</script> & 'y'`)).toBe('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;y&#39;')
  })
  it('renders null and numbers as text', () => {
    expect(esc(null)).toBe('')
    expect(esc(12)).toBe('12')
  })
})

describe('link allowlist', () => {
  const hosts = hostSet(['http://jenkins.test:8080/job/A/1/', 'https://lib.test/MicroStrategyLibrary/', 'javascript:alert(1)', null])

  it('keeps only http(s) hosts', () => {
    expect([...hosts].sort()).toEqual(['jenkins.test:8080', 'lib.test'])
    expect(hostOf('javascript:alert(1)')).toBe(null)
    expect(hostOf('not a url')).toBe(null)
  })

  it('links an allowed http(s) URL, escaping href and text', () => {
    expect(link('http://jenkins.test:8080/job/A/1/?a=1&b=2', 'A #1', hosts))
      .toBe('<a href="http://jenkins.test:8080/job/A/1/?a=1&amp;b=2" target="_blank">A #1</a>')
  })

  it.each([
    ['javascript:alert(1)'],
    ['http://evil.test/x'],
    ['data:text/html,<b>x</b>'],
    ['//jenkins.test:8080/job/A/'],
  ])('never links %s', (url) => {
    const out = link(url, '<b>t</b>', hosts)
    expect(out).toBe('&lt;b&gt;t&lt;/b&gt;')
    expect(out).not.toContain('<a')
  })
})

describe('proseHtml', () => {
  it('escapes and keeps only line breaks', () => {
    expect(proseHtml('a <i>b</i>\nc')).toBe('a &lt;i&gt;b&lt;/i&gt;<br>c')
  })
})
