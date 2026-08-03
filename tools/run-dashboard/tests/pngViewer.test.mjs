import { beforeAll, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { JSDOM } from 'jsdom'

const TOOL_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
let win

beforeAll(() => {
  const html = readFileSync(join(TOOL_ROOT, 'static', 'dashboard.html'), 'utf8')
  win = new JSDOM(html, { runScripts: 'dangerously' }).window
})

describe('PNG artifact viewer', () => {
  it('renders an image element instead of binary text', () => {
    const artifact = { name: 'evidence.png', path: '/run/evidence.png' }
    const node = win.artifactViewerContent(null, artifact, 200, {
      kind: 'image',
      objectUrl: 'blob:http://localhost/png-evidence',
    })
    const image = node.querySelector('img')
    expect(image).not.toBeNull()
    expect(image.getAttribute('src')).toBe('blob:http://localhost/png-evidence')
    expect(image.getAttribute('alt')).toBe('evidence.png')
    expect(node.textContent).not.toContain('PNG')
  })

  it('shows a decode error instead of leaving a broken image unexplained', () => {
    const artifact = { name: 'evidence.png', path: '/run/evidence.png' }
    const node = win.artifactViewerContent(null, artifact, 200, {
      kind: 'image', objectUrl: 'blob:http://localhost/broken-png',
    })

    node.querySelector('img').dispatchEvent(new win.Event('error'))
    expect(node.textContent).toContain('evidence.png could not be decoded as an image')
  })
})
