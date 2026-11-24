// @vitest-environment jsdom
// The Releases panel's behaviour (SPEC-feature-delivery §3.1): Sync now, Remove and Add post through the
// page's write helpers, the panel is busy while the request runs, a refusal is shown inline in plain
// English, and a success reloads the tab. The network helpers (api.js) are the only mock.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

vi.mock('../../../ui/js/api.js', () => ({ changeDeliveryRelease: vi.fn(), syncDeliveryRelease: vi.fn() }))

const { changeDeliveryRelease, syncDeliveryRelease } = await import('../../../ui/js/api.js')
const { bindDeliveryReleases } = await import('../../../ui/js/deliveryReleasesController.js')
const { releasesPanel } = await import('../../../ui/js/render/deliveryReleases.js')

const LINE = { release: '26.12', releaseDate: '2026-12-15', state: 'live', lastSync: null }
const status = () => document.querySelector('[data-releases-status]')
const controls = () => [...document.querySelectorAll('[data-releases-panel] button, [data-releases-panel] input')]
const deferred = () => {
  let resolve = () => {}
  const promise = new Promise((done) => { resolve = done })
  return { promise, resolve }
}

describe('Releases panel controller (jsdom)', () => {
  const reloads = []
  beforeAll(() => {
    bindDeliveryReleases(async () => {
      reloads.push(1)
      document.body.innerHTML = releasesPanel([LINE], { readOnly: false })
    })
  })
  afterEach(() => {
    document.body.innerHTML = ''
    reloads.length = 0
    vi.mocked(changeDeliveryRelease).mockReset()
    vi.mocked(syncDeliveryRelease).mockReset()
  })

  it('Sync now: busy while it runs; a running collect is said inline and nothing reloads', async () => {
    document.body.innerHTML = releasesPanel([LINE], { readOnly: false })
    const answer = deferred()
    vi.mocked(syncDeliveryRelease).mockReturnValue(answer.promise)
    document.querySelector('[data-release-sync="26.12"]').click()
    expect(syncDeliveryRelease).toHaveBeenCalledWith('26.12')
    expect(controls().every((c) => c.disabled)).toBe(true)
    expect(document.querySelector('[data-releases-panel]').getAttribute('aria-busy')).toBe('true')
    expect(status().textContent).toBe('Syncing 26.12… This can take a few minutes.')
    answer.resolve({ status: 409, body: { exitCode: 1, error: 'COLLECT_RUNNING' } })
    await vi.waitFor(() => expect(status().textContent).toBe('A collect is already running. Try again when it finishes.'))
    expect(status().classList.contains('range-error')).toBe(true)
    expect(controls().some((c) => c.disabled)).toBe(false)
    expect(reloads).toEqual([])
  })

  it('Add: the typed release is posted; no features is said inline', async () => {
    document.body.innerHTML = releasesPanel([LINE], { readOnly: false })
    vi.mocked(changeDeliveryRelease).mockResolvedValue({ status: 422, body: { error: 'NO_FEATURES', release: '27.3' } })
    document.querySelector('[data-release-add] input').value = ' 27.3 '
    document.querySelector('[data-release-add] button[type="submit"]').click()
    await vi.waitFor(() => expect(status().textContent).toBe('No features for 27.3. Nothing was stored.'))
    expect(changeDeliveryRelease).toHaveBeenCalledWith('add', '27.3')
    expect(reloads).toEqual([])
  })

  it('an empty Add box asks for a release and posts nothing', () => {
    document.body.innerHTML = releasesPanel([LINE], { readOnly: false })
    document.querySelector('[data-release-add] button[type="submit"]').click()
    expect(status().textContent).toBe('Type a release first, such as 27.1.')
    expect(changeDeliveryRelease).not.toHaveBeenCalled()
  })

  it('Remove: a success reloads the tab and the message survives the repaint', async () => {
    document.body.innerHTML = releasesPanel([LINE], { readOnly: false })
    vi.mocked(changeDeliveryRelease).mockResolvedValue({ status: 200, body: { removed: '26.12', releases: [] } })
    document.querySelector('[data-release-remove="26.12"]').click()
    await vi.waitFor(() => expect(reloads).toEqual([1]))
    await vi.waitFor(() => expect(status().textContent).toBe('Stopped tracking 26.12. Its rows stay in the ledger.'))
    expect(changeDeliveryRelease).toHaveBeenCalledWith('remove', '26.12')
    expect(status().classList.contains('range-error')).toBe(false)
  })

  it('a network failure is said inline', async () => {
    document.body.innerHTML = releasesPanel([LINE], { readOnly: false })
    vi.mocked(syncDeliveryRelease).mockRejectedValue(new Error('offline'))
    document.querySelector('[data-release-sync="26.12"]').click()
    await vi.waitFor(() => expect(status().textContent).toBe('The server could not be reached.'))
  })
})
