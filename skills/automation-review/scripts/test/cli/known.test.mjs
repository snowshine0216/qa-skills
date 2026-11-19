import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { slug } from '../../../../../lib/qa-review/index.mjs'
import { knownCommand } from '../../lib/cli/known.mjs'
import { kase } from '../rules/fixtures.mjs'

const SEED = join(dirname(fileURLToPath(import.meta.url)), '../rules/fixtures/grok-reporteditor-2026-11-16-summary.json')

let root
beforeEach(() => { root = realpathSync(mkdtempSync(join(tmpdir(), 'ar-known-'))) })
afterEach(() => rmSync(root, { recursive: true, force: true }))

const deps = () => ({ env: { QA_SKILLS_MAIN_ROOT: root }, now: () => new Date('2026-11-18T05:00:00Z'), timeZone: 'Asia/Shanghai' })
const known = (...argv) => knownCommand(argv, deps())
const registryFile = () => join(root, 'output/automation-review/registry/known-issues.json')
const readRegistry = () => JSON.parse(readFileSync(registryFile(), 'utf8'))
const writeRegistry = (reg) => {
  mkdirSync(dirname(registryFile()), { recursive: true })
  writeFileSync(registryFile(), JSON.stringify(reg))
}

const KEY = 'wdio-jenkins:LibraryWeb_Report_UICheck:BCIN-6585_02'
const CASE_ID = `reporteditor:2026-11-18-3:${KEY}`
/** A case file at the run folder its caseId names (`<profile>:<folder>:<adapter>:<job>:<tcId>`). */
const putCaseAt = (caseId, over = {}) => {
  const [profile, folder, adapter, job, tcId] = caseId.split(':')
  const c = { ...kase({ tcId, job }), caseId, caseKey: `${adapter}:${job}:${tcId}`, signature: 'abcd1234', build: { number: 728 }, ...over }
  const dir = join(root, 'output/automation-review', profile, folder, 'cases')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, `${slug(caseId)}.json`), JSON.stringify(c))
  return c
}
const putCase = (over = {}) => putCaseAt(CASE_ID, over)

describe('known list', () => {
  it('an empty data root lists no entries (missing file = empty registry)', async () => {
    expect(await known('list')).toEqual({ exitCode: 0, command: 'known list', path: registryFile(), exists: false, entries: [], expired: [], latestRuns: [] })
  })
})

describe('known seed → list → activate', () => {
  it('seeds the 11-16 KNOWN rows as proposed entries, written to the data root', async () => {
    const out = await known('seed', '--from', SEED)
    expect(out).toMatchObject({ exitCode: 0, command: 'known seed', path: registryFile(), from: SEED, ignoredRows: 15, skipped: [] })
    expect(out.proposed.slice(0, 2)).toEqual([
      expect.objectContaining({ id: 'K-0001', reason: 'wont-fix', caseKeys: ['wdio-jenkins:LibraryWeb_Report_UICheck:BCIN-7840_10'] }),
      expect.objectContaining({ id: 'K-0002', reason: 'acceptable', caseKeys: [KEY] }),
    ])
    expect(out.next).toMatch(/signature or match\.messageMatches.*known activate/)
    expect(readRegistry().entries.map((e) => [e.id, e.status])).toHaveLength(6)
    const list = await known('list')
    expect(list.entries[0]).toEqual({ id: 'K-0001', status: 'proposed', reason: 'wont-fix', ref: 'K-0001', tc: ['wdio-jenkins:LibraryWeb_Report_UICheck:BCIN-7840_10'],
      failure: null, reviewBy: '2027-02-16', expired: false, note: expect.stringMatching(/^KNOWN, image-only/), candidates: [] })
  })

  it('activate refuses a seeded entry without a failure matcher, says so, and leaves the file', async () => {
    await known('seed', '--from', SEED)
    const before = readFileSync(registryFile(), 'utf8')
    const out = await known('activate', 'K-0001')
    expect(out).toMatchObject({ exitCode: 1, error: 'NO_FAILURE_MATCHER', id: 'K-0001' })
    expect(out.message).toMatch(/--from-case <caseId>.*--any-failure/)
    expect(out.message).toMatch(new RegExp(`Registry: ${registryFile()}$`))
    expect(readFileSync(registryFile(), 'utf8')).toBe(before)
  })

  it('activates once the owner adds a signature', async () => {
    await known('seed', '--from', SEED)
    const reg = readRegistry()
    writeRegistry({ ...reg, entries: reg.entries.map((e) => (e.id === 'K-0002' ? { ...e, match: { ...e.match, signature: 'abcd1234' } } : e)) })
    const out = await known('activate', 'K-0002')
    expect(out).toMatchObject({ exitCode: 0, command: 'known activate', id: 'K-0002', status: 'active' })
    expect(readRegistry().entries[1]).toMatchObject({ status: 'active', activatedAt: '2026-11-18' })
  })

  it('seed of a missing or non-JSON file exits 1', async () => {
    expect(await known('seed', '--from', join(root, 'nope.json'))).toMatchObject({ exitCode: 1, error: 'SEED_UNREADABLE' })
    writeFileSync(join(root, 'bad.json'), '{')
    expect(await known('seed', '--from', join(root, 'bad.json'))).toMatchObject({ exitCode: 1, error: 'SEED_INVALID' })
    writeFileSync(join(root, 'empty.json'), '{}')
    expect(await known('seed', '--from', join(root, 'empty.json'))).toMatchObject({ exitCode: 1, error: 'SEED_INVALID', message: 'no failures rows in the summary' })
  })
})

