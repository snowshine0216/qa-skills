// The Schedule panel on the Automation review tab (SPEC-scheduler "Owner change 2026-11-19"): one
// row per profile with an on/off switch, weekday boxes, a time, the next run, the last result and
// the trigger with its last fire (F2: the Grok bot). Pure HTML from GET /api/schedule rows.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  lastResultText, nextRunText, sameSettings, scheduleRowHtml, scheduleSection, withScheduleRow,
} from '../../../ui/js/render/schedulePanel.js'

const row = (over = {}) => ({
  profile: 'afternoon', timeZone: 'Asia/Shanghai', settings: { enabled: true, days: ['mon', 'wed', 'fri'], at: '13:30' }, settingsFrom: 'default',
  trigger: 'grok-bot', lastFire: { at: '2026-11-19T07:00:01Z', source: 'fires', trigger: 'grok-bot', state: 'skipped', reason: 'not-due', session: null, runId: null },
  scheduledShPresent: true, nextSlot: '2026-11-20T05:30:00Z',
  lastLines: [{ slot: '2026-11-18T05:30:00Z', state: 'rendered', reason: null, endedAt: '2026-11-18T06:10:00Z' }], ...over,
})
const checked = (html, day) => new RegExp(`data-schedule-day="${day}"[^>]*checked`).test(html)

describe('scheduleRowHtml: enabled', () => {
  const html = scheduleRowHtml(row())

  it('an on switch, the enabled weekdays checked, the time, each with a label', () => {
    expect(html).toMatch(/<input type="checkbox" role="switch" id="sched-afternoon-enabled" data-schedule-field="enabled" checked>/)
    expect(html).toContain('<label for="sched-afternoon-enabled">Scheduled runs <span class="schedule-state" aria-hidden="true">on</span></label>')
    expect(['mon', 'wed', 'fri'].every((d) => checked(html, d))).toBe(true)
    expect(['tue', 'thu', 'sat', 'sun'].some((d) => checked(html, d))).toBe(false)
    expect(html).toContain('aria-label="Monday"')
    expect(html).toMatch(/<input type="time" id="sched-afternoon-at" data-schedule-field="at" value="13:30"/)
    expect(html).toContain('<label for="sched-afternoon-at">Time</label>')
  })

  it('the controls are a group named by the profile heading (rows repeat the same labels)', () => {
    expect(html).toContain('<h3 id="sched-afternoon-title">afternoon</h3>')
    expect(html).toContain('<div class="schedule-controls" role="group" aria-labelledby="sched-afternoon-title">')
  })

  it('the next run in the profile time zone, the last result and the trigger with its last fire (F2)', () => {
    expect(html).toContain('Fri 20 Nov, 13:30 (Asia/Shanghai)')
    expect(html).toContain('rendered')
    expect(html).toContain('<dt>Trigger</dt><dd>Grok bot — last fire Thu 19 Nov, 15:00 (not-due)</dd>')
    expect(html).not.toMatch(/LaunchAgent|install/)
    expect(html).not.toContain('scheduled.sh')
  })

  it('Save starts disabled (nothing changed) and the feedback is a live region', () => {
    expect(html).toMatch(/<button type="button" class="ghost-button schedule-save" data-schedule-save="afternoon" disabled>Save<\/button>/)
    expect(html).toContain('role="status"')
  })

  it('keeps the saved settings on the row for change detection', () => {
    expect(html).toContain('data-schedule-saved="{&quot;enabled&quot;:true,&quot;days&quot;:[&quot;mon&quot;,&quot;wed&quot;,&quot;fri&quot;],&quot;at&quot;:&quot;13:30&quot;}"')
  })
})

