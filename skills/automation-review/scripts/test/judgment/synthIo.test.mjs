import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { latestPatternNotes, readSynthesis } from '../../lib/judgment/synthIo.mjs'

let profileDir
const write = (folder, file, value) => {
  mkdirSync(dirname(join(profileDir, folder, file)), { recursive: true })
  writeFileSync(join(profileDir, folder, file), typeof value === 'string' ? value : JSON.stringify(value))
}
const NOTES_16 = [{ letter: 'A', text: 'Grid selectors drift.', caseIds: ['p:2026-11-16:x'] }]

beforeEach(() => { profileDir = join(realpathSync(mkdtempSync(join(tmpdir(), 'ar-synthio-'))), 'p') })
afterEach(() => rmSync(join(profileDir, '..'), { recursive: true, force: true }))

describe('latestPatternNotes (the previous run\'s notes)', () => {
  it('takes the latest earlier run with a readable summary; later, unrendered and unreadable runs are skipped', async () => {
    write('2026-11-15', 'review-summary.json', { patternNotes: [{ letter: 'A', text: 'old', caseIds: ['y'] }] })
    write('2026-11-16', 'review-summary.json', { patternNotes: NOTES_16 })
    write('2026-11-17', 'run.json', {})
    write('2026-11-17-2', 'review-summary.json', '{ not json')
    write('2026-11-19', 'review-summary.json', { patternNotes: [{ letter: 'A', text: 'later', caseIds: ['z'] }] })
    expect(await latestPatternNotes({ profileDir, profileId: 'p', runId: 'p:2026-11-18' })).toEqual({ runId: 'p:2026-11-16', patternNotes: NOTES_16 })
  })

  it('an earlier run rendered with no pattern notes still counts (empty list)', async () => {
    write('2026-11-17', 'review-summary.json', { patternNotes: [] })
    expect(await latestPatternNotes({ profileDir, profileId: 'p', runId: 'p:2026-11-18' })).toEqual({ runId: 'p:2026-11-17', patternNotes: [] })
  })

  it('no earlier run → null', async () => {
    expect(await latestPatternNotes({ profileDir, profileId: 'p', runId: 'p:2026-11-18' })).toBeNull()
  })
})

describe('readSynthesis (resume from awaiting-synthesis)', () => {
  const runDir = () => join(profileDir, '2026-11-18')
  const input = { kind: 'SynthInput', decisions: [{ caseId: 'p:2026-11-18:a' }, { caseId: 'p:2026-11-18:b' }] }
  beforeEach(() => write('2026-11-18', 'judgment/in/_synth.json', input))
  const writeOut = (value) => write('2026-11-18', 'judgment/out/_synth.json', value)

  it('a valid output → ok with its notes and headline', async () => {
    writeOut({ patternNotes: [{ letter: 'A', text: 'Both fail alike.', caseIds: ['p:2026-11-18:a', 'p:2026-11-18:b'] }], headline: 'One pattern.' })
    expect(await readSynthesis(runDir())).toMatchObject({ status: 'ok', headline: 'One pattern.', patternNotes: [{ letter: 'A' }] })
  })

  it('a missing output → unavailable naming the file', async () => {
    expect(await readSynthesis(runDir())).toEqual({ status: 'unavailable', patternNotes: [], headline: null, error: 'output: missing (judgment/out/_synth.json)' })
  })

  it('an output that is not JSON → unavailable', async () => {
    writeOut('```json\n{}')
    expect(await readSynthesis(runDir())).toMatchObject({ status: 'unavailable', error: expect.stringMatching(/^output: /) })
  })

  it('a caseId that is not in the frozen input → unavailable with that error', async () => {
    writeOut({ patternNotes: [{ letter: 'A', text: 't', caseIds: ['p:2026-11-18:zzz'] }], headline: 'h' })
    expect(await readSynthesis(runDir())).toMatchObject({ status: 'unavailable', error: 'patternNotes[0].caseIds[0]: "p:2026-11-18:zzz" is not a case of this run' })
  })
})