describe('known activate --from-case / --any-failure', () => {
  const UI_KEY = 'wdio-jenkins:LibraryWeb_Report_UICheck:BCIN-7840_10'
  const LATEST = `reporteditor:2026-11-18-2:${UI_KEY}`

  it('binds the case signature to a seeded entry, activates it and records activatedFrom', async () => {
    await known('seed', '--from', SEED)
    putCaseAt(LATEST, { signature: 'feed0001' })
    const out = await known('activate', 'K-0001', '--from-case', LATEST)
    expect(out).toMatchObject({ exitCode: 0, command: 'known activate', id: 'K-0001', status: 'active', activatedFrom: LATEST, signature: 'feed0001' })
    expect(readRegistry().entries[0]).toMatchObject({ status: 'active', activatedAt: '2026-11-18', activatedFrom: LATEST, match: { caseKeys: [UI_KEY], signature: 'feed0001' } })
  })

  it('refuses a case of another TC, a case without a signature, a missing case and an active entry', async () => {
    await known('seed', '--from', SEED)
    const other = putCaseAt('reporteditor:2026-11-18-2:wdio-jenkins:LibraryWeb_Report_UICheck:BCIN-9999_01')
    expect(await known('activate', 'K-0001', '--from-case', other.caseId)).toMatchObject({ exitCode: 1, error: 'CASE_NOT_IN_ENTRY' })
    putCaseAt(LATEST, { signature: null })
    expect(await known('activate', 'K-0001', '--from-case', LATEST)).toMatchObject({ exitCode: 1, error: 'NO_SIGNATURE' })
    expect(await known('activate', 'K-0001', '--from-case', `reporteditor:2026-11-01:${UI_KEY}`)).toMatchObject({ exitCode: 1, error: 'CASE_NOT_FOUND' })
    putCaseAt(LATEST, { signature: 'feed0001' })
    await known('activate', 'K-0001', '--from-case', LATEST)
    expect(await known('activate', 'K-0001', '--from-case', LATEST)).toMatchObject({ exitCode: 1, error: 'NOT_PROPOSED' })
    expect(readRegistry().entries.filter((e) => e.status === 'active').map((e) => e.id)).toEqual(['K-0001'])
  })

  it('--any-failure sets match.anyFailure and activates', async () => {
    await known('seed', '--from', SEED)
    expect(await known('activate', 'K-0006', '--any-failure')).toMatchObject({ exitCode: 0, id: 'K-0006', status: 'active', anyFailure: true })
    expect(readRegistry().entries[5]).toMatchObject({ status: 'active', match: { anyFailure: true } })
  })
})

describe('known list: candidate cases for proposed entries', () => {
  it('names the matching cases (caseId + signature) of the latest run of each profile', async () => {
    await known('seed', '--from', SEED)
    const key = 'wdio-jenkins:LibraryWeb_Report_UICheck:BCIN-7840_10'
    putCaseAt(`reporteditor:2026-11-17:${key}`, { signature: 'aaaa0000' })
    putCaseAt(`reporteditor:2026-11-18:${key}`, { signature: 'bbbb0000' })
    putCaseAt(`reporteditor:2026-11-18-2:${key}`, { signature: 'cccc0000' })
    mkdirSync(join(root, 'output/automation-review/reporteditor/2026-11-18-10/cases'), { recursive: true })
    putCaseAt(`afternoon:2026-11-16:${key}`, { signature: 'dddd0000' })
    putCaseAt('reporteditor:2026-11-18-10:wdio-jenkins:LibraryWeb_Report_UICheck:BCIN-6585_02', { signature: 'eeee0000' })
    const list = await known('list')
    expect(list.entries[0].candidates).toEqual([
      { caseId: `afternoon:2026-11-16:${key}`, signature: 'dddd0000' },
    ])
    expect(list.entries[1].candidates).toEqual([
      { caseId: 'reporteditor:2026-11-18-10:wdio-jenkins:LibraryWeb_Report_UICheck:BCIN-6585_02', signature: 'eeee0000' },
    ])
    expect(list.latestRuns).toEqual(['afternoon:2026-11-16', 'reporteditor:2026-11-18-10'])
  })

  it('active entries carry no candidates', async () => {
    putCase()
    await known('add', '--from-case', CASE_ID, '--reason', 'acceptable')
    expect((await known('list')).entries[0]).not.toHaveProperty('candidates')
  })
})

