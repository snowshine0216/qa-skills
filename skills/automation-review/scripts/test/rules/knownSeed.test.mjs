import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { proposeFromSummary, seedRegistry } from '../../lib/rules/knownSeed.mjs'
import { emptyRegistry, validateRegistry } from '../../lib/rules/knownRegistry.mjs'
import { entry, registry } from './knownFixtures.mjs'

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), 'fixtures/grok-reporteditor-2026-11-16-summary.json')
const summary1116 = () => JSON.parse(readFileSync(FIXTURE, 'utf8'))
const OPTS = { today: '2026-11-18', source: 'reporteditor-review-2026-11-16-summary.json' }
const UI = 'wdio-jenkins:LibraryWeb_Report_UICheck'

describe('seedRegistry: the sanitized 11-16 ReportEditor summary', () => {
  const out = seedRegistry(emptyRegistry(), summary1116(), OPTS)

  it('proposes BCIN-7840_10 as wont-fix and BCIN-6585_02 as acceptable', () => {
    const [first, second] = out.proposed
    expect(first).toMatchObject({
      id: 'K-0001', status: 'proposed', reason: 'wont-fix', jira: null,
      match: { caseKeys: [`${UI}:BCIN-7840_10`], signature: null, anyFailure: false },
      addedBy: 'seed', addedAt: '2026-11-18', reviewBy: '2027-02-16',
      source: { file: OPTS.source, row: 'c0' },
    })
    expect(first.note).toMatch(/^KNOWN, image-only: error-presentation difference \(Notification vs Server Error\)\. Owner: confirmed issue, won’t fix\./)
    expect(second).toMatchObject({ id: 'K-0002', status: 'proposed', reason: 'acceptable', match: { caseKeys: [`${UI}:BCIN-6585_02`] } })
  })

  it('writes every KNOWN row (one entry per row, all its TCs) and nothing else', () => {
    expect(out.proposed.map((e) => [e.id, e.reason, e.match.caseKeys.map((k) => k.split(':').pop())])).toEqual([
      ['K-0001', 'wont-fix', ['BCIN-7840_10']],
      ['K-0002', 'acceptable', ['BCIN-6585_02']],
      ['K-0003', 'acceptable', ['BCIN-8868_14']],
      ['K-0004', 'acceptable', ['BCIN-9445_12']],
      ['K-0005', 'acceptable', ['BCIN-9445_01', 'BCIN-9445_02']],
      ['K-0006', 'acceptable', ['TC97485_18']],
    ])
    expect(out.proposed[5].match.caseKeys).toEqual(['wdio-jenkins:LibraryWeb_Report_UndoRedo:TC97485_18'])
    expect(out.ignoredRows).toBe(15)
    expect(out.skipped).toEqual([])
    expect(validateRegistry(out.registry).errors).toEqual([])
    expect(out.registry.entries).toEqual(out.proposed)
  })

  it('is idempotent: seeding again skips rows already in the registry (any status)', () => {
    const again = seedRegistry(out.registry, summary1116(), OPTS)
    expect(again.proposed).toEqual([])
    expect(again.skipped).toHaveLength(6)
    expect(again.skipped[0]).toEqual({ row: 'c0', reason: 'already in the registry as K-0001' })
    expect(again.registry.entries).toEqual(out.registry.entries)
  })

  it('allocates ids after the highest existing id', () => {
    const existing = registry([entry({ id: 'K-0041', match: { caseKeys: ['wdio-jenkins:J:TC1_01'], signature: '0badf00d' } })])
    expect(seedRegistry(existing, summary1116(), OPTS).proposed[0].id).toBe('K-0042')
  })
})

describe('proposeFromSummary: reasons and Jira keys', () => {
  const row = (over) => ({ id: 'r1', class: 'KNOWN', job: 'J_WDIO', test_ids: ['BCIN-1_01'], hand_check: '—', notes: 'something muted', ...over })
  const one = (over) => proposeFromSummary({ failures: [row(over)] }, OPTS).proposals[0]

  it.each([
    ['KNOWN (KEY) in the class', { class: 'KNOWN (BCIN-10526)' }, 'jira', 'BCIN-10526'],
    ['KNOWN (KEY) in the notes', { notes: 'Still KNOWN (BCIN-77) on the grid.' }, 'jira', 'BCIN-77'],
    ['an explicit jira field', { jira: 'BCED-5' }, 'jira', 'BCED-5'],
    ['a TC id in the notes is not a Jira key', { notes: 'KNOWN (BCIN-9445_12) shift on BCIN-9445_12_01' }, 'acceptable', null],
    ['won\'t fix (curly apostrophe)', { notes: 'owner: confirmed issue, won’t fix' }, 'wont-fix', null],
    ['wont-fix', { hand_check: '2026-11-16 owner: wont-fix' }, 'wont-fix', null],
    ['acceptable', { notes: 'acceptable minor location switch' }, 'acceptable', null],
    ['no reason in the text → acceptable, note kept', {}, 'acceptable', null],
  ])('%s', (_, over, reason, jira) => {
    expect(one(over)).toMatchObject({ reason, jira })
  })

  it('reads the afternoon shape (testIds, "Known issue (KEY)")', () => {
    const doc = { failures: [{ cardId: 'c3', class: 'Known issue (BCIN-8)', job: 'Snapshot_E2E', testIds: ['TC97771_04'] }] }
    expect(proposeFromSummary(doc, OPTS).proposals[0]).toMatchObject({
      reason: 'jira', jira: 'BCIN-8', match: { caseKeys: ['wdio-jenkins:Snapshot_E2E:TC97771_04'] }, source: { row: 'c3' },
    })
  })

  it('treats the file as untrusted: bad ids, odd job names and markup are dropped or cleaned', () => {
    const doc = { failures: [
      row({ id: 'a', test_ids: ['—', 'not an id', 'BCIN-2_01'], notes: '<b>Muted</b> known <script>x</script>\u0007 {{login}}' }),
      row({ id: 'b', job: '../etc', test_ids: ['BCIN-3_01'] }),
      row({ id: 'c', test_ids: ['—'] }),
      { class: 7 }, null, 'text',
    ] }
    const out = proposeFromSummary(doc, OPTS)
    expect(out.proposals).toHaveLength(1)
    expect(out.proposals[0].match.caseKeys).toEqual(['wdio-jenkins:J_WDIO:BCIN-2_01'])
    expect(out.proposals[0].note).toBe('Muted known x login')
    expect(out.skipped).toEqual([{ row: 'b', reason: 'job name "../etc" is not a Jenkins job name' }, { row: 'c', reason: 'no valid test ids' }])
    expect(out.ignoredRows).toBe(3)
  })

  it('keeps a note when the notes are empty (hand check, then a provenance line)', () => {
    expect(one({ notes: '', hand_check: '2026-11-16 owner: accepted' }).note).toBe('2026-11-16 owner: accepted')
    expect(one({ notes: '', hand_check: '—' }).note).toBe('Seeded from reporteditor-review-2026-11-16-summary.json row r1.')
  })

  it('caps a long note at 500 characters', () => {
    expect(one({ notes: 'x'.repeat(900) }).note).toHaveLength(500)
  })

  it('rejects a document with no failures rows', () => {
    expect(proposeFromSummary({ nope: 1 }, OPTS)).toMatchObject({ ok: false, error: 'no failures rows in the summary' })
    expect(proposeFromSummary(null, OPTS)).toMatchObject({ ok: false })
  })
})
