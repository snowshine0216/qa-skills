import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../test-support/childTimeouts.mjs'
import { appendEffort, readEffort } from '../effortIo.mjs'
import { buildEffortEntry, EFFORT_FILE } from '../effort.mjs'
import { main } from '../cli/effort.mjs'

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const runDir = () => { const d = join(mkdtempSync(join(tmpdir(), 'effort-')), 'run'); mkdirSync(d); return d }
const entry = (minutes) => buildEffortEntry({ at: '2026-11-26T10:00:00.000Z', skill: 'qa-test-plan', activity: 'plan-review', minutes, round: 'r1' }).entry

describe('appendEffort and readEffort', () => {
  it('appends one line per entry under metrics/ and reads them back', () => {
    const dir = runDir()
    appendEffort(dir, entry(5))
    appendEffort(dir, entry(7))
    const { entries, errors } = readEffort(dir)
    expect(errors).toEqual([])
    expect(entries.map((e) => e.minutes)).toEqual([5, 7])
    expect(existsSync(join(dir, 'metrics', EFFORT_FILE))).toBe(true)
  })

  it('reports a bad line and keeps the good ones; a missing log is empty', () => {
    const dir = runDir()
    expect(readEffort(dir)).toEqual({ entries: [], errors: [] })
    appendEffort(dir, entry(5))
    writeFileSync(join(dir, 'metrics', EFFORT_FILE), `${readFileSync(join(dir, 'metrics', EFFORT_FILE), 'utf8')}not json\n`)
    const { entries, errors } = readEffort(dir)
    expect(entries).toHaveLength(1)
    expect(errors).toEqual(['line 2: not JSON'])
  })

  it('refuses a missing run folder and a symlinked log', () => {
    expect(() => appendEffort(join(tmpdir(), 'no-such-run-dir-xyz'), entry(1))).toThrow(/run folder does not exist/)
    const dir = runDir()
    mkdirSync(join(dir, 'metrics'))
    writeFileSync(join(dir, 'elsewhere.jsonl'), '')
    symlinkSync(join(dir, 'elsewhere.jsonl'), join(dir, 'metrics', EFFORT_FILE))
    expect(() => appendEffort(dir, entry(1))).toThrow(/symlink/)
  })
})

describe('cli/effort.mjs', () => {
  const args = (dir, over = []) => ['--run-dir', dir, '--skill', 'qa-test-run', '--activity', 'unblock', '--minutes', '4', ...over]

  it('main writes one entry and prints where; bad input exits 2 and writes nothing', () => {
    const dir = runDir()
    const ok = main(args(dir, ['--round', '20261118-1132']), { now: () => new Date('2026-11-26T10:00:00Z') })
    expect(ok.code).toBe(0)
    expect(JSON.parse(ok.stdout)).toEqual({ written: join(dir, 'metrics', EFFORT_FILE) })
    expect(readEffort(dir).entries[0]).toMatchObject({ activity: 'unblock', minutes: 4, round: '20261118-1132', at: '2026-11-26T10:00:00.000Z' })
    const bad = main(args(runDir(), ['--minutes', 'ten']))
    expect(bad.code).toBe(2)
    expect(JSON.parse(bad.stderr).error).toMatch(/minutes/)
    expect(main(['--run-dir', dir]).code).toBe(2)
    expect(main([...args(dir), '--bogus']).code).toBe(2)
  })

  it('runs as a script (subprocess)', { timeout: NODE_TIMEOUT_MS + 5000 }, () => {
    const dir = runDir()
    const r = spawnSync(process.execPath, ['lib/task-metrics/cli/effort.mjs', ...args(dir)], { cwd: REPO, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(r.status).toBe(0)
    expect(readEffort(dir).entries).toHaveLength(1)
  })
})
