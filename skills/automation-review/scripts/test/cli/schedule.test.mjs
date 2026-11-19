// `schedule install|status|uninstall|set` (SPEC-scheduler "Install", "Owner change 2026-11-19") over a
// temp HOME and a temp data root (QA_SKILLS_MAIN_ROOT), with a fake launchctl and a fixed clock.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { scheduleLogPath, scheduleSettingsPath } from '../../../../../lib/qa-review/dataRoot.mjs'
import { scheduleCommand } from '../../lib/cli/schedule.mjs'
import { main } from '../../run.mjs'

const LABEL = 'com.qa-skills.automation-review.afternoon'
let home, root, calls, deps

beforeEach(() => {
  home = realpathSync(mkdtempSync(join(tmpdir(), 'ar-sched-home-')))
  root = join(home, 'primary')
  calls = []
  deps = {
    env: { QA_SKILLS_MAIN_ROOT: root, PATH: '/usr/bin', HTTPS_PROXY: 'http://p:1' }, home, uid: 501,
    now: () => new Date('2026-11-17T04:00:00.123Z'), // Tue 12:00 Asia/Shanghai
    launchctl: (args) => { calls.push(args); return { status: args[0] === 'print' ? (existsSync(plist()) ? 0 : 113) : 0, stdout: '', stderr: '' } },
  }
})
afterEach(() => rmSync(home, { recursive: true, force: true }))

const plist = () => join(home, 'Library', 'LaunchAgents', `${LABEL}.plist`)
const wrapper = () => join(home, 'Library', 'Application Support', 'qa-skills', 'automation-review', 'afternoon.sh')
const run = (...argv) => scheduleCommand(argv, deps)
const settingsLines = () => readFileSync(scheduleSettingsPath(root), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
const writeLines = (path, lines) => {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, lines.map((l) => (typeof l === 'string' ? l : JSON.stringify(l))).join('\n') + '\n')
}

describe('schedule install / uninstall', () => {
  it('install writes the wrapper and the plist at the profile time, boots out any old agent, then bootstraps it', async () => {
    const out = await run('install', '--profile', 'afternoon')
    expect(out).toMatchObject({
      exitCode: 0, command: 'schedule install', profile: 'afternoon', installed: true, label: LABEL, plist: plist(), wrapper: wrapper(), at: '13:30',
      logs: { out: join(root, 'output', 'automation-review', 'logs', 'afternoon.out.log'), err: join(root, 'output', 'automation-review', 'logs', 'afternoon.err.log') },
    })
    expect(out.program).toMatch(/skills\/automation-review\/scripts\/scheduled\.sh$/)
    expect(readFileSync(plist(), 'utf8')).toMatch(/<integer>13<\/integer>\s*<key>Minute<\/key>\s*<integer>30<\/integer>/)
    expect(readFileSync(wrapper(), 'utf8')).toContain(`'${out.program.replace(/scheduled\.sh$/, 'scheduledEntry.mjs')}' afternoon`) // node entry (TCC, pilot 2026-11-19)
    expect(existsSync(join(root, 'output', 'automation-review', 'logs'))).toBe(true)
    expect(calls).toEqual([['bootout', `gui/501/${LABEL}`], ['bootstrap', 'gui/501', plist()]])
  })

  it('install points at the committed scheduled.sh (T24); a missing program gets a note', async () => {
    const committed = await run('install', '--profile', 'afternoon')
    expect(committed).toMatchObject({ programExists: true })
    expect(committed.note).toBeUndefined()
    const program = join(home, 'scheduled.sh')
    expect(await scheduleCommand(['install', '--profile', 'afternoon'], { ...deps, program })).toMatchObject({ program, programExists: false, note: expect.stringMatching(/scheduled\.sh/) })
    writeFileSync(program, '#!/bin/bash\n')
    const out = await scheduleCommand(['install', '--profile', 'afternoon'], { ...deps, program })
    expect(out).toMatchObject({ program, programExists: true })
    expect(out.note).toBeUndefined()
  })

  it('install uses the settings in effect (a time set earlier)', async () => {
    await run('set', '--profile', 'afternoon', '--at', '15:05')
    await run('install', '--profile', 'afternoon')
    expect(readFileSync(plist(), 'utf8')).toMatch(/<integer>15<\/integer>\s*<key>Minute<\/key>\s*<integer>5<\/integer>/)
  })

  it('a failed bootstrap is an environment error', async () => {
    const failing = { ...deps, launchctl: (args) => ({ status: args[0] === 'bootstrap' ? 5 : 0, stdout: '', stderr: 'Bootstrap failed: 5' }) }
    expect(await scheduleCommand(['install', '--profile', 'afternoon'], failing)).toMatchObject({ exitCode: 2, error: 'LAUNCHCTL_BOOTSTRAP_FAILED' })
  })

  it('uninstall boots the agent out and removes the plist and the wrapper', async () => {
    await run('install', '--profile', 'afternoon')
    expect(await run('uninstall', '--profile', 'afternoon')).toMatchObject({ exitCode: 0, command: 'schedule uninstall', installed: false })
    expect(existsSync(plist())).toBe(false)
    expect(existsSync(wrapper())).toBe(false)
    expect(calls.at(-1)).toEqual(['bootout', `gui/501/${LABEL}`])
  })
})

