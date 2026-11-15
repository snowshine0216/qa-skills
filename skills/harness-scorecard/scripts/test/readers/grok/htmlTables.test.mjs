import { describe, expect, it } from 'vitest'
import { extractTables, htmlText } from '../../../lib/readers/grok/htmlTables.mjs'

describe('htmlText', () => {
  it('strips tags, decodes common entities and collapses whitespace', () => {
    expect(htmlText('<b>Possible&nbsp;prod</b>\n <span>failure</span> &amp; &lt;x&gt; &#8212; &ldquo;q&rdquo;')).toBe('Possible prod failure & <x> — “q”')
  })
})

describe('extractTables', () => {
  it('returns header cells, body rows and the nearest preceding h2', () => {
    const html = `<h2>CustomAppWebTest</h2><p>x</p>
      <table><thead><tr><th>Classification</th><th>Job / build</th><th>Test ID</th></tr></thead>
      <tbody><tr><td rowspan="2">Script failure</td><td>A #1</td><td>TC1001</td></tr>
      <tr><td>B #2</td><td>TC1002</td></tr></tbody></table>
      <h2>LibraryHome</h2><table><tr><th>Job</th></tr><tr><td>C</td></tr></table>`
    expect(extractTables(html)).toEqual([
      { heading: 'CustomAppWebTest', headers: ['Classification', 'Job / build', 'Test ID'], rows: [['Script failure', 'A #1', 'TC1001'], ['Script failure', 'B #2', 'TC1002']] },
      { heading: 'LibraryHome', headers: ['Job'], rows: [['C']] },
    ])
  })

  it('fills a rowspan cell into following rows only for its span', () => {
    const html = `<table><tr><th>Class</th><th>Job</th></tr>
      <tr><td rowspan="2">image</td><td>A</td></tr><tr><td>B</td></tr><tr><td>script</td><td>C</td></tr></table>`
    expect(extractTables(html)[0].rows).toEqual([['image', 'A'], ['image', 'B'], ['script', 'C']])
  })

  it('treats a row shorter by one with no rowspan as inheriting the previous first cell', () => {
    const html = `<table><tr><th>Class</th><th>Job</th><th>IDs</th></tr>
      <tr><td>Possible prod failure</td><td>A</td><td>TC1</td></tr><tr><td>B</td><td>TC2</td></tr></table>`
    expect(extractTables(html)[0].rows).toEqual([['Possible prod failure', 'A', 'TC1'], ['Possible prod failure', 'B', 'TC2']])
  })

  it('ignores embedded images and scripts', () => {
    const html = `<script>var t = "<table><tr><th>Class</th></tr></table>"</script>
      <table><tr><th>Class</th></tr><tr><td><img src="data:image/png;base64,AAAA">image</td></tr></table>`
    expect(extractTables(html)).toEqual([{ heading: null, headers: ['Class'], rows: [['image']] }])
  })
})
