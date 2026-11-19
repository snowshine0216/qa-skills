// schedule-settings.jsonl I/O: read every line (an invalid line is an error), append one validated
// line. Real temp dirs, no mocks.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { scheduleSettingsPath } from '../../qa-review/dataRoot.mjs'
import { appendSettingsLine, parseSettingsLines, readSettingsLines } from '../settingsIo.mjs'

const line = (over = {}) => ({
  profile: 'afternoon', enabled: true, days: ['mon', 'wed', 'fri'], at: '13:30', changedAt: '2026-11-19T08:00:00Z', by: 'cli', ...over,
})

describe('parseSettingsLines (pure)', () => {
  it('blank lines are skipped; a bad line names its line number', () => {
    expect(parseSettingsLines(`${JSON.stringify(line())}\n\n`)).toEqual({ ok: true, lines: [line()] })
    const out = parseSettingsLines(`${JSON.stringify(line())}\nnope\n${JSON.stringify(line({ by: 'x' }))}\n`)
    expect(out.ok).toBe(false)
    expect(out.errors[0]).toMatch(/^schedule-settings\.jsonl:L2: not JSON/)
    expect(out.errors[1]).toMatch(/^schedule-settings\.jsonl:L3: by:/)
  })
})

describe('schedule-settings.jsonl I/O', () => {
  let root
  beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'sched-settings-')) })
  afterEach(() => rmSync(root, { recursive: true, force: true }))

  it('a missing file is no lines', async () => {
    expect(await readSettingsLines(root)).toEqual({ ok: true, exists: false, path: scheduleSettingsPath(root), lines: [] })
  })

  it('append creates the registry directory, writes one line (0600) and reads back in order', async () => {
    expect(await appendSettingsLine(root, line())).toEqual({ ok: true, path: scheduleSettingsPath(root), line: line() })
    await appendSettingsLine(root, line({ enabled: false, changedAt: '2026-11-20T00:00:00Z', by: 'scorecard' }))
    const read = await readSettingsLines(root)
    expect(read).toMatchObject({ ok: true, exists: true })
    expect(read.lines.map((l) => [l.enabled, l.by])).toEqual([[true, 'cli'], [false, 'scorecard']])
    expect(statSync(scheduleSettingsPath(root)).mode & 0o777).toBe(0o600)
  })

  it('an invalid line is refused and nothing is written', async () => {
    const out = await appendSettingsLine(root, line({ days: [] }))
    expect(out.ok).toBe(false)
    expect(out.errors[0]).toMatch(/^days:/)
    expect((await readSettingsLines(root)).exists).toBe(false)
  })

  it('a file without a trailing newline still gets whole lines', async () => {
    const path = scheduleSettingsPath(root)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, JSON.stringify(line()))
    await appendSettingsLine(root, line({ at: '14:00' }))
    expect(readFileSync(path, 'utf8').split('\n').filter(Boolean)).toHaveLength(2)
  })

  it('an invalid line in the file is an error of the read', async () => {
    const path = scheduleSettingsPath(root)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, '{"profile":"afternoon"}\n')
    const out = await readSettingsLines(root)
    expect(out.ok).toBe(false)
    expect(out.errors[0]).toMatch(/^schedule-settings\.jsonl:L1:/)
  })
})
