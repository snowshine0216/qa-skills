// `schedule status|set` (SPEC-scheduler "Owner change 2026-11-19", "F2": no LaunchAgent, the Grok bot
// triggers scheduled.sh) over a temp data root (QA_SKILLS_MAIN_ROOT) and a fixed clock.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { scheduleFiresPath, scheduleLogPath, scheduleSettingsPath } from '../../../../../lib/qa-review/dataRoot.mjs'
import { scheduleCommand } from '../../lib/cli/schedule.mjs'
import { main } from '../../run.mjs'

let home, root, deps

beforeEach(() => {
  home = realpathSync(mkdtempSync(join(tmpdir(), 'ar-sched-home-')))
  root = join(home, 'primary')
  deps = {
    env: { QA_SKILLS_MAIN_ROOT: root, PATH: '/usr/bin', HTTPS_PROXY: 'http://p:1' },
    now: () => new Date('2026-11-17T04:00:00.123Z'), // Tue 12:00 Asia/Shanghai
  }
})
afterEach(() => rmSync(home, { recursive: true, force: true }))

const run = (...argv) => scheduleCommand(argv, deps)
const settingsLines = () => readFileSync(scheduleSettingsPath(root), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
const writeLines = (path, lines) => {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, lines.map((l) => (typeof l === 'string' ? l : JSON.stringify(l))).join('\n') + '\n')
}

describe('schedule install / uninstall (removed in F2)', () => {
  it.each(['install', 'uninstall'])('%s is a usage error: the Grok bot triggers scheduled runs, nothing is installed', async (action) => {
    const out = await run(action, '--profile', 'customapp')
    expect(out).toMatchObject({ exitCode: 1, command: 'schedule', error: 'USAGE', errors: [`unknown action ${action}`] })
    expect(out.usage).not.toMatch(/install/)
    expect(existsSync(join(home, 'Library'))).toBe(false)
  })
})

describe('schedule set', () => {
  it('appends one settings line by cli at the clock time', async () => {
    const out = await run('set', '--profile', 'customapp', '--days', 'thu,tue')
    expect(out).toMatchObject({ exitCode: 0, command: 'schedule set', profile: 'customapp', settings: { enabled: true, days: ['tue', 'thu'], at: '13:30' } })
    expect(settingsLines()).toEqual([{ profile: 'customapp', enabled: true, days: ['tue', 'thu'], at: '13:30', changedAt: '2026-11-17T04:00:00Z', by: 'cli' }])
  })

  it('--by scorecard records the scorecard as the changer', async () => {
    expect(await run('set', '--profile', 'customapp', '--disable', '--by', 'scorecard')).toMatchObject({ exitCode: 0, line: { by: 'scorecard', enabled: false } })
    expect(settingsLines()).toEqual([{ profile: 'customapp', enabled: false, days: ['mon', 'wed', 'fri'], at: '13:30', changedAt: '2026-11-17T04:00:00Z', by: 'scorecard' }])
  })

  it('a new time rewrites nothing outside the settings file (F2): no plist, no reload field', async () => {
    const out = await run('set', '--profile', 'customapp', '--at', '14:00', '--enable')
    expect(out).toMatchObject({ exitCode: 0, settings: { enabled: true, at: '14:00' } })
    expect(out).not.toHaveProperty('reloaded')
    expect(settingsLines().at(-1)).toMatchObject({ at: '14:00' })
    expect(existsSync(join(home, 'Library'))).toBe(false)
  })

  it('settings that do not validate are refused and nothing is written', async () => {
    writeLines(scheduleSettingsPath(root), [{ profile: 'customapp', enabled: false, days: [], at: '13:30', changedAt: '2026-11-16T00:00:00Z', by: 'scorecard' }])
    const out = await run('set', '--profile', 'customapp', '--enable')
    expect(out).toMatchObject({ exitCode: 1, error: 'INVALID_SETTINGS' })
    expect(out.errors[0]).toMatch(/^days:/)
    expect(settingsLines()).toHaveLength(1)
  })
})

