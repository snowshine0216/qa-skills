// @vitest-environment jsdom
// The Note button in a units panel (SPEC-unit-details §2.1): it opens a form under the row, Save
// posts the note through the answer route, and the panel reloads to show it. The network helpers
// (api.js) are the only mock; the controller and the panel render for real.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

vi.mock('../../../ui/js/api.js', () => ({ fetchRows: vi.fn(), postNote: vi.fn() }))

const { fetchRows, postNote } = await import('../../../ui/js/api.js')
const { bindUnits } = await import('../../../ui/js/unitsController.js')

const unit = (notes = []) => ({
  rowId: 'verify:BCIN-1', key: 'BCIN-1', title: 'A defect', feature: null, run: null, date: '2026-11-12',
  reason: { code: 'handed-off', text: 'handed to a person' }, corrected: false, answers: [], notes, evidenceId: 'verify:BCIN-1',
})
const body = (notes) => ({ metric: 'verify.coverage', hits: [unit(notes)], misses: [], pending: [], leftOut: [] })
const $ = (s) => document.querySelector(s)

describe('units panel notes (jsdom)', () => {
  beforeAll(() => {
    globalThis.CSS ??= { escape: (value) => String(value).replace(/["\\]/g, '\\$&') }
    HTMLDialogElement.prototype.showModal ??= function showModal() { this.open = true }
    HTMLDialogElement.prototype.close ??= function close() { this.open = false }
    document.body.innerHTML = '<dialog id="units-dialog"></dialog><div id="host"></div>'
    bindUnits(() => ({ from: '2026-11-01' }))
  })
  afterEach(() => { vi.mocked(fetchRows).mockReset(); vi.mocked(postNote).mockReset(); $('#units-dialog').close() })

  const open = async () => {
    $('#host').innerHTML = '<button type="button" data-units="verify.coverage">Show</button>'
    $('[data-units]').click()
    await vi.waitFor(() => expect($('[data-note-row]')).not.toBeNull())
  }

  it('Note opens a form under the row; Save posts the trimmed text and the panel reloads with the note', async () => {
    vi.mocked(fetchRows).mockResolvedValueOnce(body()).mockResolvedValueOnce(body([{ id: 'n-1', note: 'VPN was down', at: '2026-11-18T10:00:00.000Z' }]))
    vi.mocked(postNote).mockResolvedValue({ status: 200, body: { written: 1, labels: [] } })
    await open()
    $('[data-note-row]').click()
    const text = $('[data-note-form="verify:BCIN-1"] textarea')
    expect(text).not.toBeNull()
    text.value = '  VPN was down  '
    $('[data-note-save]').click()
    await vi.waitFor(() => expect($('.units-note')).not.toBeNull())
    expect(postNote).toHaveBeenCalledWith('verify:BCIN-1', 'VPN was down')
    expect(fetchRows).toHaveBeenLastCalledWith('verify.coverage', { from: '2026-11-01' })
    expect($('.units-note').textContent).toContain('VPN was down')
  })

  it('a sort changed while the note saves is kept after the reload; the TC detail is posted', async () => {
    vi.mocked(fetchRows).mockResolvedValueOnce({ ...body(), hits: [{ ...unit(), noteDetail: 'BCIN-1_03' }] })
      .mockResolvedValueOnce(body([{ id: 'n-1', note: 'kept', at: '2026-11-18T10:00:00.000Z' }]))
    let finish
    vi.mocked(postNote).mockReturnValue(new Promise((resolve) => { finish = resolve }))
    await open()
    $('[data-note-row]').click()
    $('[data-note-form] textarea').value = 'kept'
    $('[data-note-save]').click()
    $('[data-sort-table="units-hits"][data-sort-column="date"]').click()
    finish({ status: 200, body: { written: 1, labels: [] } })
    await vi.waitFor(() => expect($('.units-note')).not.toBeNull())
    expect(postNote).toHaveBeenCalledWith('verify:BCIN-1', 'kept', 'BCIN-1_03')
    expect($('[data-sort-table="units-hits"][data-sort-column="date"]').closest('th').getAttribute('aria-sort')).not.toBe('none')
  })

  it('Save is disabled while the note is being posted, so a double click writes one note', async () => {
    vi.mocked(fetchRows).mockResolvedValue(body())
    let finish
    vi.mocked(postNote).mockReturnValue(new Promise((resolve) => { finish = resolve }))
    await open()
    $('[data-note-row]').click()
    $('[data-note-form] textarea').value = 'once'
    $('[data-note-save]').click()
    $('[data-note-save]').click()
    expect(postNote).toHaveBeenCalledTimes(1)
    finish({ status: 500, body: { error: 'SERVER_ERROR' } })
    await vi.waitFor(() => expect($('[data-note-save]').disabled).toBe(false))
  })

  it('a refused save keeps the form and says why; Cancel removes it; an empty note is not sent', async () => {
    vi.mocked(fetchRows).mockResolvedValue(body())
    vi.mocked(postNote).mockResolvedValue({ status: 403, body: { error: 'READ_ONLY' } })
    await open()
    $('[data-note-row]').click()
    $('[data-note-save]').click()
    expect(postNote).not.toHaveBeenCalled()
    expect($('[data-note-status]').textContent).toContain('Write a note first')
    $('[data-note-form] textarea').value = 'x'
    $('[data-note-save]').click()
    await vi.waitFor(() => expect($('[data-note-status]').textContent).toContain('READ_ONLY'))
    $('[data-note-cancel]').click()
    expect($('[data-note-form]')).toBeNull()
  })
})
