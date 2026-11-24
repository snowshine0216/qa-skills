// @vitest-environment jsdom
// "Check a sample" behaviour (SPEC-feature-delivery §5.3, T7): the button posts through the page's write
// helper, it is disabled and the box says so while the request runs, a refusal is shown inline in plain
// English, and a drawn sample reloads the page. The network helper (api.js) is the only mock.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

vi.mock('../../../ui/js/api.js', () => ({ drawDeliverySample: vi.fn() }))

const { drawDeliverySample } = await import('../../../ui/js/api.js')
const { bindDeliverySample } = await import('../../../ui/js/deliverySampleController.js')
const { samplePanel } = await import('../../../ui/js/render/deliverySample.js')

const paint = () => { document.body.innerHTML = samplePanel(undefined, { release: '26.12', readOnly: false }) }
const button = () => document.querySelector('[data-sample-check]')
const status = () => document.querySelector('[data-sample-status]')
const deferred = () => {
  let resolve = () => {}
  const promise = new Promise((done) => { resolve = done })
  return { promise, resolve }
}

describe('Check a sample controller (jsdom)', () => {
  const reloads = []
  beforeAll(() => {
    bindDeliverySample(async () => {
      reloads.push(1)
      paint()
    })
  })
  afterEach(() => {
    document.body.innerHTML = ''
    reloads.length = 0
    vi.mocked(drawDeliverySample).mockReset()
  })

  it('busy while the POST runs: the button is disabled and the box says what is happening', async () => {
    paint()
    const answer = deferred()
    vi.mocked(drawDeliverySample).mockReturnValue(answer.promise)
    button().click()
    expect(drawDeliverySample).toHaveBeenCalledWith('26.12')
    expect(button().disabled).toBe(true)
    expect(status().textContent).toBe('Drawing a sample of 26.12…')
    expect(status().classList.contains('range-error')).toBe(false)
    answer.resolve({ status: 409, body: { error: 'UNANSWERED_SAMPLE', release: '26.12' } })
    await vi.waitFor(() => expect(button().disabled).toBe(false))
  })

  it('a refusal is said inline as an error and nothing reloads', async () => {
    paint()
    vi.mocked(drawDeliverySample).mockResolvedValue({ status: 409, body: { error: 'UNANSWERED_SAMPLE', release: '26.12' } })
    button().click()
    await vi.waitFor(() => expect(status().textContent).toBe('The last sample of 26.12 still has unanswered cards. Answer them in Needs your input first.'))
    expect(status().classList.contains('range-error')).toBe(true)
    expect(button().disabled).toBe(false)
    expect(reloads).toEqual([])
  })

  it('a drawn sample reloads the page and the message survives the repaint', async () => {
    paint()
    const sample = { release: '26.12', seed: 7, features: ['BCIN-6000', 'BCIN-6001'], attributions: [{}, {}, {}, {}, {}] }
    vi.mocked(drawDeliverySample).mockResolvedValue({ status: 200, body: { sample } })
    button().click()
    await vi.waitFor(() => expect(reloads).toEqual([1]))
    await vi.waitFor(() => expect(status().textContent).toBe('Drew 2 features with 5 attributions. Their cards are in Needs your input.'))
    expect(status().classList.contains('range-error')).toBe(false)
    expect(button().disabled).toBe(false)
  })

  it('a network failure is said inline and nothing reloads', async () => {
    paint()
    vi.mocked(drawDeliverySample).mockRejectedValue(new Error('offline'))
    button().click()
    await vi.waitFor(() => expect(status().textContent).toBe('The server could not be reached.'))
    expect(status().classList.contains('range-error')).toBe(true)
    expect(reloads).toEqual([])
  })
})