describe('schedule status', () => {
  it('no settings, no fire yet: the default settings, the Grok-bot trigger, no last fire, the next slot and no log lines', async () => {
    const out = await run('status', '--profile', 'customapp')
    expect(out).toMatchObject({
      exitCode: 0, command: 'schedule status', profile: 'customapp', timeZone: 'Asia/Shanghai',
      settings: { enabled: true, days: ['mon', 'wed', 'fri'], at: '13:30' }, settingsFrom: 'default',
      trigger: 'grok-bot', lastFire: null, programExists: true,
      latestSlot: '2026-11-16T05:30:00Z', nextSlot: '2026-11-18T05:30:00Z',
      scheduleLog: { path: scheduleLogPath(root), lines: [], invalid: 0 },
    })
    expect(out.program).toMatch(/skills\/automation-review\/scripts\/scheduled\.sh$/)
    expect(out).not.toHaveProperty('agent')
    expect(out.note).toBeUndefined()
  })

  it('a missing scheduled.sh gets a note naming the Grok bot', async () => {
    const program = join(home, 'scheduled.sh')
    expect(await scheduleCommand(['status', '--profile', 'customapp'], { ...deps, program })).toMatchObject({ program, programExists: false, note: expect.stringMatching(/Grok bot/) })
  })

  it('last fire: the newest of the schedule-log and the profile fire log (not-due fires live only there)', async () => {
    const line = (startedAt, over = {}) => ({ slot: '2026-11-16T05:30:00Z', profile: 'customapp', runId: null, session: null, startedAt, endedAt: startedAt, state: 'skipped', exitCode: 0, trigger: 'grok-bot', ...over })
    writeLines(scheduleLogPath(root), [line('2026-11-16T05:30:05Z', { reason: 'lock-held' })])
    writeLines(scheduleFiresPath(root, 'customapp'), [line('2026-11-16T07:00:01Z', { reason: 'not-due' }), line('2026-11-17T03:00:01Z', { reason: 'not-due' })])
    writeLines(scheduleFiresPath(root, 'reporteditor'), [line('2026-11-17T03:30:00Z', { profile: 'reporteditor', reason: 'not-due' })])
    expect((await run('status', '--profile', 'customapp')).lastFire).toEqual({ at: '2026-11-17T03:00:01Z', source: 'fires', trigger: 'grok-bot', state: 'skipped', reason: 'not-due', session: null, runId: null })
  })

  it('shows the latest settings line and the last 3 log lines of the profile', async () => {
    await run('set', '--profile', 'customapp', '--days', 'tue')
    const line = (slot, over = {}) => ({ slot, profile: 'customapp', runId: null, session: null, startedAt: slot, endedAt: slot, state: 'skipped', exitCode: 0, reason: 'not-due', ...over })
    writeLines(scheduleLogPath(root), [
      line('2026-11-10T05:30:00Z'), line('2026-11-11T05:30:00Z'), line('2026-11-12T05:30:00Z', { profile: 'reporteditor' }),
      line('2026-11-13T05:30:00Z'), 'not json', line('2026-11-14T05:30:00Z'),
    ])
    const out = await run('status', '--profile', 'customapp')
    expect(out).toMatchObject({
      settings: { enabled: true, days: ['tue'], at: '13:30' }, settingsFrom: { changedAt: '2026-11-17T04:00:00Z', by: 'cli' },
      nextSlot: '2026-11-17T05:30:00Z', lastFire: { at: '2026-11-14T05:30:00Z', source: 'schedule-log' },
      scheduleLog: { invalid: 1 },
    })
    expect(out.scheduleLog.lines.map((l) => l.slot)).toEqual(['2026-11-11T05:30:00Z', '2026-11-13T05:30:00Z', '2026-11-14T05:30:00Z'])
  })

  it('disabled: no next slot', async () => {
    await run('set', '--profile', 'customapp', '--disable')
    expect(await run('status', '--profile', 'customapp')).toMatchObject({ settings: { enabled: false }, nextSlot: null, latestSlot: null })
  })

  it('an invalid settings file is an error, not a silent default', async () => {
    writeLines(scheduleSettingsPath(root), ['{"profile":"customapp"}'])
    expect(await run('status', '--profile', 'customapp')).toMatchObject({ exitCode: 1, error: 'INVALID_SCHEDULE_SETTINGS' })
  })
})

describe('schedule: usage and profiles', () => {
  it('a usage error and an unknown profile exit 1', async () => {
    expect(await run('status')).toMatchObject({ exitCode: 1, command: 'schedule', error: 'USAGE' })
    expect(await run('status', '--profile', 'nope')).toMatchObject({ exitCode: 1, command: 'schedule', error: 'UNKNOWN_PROFILE' })
  })

  it('run.mjs routes the schedule verb and prints one JSON line', async () => {
    const written = []
    const code = await main(['schedule', 'status', '--profile', 'reporteditor'], deps, (s) => written.push(s))
    expect(code).toBe(0)
    expect(JSON.parse(written.join(''))).toMatchObject({ apiVersion: 'automation-review/v1', command: 'schedule status', profile: 'reporteditor', settings: { at: '10:00' } })
  })
})
