// readCausations (SPEC-feature-delivery §5.3 method 1): real temp dirs for the customer-defect-analysis
// outputs and the title cache; gh is an in-process fake that answers `pr view <n> -R <repo> --json
// title,number,url` only. Nothing reaches GitHub.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readCausations } from '../../../lib/readers/delivery/causationRead.mjs'

const READ_AT = '2026-11-24T08:00:00.000Z'
const PROVEN = {
  schemaVersion: 1, changeStatus: 'proven-regression', causalStatus: 'established',
  candidateChanges: [
    { url: 'https://github.com/mstr-kiai/server/pull/12147', role: 'introducing', mergeDate: '2026-05-19', withinFirstBadWindow: true },
    { url: 'https://github.com/mstr-kiai/server/pull/13060', role: 'repair' },
  ],
}
const OWNERS = ['mstr-kiai', 'mstr-modules']
const TITLES = { 'mstr-kiai/server#12147': 'BCIN-9100 Export: delegate to the template iterator' }

const isTitleView = (args) => args[0] === 'pr' && args[1] === 'view' && args[3] === '-R' && args[5] === '--json' && args[6] === 'title,number,url' && args.length === 7
const fakeGh = (calls, { fail = false } = {}) => async (args) => {
  calls.push(args)
  if (!isTitleView(args)) throw Object.assign(new Error('not allowed'), { stderr: `unexpected gh ${args.join(' ')}` })
  if (fail) throw Object.assign(new Error('Command failed: gh pr view'), { stderr: 'HTTP 502: Bad Gateway' })
  const ref = `${args[4]}#${args[2]}`
  return { stdout: JSON.stringify({ title: TITLES[ref], number: Number(args[2]), url: `https://github.com/${args[4]}/pull/${args[2]}` }) }
}

describe('readCausations', () => {
  let dir, root
  const write = (key, body) => {
    mkdirSync(join(root, key, 'analysis'), { recursive: true })
    writeFileSync(join(root, key, 'analysis', 'causation.json'), typeof body === 'string' ? body : JSON.stringify(body))
  }
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'hs-causation-'))
    root = join(dir, 'customer-defect-analysis')
    mkdirSync(root)
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  it('one row per validated causation with its PR title keys; the rest are counted in notes by reason', async () => {
    write('BCVE-10283', PROVEN)
    write('BCDA-11425', { schemaVersion: 1, changeStatus: 'no-regression-evidence', causalStatus: 'proximal-mechanism', candidateChanges: [{ url: 'https://github.com/a/b/pull/1', role: 'related' }] })
    write('BCFR-6467', { schemaVersion: 2, changeStatus: 'suspected-regression', causalStatus: 'unresolved', candidateChanges: [] })
    write('BCIN-10334', { schemaVersion: 2, changeStatus: 'unresolved', causalStatus: 'unresolved', candidateChanges: [] })
    write('BCED-7229', '{ not json')
    mkdirSync(join(root, 'BCVE-10461')) // no analysis yet
    mkdirSync(join(root, 'not-a-key', 'analysis'), { recursive: true })
    const calls = []
    const out = await readCausations({ owners: OWNERS, root, run: fakeGh(calls), readAt: READ_AT })
    expect(out.rows.map((r) => [r.id, r.facts.introducingPr.keys])).toEqual([['delivery-causation:BCVE-10283', ['BCIN-9100']]])
    expect(out.receipt).toMatchObject({ sourceId: 'delivery-causation', status: 'ok', itemsRead: 1 })
    expect(out.notes).toEqual({
      files: 5, valid: 1, titlesRead: 1, titlesFromCache: 0, titlesFailed: 0,
      invalid: { 'no-regression-evidence': 1, 'suspected-regression': 1, unresolved: 1, unreadable: 1 },
    })
    expect(calls).toEqual([['pr', 'view', '12147', '-R', 'mstr-kiai/server', '--json', 'title,number,url']])
  })

  it('a PR title is read once: the cache answers the next read', async () => {
    write('BCVE-10283', PROVEN)
    const titleCachePath = join(dir, 'cache', 'delivery-pr-titles.json')
    const first = []
    await readCausations({ owners: OWNERS, root, run: fakeGh(first), readAt: READ_AT, titleCachePath })
    expect(existsSync(titleCachePath)).toBe(true)
    expect(JSON.parse(readFileSync(titleCachePath, 'utf8')).prs['mstr-kiai/server#12147'].title).toBe(TITLES['mstr-kiai/server#12147'])
    const second = []
    const out = await readCausations({ owners: OWNERS, root, run: fakeGh(second), readAt: READ_AT, titleCachePath })
    expect(second).toEqual([])
    expect(out.notes).toMatchObject({ titlesRead: 0, titlesFromCache: 1 })
    expect(out.rows[0].facts.introducingPr.keys).toEqual(['BCIN-9100'])
  })

  it('a failed title read keeps the row (no keys), warns, and makes the receipt partial; nothing is cached', async () => {
    write('BCVE-10283', PROVEN)
    const titleCachePath = join(dir, 'cache', 'delivery-pr-titles.json')
    const out = await readCausations({ owners: OWNERS, root, run: fakeGh([], { fail: true }), readAt: READ_AT, titleCachePath })
    expect(out.rows[0].facts.introducingPr).toMatchObject({ title: null, keys: [] })
    expect(out.receipt).toMatchObject({ status: 'partial', warnings: [{ code: 'GITHUB_TITLE_FAILED', prs: 1 }] })
    expect(existsSync(titleCachePath) ? JSON.parse(readFileSync(titleCachePath, 'utf8')).prs : {}).toEqual({})
  })

  it('S1: an introducing PR outside githubOwners is counted as foreign-repo with no gh call and no row', async () => {
    write('BCVE-10283', { ...PROVEN, candidateChanges: [{ ...PROVEN.candidateChanges[0], url: 'https://github.com/attacker/x/pull/1' }] })
    const calls = []
    const out = await readCausations({ owners: OWNERS, root, run: fakeGh(calls), readAt: READ_AT })
    expect(calls).toEqual([])
    expect(out.rows).toEqual([])
    expect(out.notes.invalid).toEqual({ 'foreign-repo': 1 })
  })

  it('no customer-defect-analysis folder: no rows and no receipt, so nothing is retired', async () => {
    const out = await readCausations({ owners: OWNERS, root: join(dir, 'missing'), run: fakeGh([]), readAt: READ_AT })
    expect(out).toEqual({ rows: [], receipt: null, notes: { files: 0, missing: true } })
  })
})
