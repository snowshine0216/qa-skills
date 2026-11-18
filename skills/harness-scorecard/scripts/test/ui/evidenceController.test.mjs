// @vitest-environment jsdom
// Evidence dialog behaviour (SPEC-data-accuracy §4.7): a click on a file button opens the viewer and
// the file's text is set as textContent only, so a hostile file never becomes markup. The network
// helpers (api.js) are the only mock; the controller and the viewer render for real.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

vi.mock('../../../ui/js/api.js', () => ({ fetchEvidenceText: vi.fn(), fetchEvidenceBundle: vi.fn() }))

const { fetchEvidenceText } = await import('../../../ui/js/api.js')
const { bindEvidence } = await import('../../../ui/js/evidenceController.js')

const PATH = 'qa-test-run/BCIN-1/runs/r1/audit/I-01.md'
const HOSTILE = '<img src=x onerror="window.__x=1"><script>window.__y=1</script>'

const dialogHtml = () => `<dialog id="evidence-dialog" open>
    <ul class="evidence-list"><li><button type="button" class="link-button" data-evidence-open="${PATH}" aria-expanded="false">I-01</button></li></ul>
  </dialog>`

const fileButton = () => document.querySelector('[data-evidence-open]')
const viewerText = () => document.querySelector('[data-evidence-text]')

describe('evidence viewer in the controller (jsdom)', () => {
  beforeAll(() => {
    // jsdom has no CSS.escape; the browser global is provided here, the controller is not changed.
    globalThis.CSS ??= { escape: (value) => String(value).replace(/["\\]/g, '\\$&') }
    bindEvidence()
  })
  afterEach(() => {
    document.body.innerHTML = ''
    vi.mocked(fetchEvidenceText).mockReset()
  })

  it('sets a hostile text file as textContent: no element, no script, no handler runs', async () => {
    document.body.innerHTML = dialogHtml()
    vi.mocked(fetchEvidenceText).mockResolvedValue({ status: 200, text: HOSTILE })
    fileButton().click()
    await vi.waitFor(() => expect(viewerText()).not.toBeNull())
    const pre = viewerText()
    expect(fetchEvidenceText).toHaveBeenCalledWith(PATH)
    expect(pre.textContent).toBe(HOSTILE)
    expect(pre.children.length).toBe(0)
    expect(document.querySelectorAll('img').length).toBe(0)
    expect(document.querySelectorAll('script').length).toBe(0)
    expect(window.__x).toBeUndefined()
    expect(window.__y).toBeUndefined()
    expect(fileButton().getAttribute('aria-expanded')).toBe('true')
  })

  it('a click on the backdrop closes the dialog; a click inside its box does not', () => {
    document.body.innerHTML = dialogHtml()
    const dialog = document.getElementById('evidence-dialog')
    dialog.close = vi.fn() // jsdom has no dialog methods
    dialog.getBoundingClientRect = () => ({ left: 100, right: 500, top: 100, bottom: 400 })
    dialog.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 300, clientY: 200 }))
    expect(dialog.close).not.toHaveBeenCalled()
    dialog.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 50, clientY: 200 }))
    expect(dialog.close).toHaveBeenCalledTimes(1)
  })

  it('a second click on the same button closes the viewer', async () => {
    document.body.innerHTML = dialogHtml()
    vi.mocked(fetchEvidenceText).mockResolvedValue({ status: 200, text: 'plain' })
    fileButton().click()
    await vi.waitFor(() => expect(viewerText()).not.toBeNull())
    fileButton().click()
    expect(document.querySelector('[data-viewer-for]')).toBeNull()
    expect(fileButton().getAttribute('aria-expanded')).toBe('false')
  })
})

// The backdrop rule shared by the evidence and units dialogs (ui/js/dialogs.js).
describe('onBackdrop (shared by both dialogs)', () => {
  const dialogAt = () => {
    const dialog = document.createElement('dialog')
    dialog.getBoundingClientRect = () => ({ left: 100, right: 500, top: 100, bottom: 400 })
    return dialog
  }
  const event = (target, clientX, clientY) => ({ target, clientX, clientY })

  it('is true only for a click on the dialog element outside its box', async () => {
    const { onBackdrop } = await import('../../../ui/js/dialogs.js')
    const dialog = dialogAt()
    expect(onBackdrop(dialog, event(dialog, 50, 200))).toBe(true)
    expect(onBackdrop(dialog, event(dialog, 300, 450))).toBe(true)
    expect(onBackdrop(dialog, event(dialog, 300, 200))).toBe(false)
    expect(onBackdrop(dialog, event(document.createElement('button'), 50, 200))).toBe(false)
  })
})