describe('known add --from-case', () => {
  it('adds an active entry with the case\'s caseKey and signature; reviewBy defaults to +90 days', async () => {
    putCase()
    const out = await known('add', '--from-case', CASE_ID, '--reason', 'acceptable')
    expect(out).toMatchObject({ exitCode: 0, command: 'known add', id: 'K-0001' })
    expect(readRegistry().entries).toEqual([expect.objectContaining({
      id: 'K-0001', status: 'active', match: { caseKeys: [KEY], signature: 'abcd1234' }, reason: 'acceptable',
      reviewBy: '2027-02-16', addedBy: 'owner', source: { caseId: CASE_ID },
    })])
  })

  it('also appends one known-promoted Outcome naming the new entry (T16: one writer per truth)', async () => {
    putCase()
    await known('add', '--from-case', CASE_ID, '--reason', 'jira', '--jira', 'BCIN-10526')
    const lines = readFileSync(join(root, 'output/automation-review/registry/outcomes.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
    expect(lines).toEqual([{
      apiVersion: 'qa-review/v1', kind: 'Outcome', caseKey: KEY, settles: CASE_ID, event: 'known-promoted',
      value: { ref: 'K-0001', reason: 'jira', jira: 'BCIN-10526' }, observedAt: '2026-11-18T05:00:00Z', source: { kind: 'known-add', ref: 'K-0001' },
    }])
  })

  it('an invalid outcomes.jsonl stops known add before the registry is written (exit 1)', async () => {
    putCase()
    const path = join(root, 'output/automation-review/registry/outcomes.jsonl')
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, 'garbage\n')
    expect(await known('add', '--from-case', CASE_ID, '--reason', 'acceptable')).toMatchObject({ exitCode: 1, error: 'INVALID_OUTCOMES', path })
    expect(() => readRegistry()).toThrow()
  })

  it('refuses a duplicate (same caseKey and signature already active)', async () => {
    putCase()
    await known('add', '--from-case', CASE_ID, '--reason', 'acceptable')
    expect(await known('add', '--from-case', CASE_ID, '--reason', 'wont-fix')).toMatchObject({ exitCode: 1, error: 'DUPLICATE', id: 'K-0001' })
  })

  it('a missing case, a malformed case id, or a bad option exits 1', async () => {
    expect(await known('add', '--from-case', CASE_ID, '--reason', 'acceptable')).toMatchObject({ exitCode: 1, error: 'CASE_NOT_FOUND' })
    expect(await known('add', '--from-case', '../../etc:x', '--reason', 'acceptable')).toMatchObject({ exitCode: 1, error: 'BAD_CASE_ID' })
    putCase()
    expect(await known('add', '--from-case', CASE_ID, '--reason', 'jira')).toMatchObject({ exitCode: 1, error: 'INVALID_ENTRY', errors: [expect.stringMatching(/--jira/)] })
  })

  it('refuses a case file whose caseId does not match', async () => {
    putCase({ caseId: 'reporteditor:2026-11-18-3:wdio-jenkins:Other:TC1_01' })
    expect(await known('add', '--from-case', CASE_ID, '--reason', 'acceptable')).toMatchObject({ exitCode: 1, error: 'CASE_NOT_FOUND' })
  })
})

describe('known retire, unknown ids and an invalid registry', () => {
  it('retires an entry', async () => {
    putCase()
    await known('add', '--from-case', CASE_ID, '--reason', 'acceptable')
    expect(await known('retire', 'K-0001')).toMatchObject({ exitCode: 0, command: 'known retire', id: 'K-0001', status: 'retired' })
    expect(readRegistry().entries[0]).toMatchObject({ status: 'retired', retiredAt: '2026-11-18' })
  })

  it('an unknown id exits 1', async () => {
    expect(await known('retire', 'K-0042')).toMatchObject({ exitCode: 1, error: 'UNKNOWN_ID' })
  })

  it('every verb refuses an invalid registry file (exit 1) and never rewrites it', async () => {
    writeRegistry({ apiVersion: 'qa-review-registry/v1', entries: [{ id: 'nope' }] })
    const before = readFileSync(registryFile(), 'utf8')
    for (const argv of [['list'], ['seed', '--from', SEED], ['activate', 'K-0001'], ['retire', 'K-0001']]) {
      expect(await known(...argv)).toMatchObject({ exitCode: 1, error: 'INVALID_REGISTRY', path: registryFile() })
    }
    expect(readFileSync(registryFile(), 'utf8')).toBe(before)
  })

  it('a usage error exits 1 with the usage', async () => {
    expect(await known('purge')).toMatchObject({ exitCode: 1, error: 'USAGE', usage: expect.stringMatching(/^run\.sh known /) })
  })
})
