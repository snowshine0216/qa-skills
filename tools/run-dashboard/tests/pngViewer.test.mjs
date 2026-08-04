import { beforeAll, describe, expect, it } from 'vitest'
import { createDashboardWindow } from './dashboardHarness.mjs'
let win

beforeAll(() => {
  win = createDashboardWindow().window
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
