// @vitest-environment jsdom
// A feature's Defects cell (SPEC-feature-delivery §6, T3) opens the units panel of rework.count for that
// feature only: the page filter plus feature=<KEY>, and the feature in the title. api.js is the only mock.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

vi.mock('../../../ui/js/api.js', () => ({ fetchRows: vi.fn(), postNote: vi.fn() }))

const { fetchRows } = await import('../../../ui/js/api.js')
const { bindUnits } = await import('../../../ui/js/unitsController.js')
const $ = (s) => document.querySelector(s)

describe('Defects cell → units panel (jsdom)', () => {
  beforeAll(() => {
    globalThis.CSS ??= { escape: (value) => String(value).replace(/["\\]/g, '\\$&') }
    HTMLDialogElement.prototype.showModal ??= function showModal() { this.open = true }
    HTMLDialogElement.prototype.close ??= function close() { this.open = false }
    document.body.innerHTML = '<dialog id="units-dialog"></dialog><div id="host"></div>'
    bindUnits(() => ({ release: '26.12', project: 'BCIN' }))
  })
  afterEach(() => { vi.mocked(fetchRows).mockReset(); $('#units-dialog').close() })

  it('asks for rework.count with the feature added to the page filter, and names the feature', async () => {
    vi.mocked(fetchRows).mockResolvedValue({ metric: 'rework.count', hits: [], misses: [], pending: [], leftOut: [], labels: { hits: 'Rework (resolved Done)' } })
    $('#host').innerHTML = '<button type="button" data-units="rework.count" data-units-for="BCIN-6386">14</button>'
    $('[data-units]').click()
    await vi.waitFor(() => expect(fetchRows).toHaveBeenCalled())
    expect(fetchRows).toHaveBeenCalledWith('rework.count', { release: '26.12', project: 'BCIN', feature: 'BCIN-6386' })
    expect($('#units-title').textContent).toBe('Rework · BCIN-6386')
  })

  it('a tile link keeps the page filter as it is', async () => {
    vi.mocked(fetchRows).mockResolvedValue({ metric: 'rework.count', hits: [], misses: [], pending: [], leftOut: [] })
    $('#host').innerHTML = '<button type="button" data-units="rework.count">Show</button>'
    $('[data-units]').click()
    await vi.waitFor(() => expect(fetchRows).toHaveBeenCalled())
    expect(fetchRows).toHaveBeenCalledWith('rework.count', { release: '26.12', project: 'BCIN' })
    expect($('#units-title').textContent).toBe('Rework')
  })
})
