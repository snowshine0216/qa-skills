// F0 item 3: a failing build's console already saved by an earlier run of this profile (named, with
// its sha256, in that run's gathered.json) is reused before asking Jenkins, which may have discarded it.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { gatherFailConsolesSaved, savedIndex } from '../../lib/runstate/savedConsoles.mjs'

const sha = (text) => createHash('sha256').update(text).digest('hex')
const PATH_54 = 'evidence/_consoles/Reset_WDIO_54.txt'
const storedRaw = (job, number, path, sum) => ({ job, build: { number }, consolePath: path, consoleSha256: sum })
const run = (runId, raws, consoles = []) => ({ runId, dir: `/d/${runId}`, stored: { kind: 'GatherResult', raws, clearance: { consoles } } })

describe('savedIndex (pure)', () => {
  it('job#build → the newest run that saved it, from raws and clearance consoles', () => {
    const index = savedIndex([
      run('p:2026-11-18-2', [storedRaw('Reset_WDIO', 54, PATH_54, 'a')]),
      run('p:2026-11-18', [storedRaw('Reset_WDIO', 54, PATH_54, 'b')], [{ job: 'Menubar', build: 1030, path: 'evidence/_consoles/Menubar_1030.txt', sha256: 'c' }]),
    ])
    expect(index.get('Reset_WDIO#54')).toEqual({ runId: 'p:2026-11-18-2', dir: '/d/p:2026-11-18-2', path: PATH_54, sha256: 'a' })
    expect(index.get('Menubar#1030')).toEqual({ runId: 'p:2026-11-18', dir: '/d/p:2026-11-18', path: 'evidence/_consoles/Menubar_1030.txt', sha256: 'c' })
  })

  it('skips raws with no saved console, no sha256, or a path outside the run folder; a run with no gathered.json adds nothing', () => {
    const index = savedIndex([
      run('p:2026-11-18', [storedRaw('A', 1, null, null), storedRaw('B', 2, '../x.txt', 'a'), storedRaw('C', 3, 'evidence/c.txt', null)]),
      { runId: 'p:2026-11-17', dir: '/d/x', stored: null },
    ])
    expect([...index.keys()]).toEqual([])
  })
})

let root
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'ar-saved-consoles-')) })
afterEach(() => rmSync(root, { recursive: true, force: true }))

const profileDir = () => join(root, 'output', 'automation-review', 'afternoon')
const writeFile = (path, text) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text) }
const saveEarlierRun = (folder, text, sum = sha(text)) => {
  writeFile(join(profileDir(), folder, PATH_54), text)
  writeFile(join(profileDir(), folder, 'gathered.json'), JSON.stringify({ kind: 'GatherResult', raws: [storedRaw('Reset_WDIO', 54, PATH_54, sum)] }))
}
const REF = { job: 'Reset_WDIO', source: null, parent: null, build: { number: 54, result: null } }
const fakeIo = (calls) => ({
  jenkins: { console: async (job, n) => { calls.push(['console', job, n]); return 'from jenkins' } },
  fs: { writeText: async (path, text) => calls.push(['write', path, text]) },
})
const ctx = (io, runId = 'afternoon:2026-11-19-2') => ({ dataRoot: root, profile: { id: 'afternoon' }, runId, runDir: '/run', io })

describe('gatherFailConsolesSaved', () => {
  it('reuses the console an earlier run saved (sha256 checked), copies it into this run, never asks Jenkins', async () => {
    saveEarlierRun('2026-11-18', 'saved console')
    const calls = []
    const raws = await gatherFailConsolesSaved([REF], ctx(fakeIo(calls)))
    expect(raws).toEqual([{ ...REF, consolePath: PATH_54, consoleText: 'saved console', consoleError: null, savedFrom: 'afternoon:2026-11-18' }])
    expect(calls).toEqual([['write', `/run/${PATH_54}`, 'saved console']])
  })

  it('a saved console whose sha256 differs is not trusted: fetched from Jenkins', async () => {
    saveEarlierRun('2026-11-18', 'saved console', sha('something else'))
    const calls = []
    const raws = await gatherFailConsolesSaved([REF], ctx(fakeIo(calls)))
    expect(raws[0]).toMatchObject({ consoleText: 'from jenkins', consoleError: null })
    expect(raws[0].savedFrom).toBeUndefined()
    expect(calls[0]).toEqual(['console', 'Reset_WDIO', 54])
  })

  it('no earlier run saved it (or only a later run did): fetched from Jenkins', async () => {
    saveEarlierRun('2026-11-20', 'later run console')
    const calls = []
    const raws = await gatherFailConsolesSaved([REF], ctx(fakeIo(calls)))
    expect(raws[0]).toMatchObject({ consoleText: 'from jenkins' })
    expect(calls[0]).toEqual(['console', 'Reset_WDIO', 54])
  })

  it('earlier runs that cannot be listed never fail clearance: fetched from Jenkins', async () => {
    writeFile(profileDir(), 'not a folder')
    const calls = []
    const raws = await gatherFailConsolesSaved([REF], ctx(fakeIo(calls)))
    expect(raws[0]).toMatchObject({ consoleText: 'from jenkins' })
  })

  it('a console Jenkins cannot serve is recorded with its kind, never thrown', async () => {
    const gone = Object.assign(new Error('jenkins console Reset_WDIO#54 failed (HTTP 404)'), { kind: 'discarded' })
    const io = { jenkins: { console: async () => { throw gone } }, fs: { writeText: async () => {} } }
    const raws = await gatherFailConsolesSaved([REF], ctx(io))
    expect(raws).toEqual([{ ...REF, consolePath: null, consoleText: null, consoleError: gone.message, consoleErrorKind: 'discarded' }])
  })

  it('no refs: nothing read, nothing fetched', async () => {
    const calls = []
    expect(await gatherFailConsolesSaved([], ctx(fakeIo(calls)))).toEqual([])
    expect(calls).toEqual([])
  })
})
