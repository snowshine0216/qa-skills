import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { GATHERED_FILE, isRunRelative, readGathered, storedGather } from '../../lib/runstate/gatherStore.mjs'

let dir
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'ar-gstore-')) })
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const put = (rel, text) => { mkdirSync(join(dir, rel, '..'), { recursive: true }); writeFileSync(join(dir, rel), text) }

const gathered = () => ({
  raws: [
    {
      job: 'A', source: 'V', parent: null, build: { number: 3 }, consolePath: 'evidence/_consoles/A_3.txt', consoleText: 'console A\n', consoleError: null,
      specSources: { commit: 'c', sha8: 'c', files: { 'tests/a.js': { text: 'spec a', file: 'evidence/_spec/c/tests/a.js', sha256: 'x' } }, missing: {}, error: null },
      spectre: [{ caseId: 'k', images: [] }],
    },
    { job: 'B', source: 'V', parent: null, build: { number: 5 }, consolePath: null, consoleText: null, consoleError: 'exit 10' },
  ],
  children: [{ job: 'C', number: 1 }],
  triggerFailures: [],
})

const save = (g) => {
  put('evidence/_consoles/A_3.txt', 'console A\n')
  put('evidence/_spec/c/tests/a.js', 'spec a')
  const stored = storedGather(g)
  writeFileSync(join(dir, GATHERED_FILE), JSON.stringify(stored))
  return stored
}

describe('storedGather', () => {
  it('keeps every field but the console and spec texts, which become sha256 references', () => {
    const stored = storedGather(gathered())
    expect(stored.kind).toBe('GatherResult')
    expect(stored.raws[0].consoleText).toBeUndefined()
    expect(stored.raws[0].consoleSha256).toMatch(/^[0-9a-f]{64}$/)
    expect(stored.raws[0].specSources.files['tests/a.js']).toEqual({ file: 'evidence/_spec/c/tests/a.js', sha256: 'x' })
    expect(stored.raws[0].spectre).toEqual([{ caseId: 'k', images: [] }])
    expect(stored.raws[1]).toMatchObject({ consolePath: null, consoleSha256: null, consoleError: 'exit 10' })
    expect(JSON.stringify(stored)).not.toContain('console A')
  })
})

describe('readGathered', () => {
  it('reads back the gathered raws with their texts when every file matches', async () => {
    const { createHash } = await import('node:crypto')
    const g = gathered()
    g.raws[0].specSources.files['tests/a.js'].sha256 = createHash('sha256').update('spec a').digest('hex')
    save(g)
    const out = await readGathered(dir)
    expect(out.ok).toBe(true)
    expect(out.gathered).toEqual({ ...JSON.parse(JSON.stringify(g)), clearance: null })
  })

  it('keeps the clearance facts (open calls, observations, fetched consoles) as stored (T16)', async () => {
    const clearance = { openCalls: [{ id: 'x' }], observations: [{ job: 'A', build: 4 }], grok: { available: false }, notes: ['GROK_OPEN_CALLS_UNAVAILABLE'], warnings: [], consoles: [] }
    const g = { ...gathered(), clearance }
    g.raws[0].specSources.files['tests/a.js'].sha256 = (await import('node:crypto')).createHash('sha256').update('spec a').digest('hex')
    expect(save(g).clearance).toEqual(clearance)
    expect((await readGathered(dir)).gathered.clearance).toEqual(clearance)
  })

  it('a changed or missing file is an error naming it', async () => {
    save(gathered())
    put('evidence/_consoles/A_3.txt', 'edited')
    rmSync(join(dir, 'evidence/_spec/c/tests/a.js'))
    const out = await readGathered(dir)
    expect(out).toEqual({ ok: false, errors: [
      'evidence/_consoles/A_3.txt: sha256 differs from gathered.json',
      'evidence/_spec/c/tests/a.js: missing (named in gathered.json)',
    ] })
  })

  it('no gathered.json → an error', async () => {
    expect(await readGathered(dir)).toEqual({ ok: false, errors: ['gathered.json missing or unreadable'] })
  })

  it('a path that leaves the run folder is refused', async () => {
    const stored = storedGather(gathered())
    writeFileSync(join(dir, GATHERED_FILE), JSON.stringify({ ...stored, raws: [{ ...stored.raws[1], consolePath: '../../etc/passwd', consoleSha256: 'x' }] }))
    expect((await readGathered(dir)).errors).toEqual(['gathered.json: "../../etc/passwd" is not a run-relative path'])
    expect(isRunRelative('/abs')).toBe(false)
    expect(isRunRelative('evidence/a.txt')).toBe(true)
  })

  it('pick reads only the chosen raws: another raw\'s changed file is not an error (F1e)', async () => {
    const g = gathered()
    g.raws[0].specSources.files['tests/a.js'].sha256 = 'not-the-sha'
    save(g)
    const out = await readGathered(dir, { pick: (raw) => raw.job === 'B' })
    expect(out.ok).toBe(true)
    expect(out.gathered.raws.map((r) => r.job)).toEqual(['B'])
  })
})
