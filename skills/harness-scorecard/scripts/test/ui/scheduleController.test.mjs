// @vitest-environment jsdom
// Schedule panel behaviour (T23b): Save is enabled only while a row differs from its saved settings;
// a save posts { profile, enabled, days, at } and repaints the row from the server's new status with
// feedback. The network helper (api.js) is the only mock; the panel renders for real.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

vi.mock('../../../ui/js/api.js', () => ({ saveSchedule: vi.fn() }))

const { saveSchedule } = await import('../../../ui/js/api.js')
const { bindSchedule } = await import('../../../ui/js/scheduleController.js')
const { scheduleSection } = await import('../../../ui/js/render/schedulePanel.js')

const row = (over = {}) => ({
  profile: 'afternoon', timeZone: 'Asia/Shanghai', settings: { enabled: true, days: ['mon', 'wed', 'fri'], at: '13:30' },
  installed: false, loaded: false, scheduledShPresent: false, nextSlot: '2026-11-20T05:30:00Z', lastLines: [], ...over,
})

const $ = (selector) => document.querySelector(selector)
const save = () => $('[data-schedule-save="afternoon"]')
const feedback = () => $('[data-schedule-feedback="afternoon"]')
const flip = (selector) => { const box = $(selector); box.checked = !box.checked; box.dispatchEvent(new Event('change', { bubbles: true })) }
const settle = () => new Promise((r) => setTimeout(r, 0))

describe('schedule controller (jsdom)', () => {
  const saved = []
  beforeAll(() => {
    globalThis.CSS ??= { escape: (value) => String(value).replace(/["\\]/g, '\\$&') }
    bindSchedule({ onSaved: (r) => saved.push(r) })
  })
  afterEach(() => { document.body.innerHTML = ''; saved.length = 0; vi.mocked(saveSchedule).mockReset() })

  const paint = (readOnly = false) => { document.body.innerHTML = scheduleSection({ rows: [row()], readOnly }) }

  it('Save follows the difference from the saved settings', () => {
    paint()
    expect(save().disabled).toBe(true)
    flip('[data-schedule-day="tue"]')
    expect(save().disabled).toBe(false)
    flip('[data-schedule-day="tue"]')
    expect(save().disabled).toBe(true)
    const at = $('[data-schedule-field="at"]')
    at.value = '14:00'
    at.dispatchEvent(new Event('input', { bubbles: true }))
    expect(save().disabled).toBe(false)
  })

  it('a save posts the row and repaints it from the new status, saying so', async () => {
    paint()
    vi.mocked(saveSchedule).mockResolvedValue({ status: 200, body: { status: row({ settings: { enabled: false, days: ['mon', 'wed', 'fri'], at: '13:30' }, nextSlot: null }), reloaded: false } })
    flip('[data-schedule-field="enabled"]')
    save().click()
    await settle()
    expect(saveSchedule).toHaveBeenCalledWith({ profile: 'afternoon', enabled: false, days: ['mon', 'wed', 'fri'], at: '13:30' })
    expect(feedback().textContent).toBe('Saved.')
    expect($('[data-schedule-field="enabled"]').checked).toBe(false)
    expect(save().disabled).toBe(true)
    expect(saved.map((r) => r.settings.enabled)).toEqual([false])
  })

  it('a refused save keeps the edits, says why and allows another try', async () => {
    paint()
    vi.mocked(saveSchedule).mockResolvedValue({ status: 400, body: { error: 'INVALID_SETTINGS', errors: ['days: must name at least one weekday when enabled'] } })
    ;['mon', 'wed', 'fri'].forEach((d) => flip(`[data-schedule-day="${d}"]`))
    save().click()
    await settle()
    expect(feedback().textContent).toBe('Could not save: INVALID_SETTINGS (days: must name at least one weekday when enabled)')
    expect(feedback().classList.contains('fail')).toBe(true)
    expect($('[data-schedule-day="mon"]').checked).toBe(false)
    expect(save().disabled).toBe(false)
    expect(saved).toEqual([])
  })

  it('a network failure is said too', async () => {
    paint()
    vi.mocked(saveSchedule).mockRejectedValue(new Error('Failed to fetch'))
    flip('[data-schedule-day="sat"]')
    save().click()
    await settle()
    expect(feedback().textContent).toBe('Could not save: Failed to fetch')
  })

  it('read-only rows never enable Save', () => {
    paint(true)
    flip('[data-schedule-day="tue"]')
    expect(save().disabled).toBe(true)
  })
})
