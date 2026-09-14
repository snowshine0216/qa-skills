import { describe, expect, it } from 'vitest'
import { renderOriginDrawer, renderOrigins, renderPinnedCase } from '../../../../static/origins/render.mjs'

const encoded = 'Fit &quot;quoted&quot; &amp; &lt;img src=x onerror=alert(1)&gt;'
const literal = 'Plain "quote" & <script>globalThis.pwned=true</script>'

describe('origin summary display', () => {
  it('decodes one sanitized entity layer and escapes the resulting text', () => {
    const drawer = renderOriginDrawer({ open: true, rows: [{ key: 'BCIN-1', summary: encoded }] })
    const pinned = renderPinnedCase({
      casePreview: { key: 'BCIN-1', summary: encoded },
      caseStatus: { kind: 'dossier-not-collected' },
    })
    expect(drawer).toContain('Fit &quot;quoted&quot; &amp; &lt;img src=x onerror=alert(1)&gt;')
    expect(pinned).toContain('Fit &quot;quoted&quot; &amp; &lt;img src=x onerror=alert(1)&gt;')
    expect(drawer).not.toContain('&amp;quot;')
  })

  it('keeps literal markup as text and labels independent release scopes', () => {
    const drawer = renderOriginDrawer({ open: true, rows: [{ key: 'BCIN-1', summary: literal }] })
    const origins = renderOrigins({
      origins: { counts: { population: 67 }, matrix: { columns: [] }, buckets: [] },
      state: {}, releases: ['25.12'],
    })
    expect(drawer).toContain('Plain &quot;quote&quot; &amp; &lt;script&gt;globalThis.pwned=true&lt;/script&gt;')
    expect(drawer).not.toContain('<script>')
    expect(origins).toContain('Customer report-build')
    expect(origins).toContain('Feature release')
    expect(origins).toContain('Selected customer population')
    expect(origins).toContain('<p data-origin-population>67</p>')
  })
})