describe('schedule set', () => {
  it('appends one settings line by cli at the clock time; no agent → nothing to reload', async () => {
    const out = await run('set', '--profile', 'afternoon', '--days', 'thu,tue')
    expect(out).toMatchObject({ exitCode: 0, command: 'schedule set', profile: 'afternoon', settings: { enabled: true, days: ['tue', 'thu'], at: '13:30' }, reloaded: false })
    expect(settingsLines()).toEqual([{ profile: 'afternoon', enabled: true, days: ['tue', 'thu'], at: '13:30', changedAt: '2026-11-17T04:00:00Z', by: 'cli' }])
    expect(calls).toEqual([])
  })

  it('--by scorecard records the scorecard as the changer', async () => {
    expect(await run('set', '--profile', 'afternoon', '--disable', '--by', 'scorecard')).toMatchObject({ exitCode: 0, line: { by: 'scorecard', enabled: false } })
    expect(settingsLines()).toEqual([{ profile: 'afternoon', enabled: false, days: ['mon', 'wed', 'fri'], at: '13:30', changedAt: '2026-11-17T04:00:00Z', by: 'scorecard' }])
  })

  it('a new time with the agent installed rewrites and reloads the plist; days or enable alone do not', async () => {
    await run('install', '--profile', 'afternoon')
    calls.length = 0
    expect(await run('set', '--profile', 'afternoon', '--disable')).toMatchObject({ settings: { enabled: false }, reloaded: false })
    expect(calls).toEqual([])
    expect(await run('set', '--profile', 'afternoon', '--at', '14:00', '--enable')).toMatchObject({ settings: { enabled: true, at: '14:00' }, reloaded: true })
    expect(readFileSync(plist(), 'utf8')).toMatch(/<integer>14<\/integer>\s*<key>Minute<\/key>\s*<integer>0<\/integer>/)
    expect(calls).toEqual([['bootout', `gui/501/${LABEL}`], ['bootstrap', 'gui/501', plist()]])
  })

  it('settings that do not validate are refused and nothing is written', async () => {
    writeLines(scheduleSettingsPath(root), [{ profile: 'afternoon', enabled: false, days: [], at: '13:30', changedAt: '2026-11-16T00:00:00Z', by: 'scorecard' }])
    const out = await run('set', '--profile', 'afternoon', '--enable')
    expect(out).toMatchObject({ exitCode: 1, error: 'INVALID_SETTINGS' })
    expect(out.errors[0]).toMatch(/^days:/)
    expect(settingsLines()).toHaveLength(1)
  })
})

describe('schedule status', () => {
  it('no settings, no agent: the default settings, not installed, the next slot and no log lines', async () => {
    const out = await run('status', '--profile', 'afternoon')
    expect(out).toMatchObject({
      exitCode: 0, command: 'schedule status', profile: 'afternoon', timeZone: 'Asia/Shanghai',
      settings: { enabled: true, days: ['mon', 'wed', 'fri'], at: '13:30' }, settingsFrom: 'default',
      agent: { label: LABEL, installed: false, loaded: false, plist: plist(), programExists: true },
      latestSlot: '2026-11-16T05:30:00Z', nextSlot: '2026-11-18T05:30:00Z',
      scheduleLog: { path: scheduleLogPath(root), lines: [], invalid: 0 },
    })
    expect(out.note).toBeUndefined()
  })

  it('shows the latest settings line, the agent state and the last 3 log lines of the profile', async () => {
    await run('set', '--profile', 'afternoon', '--days', 'tue')
    await run('install', '--profile', 'afternoon')
    const line = (slot, over = {}) => ({ slot, profile: 'afternoon', runId: null, session: null, startedAt: slot, endedAt: slot, state: 'skipped', exitCode: 0, reason: 'not-due', ...over })
    writeLines(scheduleLogPath(root), [
      line('2026-11-10T05:30:00Z'), line('2026-11-11T05:30:00Z'), line('2026-11-12T05:30:00Z', { profile: 'reporteditor' }),
      line('2026-11-13T05:30:00Z'), 'not json', line('2026-11-14T05:30:00Z'),
    ])
    const out = await run('status', '--profile', 'afternoon')
    expect(out).toMatchObject({
      settings: { enabled: true, days: ['tue'], at: '13:30' }, settingsFrom: { changedAt: '2026-11-17T04:00:00Z', by: 'cli' },
      agent: { installed: true, loaded: true }, nextSlot: '2026-11-17T05:30:00Z',
      scheduleLog: { invalid: 1 },
    })
    expect(out.scheduleLog.lines.map((l) => l.slot)).toEqual(['2026-11-11T05:30:00Z', '2026-11-13T05:30:00Z', '2026-11-14T05:30:00Z'])
  })

  it('disabled: no next slot', async () => {
    await run('set', '--profile', 'afternoon', '--disable')
    expect(await run('status', '--profile', 'afternoon')).toMatchObject({ settings: { enabled: false }, nextSlot: null, latestSlot: null })
  })

  it('an invalid settings file is an error, not a silent default', async () => {
    writeLines(scheduleSettingsPath(root), ['{"profile":"afternoon"}'])
    expect(await run('status', '--profile', 'afternoon')).toMatchObject({ exitCode: 1, error: 'INVALID_SCHEDULE_SETTINGS' })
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