describe('scheduleRowHtml: other states', () => {
  it('disabled: the switch off and no next run', () => {
    const html = scheduleRowHtml(row({ settings: { enabled: false, days: ['mon'], at: '13:30' }, nextSlot: null }))
    expect(html).toMatch(/data-schedule-field="enabled">/)
    expect(html).toContain('Off · no run scheduled')
  })

  it('never ran: "no runs yet"', () => {
    expect(scheduleRowHtml(row({ lastLines: [] }))).toContain('no runs yet')
  })

  it('no fire yet, and scheduled.sh missing: both said, no install command', () => {
    const html = scheduleRowHtml(row({ lastFire: null, scheduledShPresent: false }))
    expect(html).toContain('Grok bot — no fire yet')
    expect(html).toContain('scheduled.sh is missing')
    expect(html).not.toMatch(/LaunchAgent|schedule install/)
  })

  it('a fire that ran a session shows its state', () => {
    const lastFire = { at: '2026-11-19T05:30:02Z', source: 'schedule-log', trigger: 'grok-bot', state: 're-rendered', session: 'B', runId: 'afternoon:2026-11-19' }
    expect(scheduleRowHtml(row({ lastFire }))).toContain('Grok bot — last fire Thu 19 Nov, 13:30 (re-rendered)')
  })

  it('read-only: every control disabled', () => {
    const html = scheduleRowHtml(row(), { readOnly: true })
    expect(html.match(/<input [^>]*disabled/g)).toHaveLength(9)
    expect(html).toMatch(/data-schedule-save="afternoon" disabled/)
  })

  it('feedback after a save', () => {
    expect(scheduleRowHtml(row(), { feedback: { ok: true, text: 'Saved.' } })).toMatch(/class="schedule-feedback ok"[^>]*>Saved\.</)
    expect(scheduleRowHtml(row(), { feedback: { ok: false, text: 'Could not save: x' } })).toMatch(/class="schedule-feedback fail"[^>]*>Could not save: x</)
  })

  it('a row the server could not read shows its error', () => {
    const html = scheduleRowHtml({ profile: 'afternoon', error: 'INVALID_SCHEDULE_SETTINGS', errors: ['L1: <bad>'] })
    expect(html).toContain('Could not read the schedule: INVALID_SCHEDULE_SETTINGS')
    expect(html).toContain('L1: &lt;bad&gt;')
    expect(html).not.toContain('data-schedule-save')
  })
})

describe('scheduleSection', () => {
  it('a heading, one row per profile, and a read-only note only when read-only', () => {
    const rows = [row(), row({ profile: 'reporteditor' })]
    const html = scheduleSection({ rows, readOnly: false })
    expect(html).toContain('<h2 id="h-schedule">Schedule</h2>')
    expect(html.match(/data-schedule-row=/g)).toHaveLength(2)
    expect(html).not.toContain('Read-only view')
    expect(scheduleSection({ rows, readOnly: true })).toContain('Read-only view: schedule changes are taken only on the machine that runs the scorecard.')
  })

  it('a load error is said, not hidden', () => {
    expect(scheduleSection({ error: 'HTTP 500' })).toContain('Could not load the schedule: HTTP 500')
  })
})

describe('helpers', () => {
  it('nextRunText / lastResultText', () => {
    expect(nextRunText(row())).toBe('Fri 20 Nov, 13:30 (Asia/Shanghai)')
    expect(nextRunText(row({ settings: { enabled: false, days: [], at: '13:30' }, nextSlot: null }))).toBe('Off · no run scheduled')
    expect(lastResultText([])).toBe('no runs yet')
    expect(lastResultText([{ slot: '2026-11-18T05:30:00Z', state: 'skipped', reason: 'not-due' }], 'Asia/Shanghai')).toBe('skipped (not-due) · Wed 18 Nov, 13:30')
  })

  it('sameSettings ignores day order', () => {
    expect(sameSettings({ enabled: true, days: ['wed', 'mon'], at: '13:30' }, { enabled: true, days: ['mon', 'wed'], at: '13:30' })).toBe(true)
    expect(sameSettings({ enabled: true, days: ['mon'], at: '13:30' }, { enabled: false, days: ['mon'], at: '13:30' })).toBe(false)
    expect(sameSettings({ enabled: true, days: ['mon'], at: '13:30' }, { enabled: true, days: ['mon'], at: '14:00' })).toBe(false)
  })

  it('withScheduleRow replaces one profile row and leaves the input alone', () => {
    const schedule = Object.freeze({ rows: Object.freeze([row(), row({ profile: 'reporteditor' })]), readOnly: false })
    const next = withScheduleRow(schedule, row({ settings: { enabled: false, days: ['mon'], at: '13:30' } }))
    expect(next.rows.map((r) => [r.profile, r.settings.enabled])).toEqual([['afternoon', false], ['reporteditor', true]])
    expect(schedule.rows[0].settings.enabled).toBe(true)
  })
})

describe('page wiring', () => {
  const read = (path) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8')

  it('index.html loads the panel styles; main.js binds the controller and keeps its loaded rows current', () => {
    expect(read('../../../ui/index.html')).toContain('<link rel="stylesheet" href="styles/schedule.css">')
    const main = read('../../../ui/js/main.js')
    expect(main).toContain('bindSchedule({ onSaved')
    expect(main).toContain('withScheduleRow')
  })

  it('the panel wraps at 390 px: rows, weekdays and facts wrap instead of overflowing', () => {
    const css = read('../../../ui/styles/schedule.css')
    expect(css).toMatch(/\.schedule-day-list \{[^}]*flex-wrap: wrap/)
    expect(css).toMatch(/@media \(max-width: 640px\)/)
  })
})
