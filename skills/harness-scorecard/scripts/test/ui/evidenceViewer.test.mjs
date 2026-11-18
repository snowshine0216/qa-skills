// Evidence viewer (SPEC-data-accuracy §4.7): text as plain text in a <pre> (set with textContent by
// the controller, never as HTML), images through the evidence-file route, relative Markdown image
// links resolved inside the file's root, short messages for refused files.
import { describe, expect, it } from 'vitest'
import { evidenceFileUrl, isImagePath, markdownImages, resolveRelative, viewerHtml } from '../../../ui/js/render/evidenceViewer.js'

const AUDIT = 'qa-test-run/BCIN-6386/runs/20261117-1439/audit/cases/TC-32.md'

describe('evidenceFileUrl and isImagePath', () => {
  it('encodes the path as one query value', () => {
    expect(evidenceFileUrl('qa-test-run/A B/x&y.png')).toBe('/api/evidence-file?path=qa-test-run%2FA%20B%2Fx%26y.png')
  })
  it('knows the image extensions the route serves', () => {
    expect(isImagePath('a/b.PNG')).toBe(true)
    expect(isImagePath('a/b.webp')).toBe(true)
    expect(isImagePath('a/b.md')).toBe(false)
  })
})

describe('resolveRelative', () => {
  it('resolves against the file folder and normalizes the segments', () => {
    expect(resolveRelative(AUDIT, '../../evidence/TC-32-01.png')).toBe('qa-test-run/BCIN-6386/runs/20261117-1439/evidence/TC-32-01.png')
    expect(resolveRelative(AUDIT, './shot.png')).toBe('qa-test-run/BCIN-6386/runs/20261117-1439/audit/cases/shot.png')
  })
  it('drops anything that would leave the root folder, and absolute or external links', () => {
    expect(resolveRelative(AUDIT, '../../../../../../x.png')).toBeNull()
    expect(resolveRelative('qa-test-run/a.md', '../qa-test-plan/x.png')).toBeNull()
    expect(resolveRelative(AUDIT, '/etc/x.png')).toBeNull()
    expect(resolveRelative(AUDIT, 'https://example.com/x.png')).toBeNull()
    expect(resolveRelative(AUDIT, 'data:image/png;base64,AAAA')).toBeNull()
    expect(resolveRelative(AUDIT, '..\\..\\x.png')).toBeNull()
    expect(resolveRelative(AUDIT, '%2e%2e/x.png')).toBeNull()
  })
  it('never yields a .. segment', () => {
    const out = resolveRelative(AUDIT, 'a/../../b/./c.png')
    expect(out).toBe('qa-test-run/BCIN-6386/runs/20261117-1439/audit/b/c.png')
    expect(out.split('/')).not.toContain('..')
  })
})

describe('markdownImages', () => {
  it('lists relative image links once each, resolved, ignoring non-images and external ones', () => {
    const text = '![actual](../../evidence/a.png)\n![dup](../../evidence/a.png "t")\n[file](notes.md)\n![ext](https://x/y.png)\n![b](<../../evidence/b c.jpg>)\n![up](../../../../../../z.png)'
    expect(markdownImages(AUDIT, text)).toEqual([
      'qa-test-run/BCIN-6386/runs/20261117-1439/evidence/a.png',
      'qa-test-run/BCIN-6386/runs/20261117-1439/evidence/b c.jpg',
    ])
  })
})

describe('viewerHtml', () => {
  it('a text file is an empty <pre> for the controller to fill with textContent: no file text in the HTML', () => {
    const text = '# Title\n<script>alert(1)</script>\n![x](../../evidence/a.png)'
    const html = viewerHtml(AUDIT, { status: 200, text })
    expect(html).toMatch(/<pre class="evidence-text" data-evidence-text><\/pre>/)
    expect(html).not.toContain('alert(1)')
    expect(html).not.toContain('Title')
    expect(html).toContain('src="/api/evidence-file?path=qa-test-run%2FBCIN-6386%2Fruns%2F20261117-1439%2Fevidence%2Fa.png"')
    expect(html).toContain('alt="a.png"')
  })
  it('an image path is an <img> through the route with the file name as alt', () => {
    const html = viewerHtml('qa-test-run/A/evidence/TC-1 "x".png', { status: 200 })
    expect(html).toMatch(/<img [^>]*src="\/api\/evidence-file\?path=qa-test-run%2FA%2Fevidence%2FTC-1%20%22x%22\.png"/)
    expect(html).toContain('alt="TC-1 &quot;x&quot;.png"')
  })
  it.each([[403, 'Not allowed'], [404, 'Not found'], [413, 'Too large'], [500, 'Could not open this file'], [0, 'Could not open this file']])('status %s says %s', (status, text) => {
    const html = viewerHtml(AUDIT, { status, text: 'secret <b>' })
    expect(html).toContain(text)
    expect(html).not.toContain('secret')
    expect(html).not.toContain('<pre')
  })
})
