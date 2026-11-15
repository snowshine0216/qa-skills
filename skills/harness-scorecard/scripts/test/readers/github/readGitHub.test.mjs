import { describe, expect, it } from 'vitest'
import { readGitHub } from '../../../lib/readers/github/index.mjs'
import { fixtureRunner } from './fakeGh.mjs'

const READ_AT = '2026-11-14T00:00:00Z'
const noPause = async () => {}
const read = (options = {}, overrides = []) => {
  const gh = fixtureRunner(overrides)
  return readGitHub({ readAt: READ_AT, run: gh.run, pause: noPause, ...options }).then((out) => ({ out, calls: gh.calls }))
}
const byNumber = (out, n) => out.prs.find((pr) => pr.number === n)
const isList = (args) => args[0] === 'pr' && args[1] === 'list' && !args.join(' ').includes('revert')

describe('readGitHub over recorded fixtures (injected gh runner)', () => {
  it('reads the in-scope PRs with state, CI, revert, risky and TC facts', async () => {
    const { out } = await read()
    expect(out.prs.map((pr) => pr.number)).toEqual([25470, 25436, 25318, 25438])  // 24990 is before the cutoff
    expect(byNumber(out, 25470)).toMatchObject({
      repo: 'mstr-kiai/web-dossier', state: 'MERGED', firstCiGreen: true, reverted: 25471,
      risky: ['wait_or_sleep_added'], aiQa: { status: 'valid', tcs: ['TC99187_04'] }, keys: ['QAC-569'], tcs: ['TC99187_04'],
      files: ['tests/wdio/pageObjects/base/BasePage.js', 'tests/wdio/specs/regression/customapp/CustomApp_FilterLeft.spec.js'],
    })
    expect(byNumber(out, 25436)).toMatchObject({ firstCiGreen: false, reverted: 25440, risky: ['assertion_loosened', 'product_code_touched'] })
    expect(byNumber(out, 25318)).toMatchObject({ state: 'CLOSED', firstCiGreen: null, reverted: null, aiQa: { status: 'invalid', reason: 'invalid-json' } })
    expect(byNumber(out, 25438)).toMatchObject({ state: 'OPEN', firstCiGreen: null, aiQa: { status: 'absent' }, risky: [], files: [] })
    expect(JSON.stringify(out.prs)).not.toContain('ant-tooltip')
  })

  it('writes one ok github receipt and counts gh calls', async () => {
    const { out, calls } = await read()
    expect(out.receipts).toHaveLength(1)
    expect(out.receipts[0]).toMatchObject({ sourceId: 'github', status: 'ok', itemsRead: 4, error: null, ghCalls: calls.length })
    expect(out.notes.ghCalls).toBe(calls.length)
    expect(out.quarantine).toEqual([])
  })

  it('lists every scoped repo by author and cutoff, read-only commands only', async () => {
    const { calls } = await read()
    const lists = calls.filter(isList)
    expect(lists.map((args) => args[args.indexOf('-R') + 1])).toEqual(['mstr-kiai/web-dossier', 'mstr-kiai/visualization-googlemaps', 'mstr-modules/types-mojo'])
    expect(lists[0]).toEqual(expect.arrayContaining(['--author', 'xuyin_mstr', '--search', 'created:>=2026-10-01']))
    expect(calls.every(([group, verb]) => ['pr list', 'pr view', 'search prs'].includes(`${group} ${verb}`) || group === 'api')).toBe(true)
    expect(calls.filter(([g]) => g === 'api').every((args) => args.includes('GET') && !args.includes('-f') && !args.includes('--input'))).toBe(true)
  })

  it('limits the list to PRs updated since the last run and always re-reads openOrRecent', async () => {
    const onlyMerged = [[isList, { stdout: JSON.stringify([]) }]]
    const { out, calls } = await read({ since: '2026-11-01', openOrRecent: [25438, { repo: 'mstr-kiai/web-dossier', number: 25470 }] }, onlyMerged)
    expect(calls.filter(isList)[0]).toEqual(expect.arrayContaining(['--search', 'created:>=2026-10-01 updated:>=2026-11-01']))
    expect(calls.filter(([g, v]) => g === 'pr' && v === 'view').map((args) => args[2])).toEqual(['25438', '25470'])
    expect(out.prs.map((pr) => pr.number)).toEqual([25438, 25470])
  })

  it('counts defect evidence by title, respects the cache and never searches QAC- keys', async () => {
    const cached = { mergedPrs: 1, prs: [{ repo: 'mstr-kiai/web-dossier', number: 1 }], checkedAt: '2026-11-13T00:00:00Z' }
    const { out, calls } = await read({ defectKeys: ['BCIN-10706', 'BCIN-1', 'QAC-569'], evidenceCache: { 'BCIN-1': cached } })
    const searches = calls.filter(([g]) => g === 'search')
    expect(searches).toHaveLength(1)
    expect(searches[0]).toEqual(['search', 'prs', 'BCIN-10706', 'in:title', '--owner', 'mstr-kiai', '--merged', '--limit', '100', '--json', 'repository,number,title'])
    expect(out.defectEvidence['BCIN-10706'].mergedPrs).toBe(2)
    expect(out.defectEvidence['BCIN-1']).toEqual(cached)
    expect(out.defectEvidence).not.toHaveProperty('QAC-569')
  })

  it('quarantines a malformed list response and a malformed record, making the receipt partial', async () => {
    const malformed = [[(args) => isList(args) && args.includes('mstr-kiai/visualization-googlemaps'), { stdout: '{"not": "a list"' }]]
    const { out } = await read({}, malformed)
    expect(out.quarantine).toContainEqual({ ref: 'pr-list:mstr-kiai/visualization-googlemaps', reason: 'MALFORMED_JSON', detail: null })
    expect(out.receipts[0].status).toBe('partial')

    const badRecord = [[(args) => isList(args) && args.includes('mstr-kiai/web-dossier'), { stdout: JSON.stringify([{ number: 'x', state: 'MERGED' }]) }]]
    const second = await read({}, badRecord)
    expect(second.out.quarantine).toContainEqual({ ref: 'pr:mstr-kiai/web-dossier#x', reason: 'BAD_NUMBER', detail: null })
  })

  it('quarantines a PR whose files cannot be read and keeps its other facts', async () => {
    const noFiles = [[(args) => args[0] === 'api' && args[1].includes('/25470/'), { code: 1, stderr: 'HTTP 502: Bad Gateway' }]]
    const { out } = await read({}, noFiles)
    expect(byNumber(out, 25470)).toMatchObject({ files: null, risky: null, firstCiGreen: true })
    expect(out.quarantine).toContainEqual({ ref: 'pr-files:mstr-kiai/web-dossier#25470', reason: 'GH_FAILED', detail: 'HTTP 502: Bad Gateway' })
    expect(out.receipts[0].status).toBe('partial')
  })

  it('returns an error receipt, never a throw, when gh cannot authenticate', async () => {
    const auth = [[() => true, { code: 4, stderr: 'HTTP 401: Bad credentials (https://api.github.com/graphql)\nTry authenticating with:  gh auth login' }]]
    const { out } = await read({ defectKeys: ['BCIN-10706'] }, auth)
    expect(out.prs).toEqual([])
    expect(out.receipts[0]).toMatchObject({ sourceId: 'github', status: 'error', error: 'HTTP 401: Bad credentials (https://api.github.com/graphql)' })
  })
})
