import { describe, it, expect } from 'vitest'
import { pinnedVersion, findPinBump, pinVerdict, evaluatePin, PIN_MARGIN_HOURS } from '../lib/pin.mjs'
import { routeFor } from '../lib/routes.mjs'

const INFO = JSON.stringify({ dependencies: { 'admin-rest': { nexus_info: { artifact_id: 'admin-rest', version: '11.6.1200.00457' } } } })

describe('pinnedVersion', () => {
  it('reads the Nexus version web-dossier pins', () => {
    expect(pinnedVersion(INFO, 'admin-rest')).toEqual({ version: '11.6.1200.00457' })
  })
  it('errors for a missing, non-exact, or unreadable pin', () => {
    expect(pinnedVersion('{}', 'admin-rest').error).toBe('artifacts_info.json pins no admin-rest version')
    expect(pinnedVersion(JSON.stringify({ dependencies: { 'admin-rest': { nexus_info: { version: 'latest' } } } }), 'admin-rest').error)
      .toBe('admin-rest pin "latest" is not an exact version')
    expect(pinnedVersion('nope', 'admin-rest').error).toBe('artifacts_info.json is not valid JSON')
  })
})

describe('findPinBump', () => {
  const commits = [
    { sha: 'c3', date: '2026-11-20T18:00:00Z', message: 'update artifacts_info.json file. label: monitor_office_loader. office-loader: from 11.6.1200.00095 to 11.6.1200.00096' },
    { sha: 'c2', date: '2026-11-20T15:18:29Z', message: 'update artifacts_info.json file. label: monitor_admin_rest. admin-rest: from 11.6.1200.00456 to 11.6.1200.00457' },
    { sha: 'c1', date: '2026-11-20T12:18:54Z', message: 'admin-rest: from 11.6.1200.00451 to 11.6.1200.00456' },
  ]
  it('finds the newest commit that bumped the artifact to the pinned version', () => {
    expect(findPinBump(commits, 'admin-rest', '11.6.1200.00457')).toEqual({ ...commits[1], from: '11.6.1200.00456' })
  })
  it('does not match a longer version', () => {
    expect(findPinBump(commits, 'admin-rest', '11.6.1200.0045')).toBeNull()
  })
})

describe('pinVerdict', () => {
  const bumpAt = '2026-11-20T15:18:29Z'
  it('not-included when the PR merged after the pinned build reached web-dossier', () => {
    expect(pinVerdict({ mergedAt: '2026-11-20T15:30:00Z', bumpAt })).toEqual({ verdict: 'not-included' })
  })
  it('included when the PR merged at least the margin before', () => {
    expect(PIN_MARGIN_HOURS).toBe(6)
    expect(pinVerdict({ mergedAt: '2026-11-19T10:37:30Z', bumpAt })).toEqual({ verdict: 'included' })
  })
  it('unknown inside the margin: the pinned build may have started before the merge', () => {
    expect(pinVerdict({ mergedAt: '2026-11-20T12:00:00Z', bumpAt })).toEqual({
      verdict: 'unknown',
      reason: 'merged 3.3 h before the pinned build reached web-dossier (margin 6 h); the build may predate the merge',
    })
  })
  it('unknown without a merge time', () => {
    expect(pinVerdict({ mergedAt: null, bumpAt }).verdict).toBe('unknown')
  })
})

const WD_TAG = 'm2021-.-11.6.1200.00878'
const webDossier = { name: 'web-dossier', tag: WD_TAG, components: { 'web-dossier': { git_repo: 'mstr-kiai/web-dossier', commit_hash: 'd502d61a' } } }

function deps({ commits, pages, info = INFO } = {}) {
  const calls = []
  return {
    calls,
    github: {
      fileAtRef: (repo, path, ref) => { calls.push(`file ${repo}:${path}@${ref}`); return info },
      fileCommits: (repo, path, ref, page) => {
        calls.push(`commits ${repo}:${path}@${ref} p${page}`)
        return pages ? pages[page - 1] ?? [] : page === 1 ? commits : []
      },
    },
  }
}

const target = { label: 'env TEC', entryFor: async (name) => (name === 'web-dossier' ? { entry: webDossier, containerVersion: '11.6.1200.0146', source: 'tags' } : null) }
const BUMP = [{ sha: 'c2', date: '2026-11-20T15:18:29Z', message: 'admin-rest: from 11.6.1200.00456 to 11.6.1200.00457' }]

const input = (d, merge = {}) => ({
  pr: { repoFull: 'mstr-kiai/admin-rest', number: 11784 },
  route: routeFor('mstr-kiai/admin-rest'),
  merge: { merged: true, mergeSha: '3d8cb51', baseRef: 'm2021', mergedAt: '2026-11-19T10:37:30Z', ...merge },
  target,
  deps: d,
})

describe('evaluatePin', () => {
  it('included: merged well before web-dossier picked up the pinned admin-rest build', async () => {
    const d = deps({ commits: BUMP })
    const result = await evaluatePin(input(d))
    expect(d.calls).toEqual([
      'file mstr-kiai/web-dossier:artifacts_info.json@d502d61a',
      'commits mstr-kiai/web-dossier:artifacts_info.json@d502d61a p1',
    ])
    expect(result).toMatchObject({
      method: 'pin',
      verdict: 'included',
      evidence: {
        image: 'web-dossier', tag: WD_TAG, webDossierCommit: 'd502d61a', pinnedArtifact: 'admin-rest', pinnedVersion: '11.6.1200.00457',
        pinBumpCommit: 'c2', pinBumpAt: '2026-11-20T15:18:29Z', mergedAt: '2026-11-19T10:37:30Z', marginHours: 6,
      },
    })
  })
  it('stops at a short page of history', async () => {
    const d = deps({ commits: [] })
    await evaluatePin(input(d))
    expect(d.calls.filter((c) => c.startsWith('commits'))).toHaveLength(1)
  })
  it('reads up to 3 full pages of history to find the bump', async () => {
    const full = Array.from({ length: 100 }, (_, i) => ({ sha: `x${i}`, date: '2026-11-20T00:00:00Z', message: 'office-loader: from 1 to 2' }))
    const d = deps({ pages: [full, full, full, BUMP] })
    const result = await evaluatePin(input(d))
    expect(d.calls.filter((c) => c.startsWith('commits'))).toHaveLength(3)
    expect(result).toMatchObject({
      verdict: 'unknown',
      reason: 'no web-dossier commit in the last 300 changes to artifacts_info.json bumps admin-rest to 11.6.1200.00457',
    })
  })
  it('unknown when the bump moved the pin back to an older build', async () => {
    const rollback = [{ sha: 'r1', date: '2026-11-20T15:18:29Z', message: 'admin-rest: from 11.6.1200.00460 to 11.6.1200.00457' }]
    const result = await evaluatePin(input(deps({ commits: rollback })))
    expect(result).toMatchObject({
      verdict: 'unknown',
      reason: 'the pin moved back from 11.6.1200.00460 to 11.6.1200.00457; the bump time does not date an older build',
    })
  })
  it('unknown when the PR targets another branch than web-dossier pins', async () => {
    const result = await evaluatePin(input(deps({ commits: BUMP }), { baseRef: 'm2612' }))
    expect(result).toMatchObject({ verdict: 'unknown', reason: 'PR merged into m2612; web-dossier m2021-.-11.6.1200.00878 pins m2021 builds of admin-rest' })
  })
})

describe('evaluatePin through admin-hub (workstation-homescreen-admin)', () => {
  const HS_TAG = 'm2021-.-11.7.0100.00261'
  const wd = {
    name: 'web-dossier',
    tag: HS_TAG,
    components: {
      'web-dossier': { git_repo: 'mstr-kiai/web-dossier', commit_hash: '60fecf30' },
      'admin-hub': { git_repo: 'mstr-kiai/admin-hub', commit_hash: 'a482b7ab' },
    },
  }
  const hsTarget = { label: 'env TEC', entryFor: async (name) => (name === 'web-dossier' ? { entry: wd, containerVersion: '11.7.0100.0021', source: 'tags' } : null) }
  const HS_INFO = JSON.stringify({ dependencies: { 'workstation-homescreen-admin': { nexus_info: { version: '11.7.0100.00014' } } } })
  const HS_BUMP = [{
    sha: 'h14',
    date: '2026-11-30T08:20:35Z',
    message: 'update artifacts_info.json file. label: ci. workstation-homescreen-admin: from 11.7.0100.00013 to 11.7.0100.00014',
  }]
  const hsInput = (d, merge = {}) => ({
    pr: { repoFull: 'mstr-kiai/workstation-homescreen-admin', number: 953 },
    route: routeFor('mstr-kiai/workstation-homescreen-admin'),
    merge: { merged: true, mergeSha: '9530000', baseRef: 'm2021', mergedAt: '2026-11-26T09:37:49Z', ...merge },
    target: hsTarget,
    deps: d,
  })

  it('reads the pin from the admin-hub commit in the web-dossier image', async () => {
    const d = deps({ commits: HS_BUMP, info: HS_INFO })
    const result = await evaluatePin(hsInput(d))
    expect(d.calls).toEqual([
      'file mstr-kiai/admin-hub:artifacts_info.json@a482b7ab',
      'commits mstr-kiai/admin-hub:artifacts_info.json@a482b7ab p1',
    ])
    expect(result).toMatchObject({
      method: 'pin',
      verdict: 'included',
      evidence: {
        image: 'web-dossier', tag: HS_TAG, component: 'admin-hub', pinnedBy: 'mstr-kiai/admin-hub', pinnedByCommit: 'a482b7ab',
        pinnedArtifact: 'workstation-homescreen-admin', pinnedVersion: '11.7.0100.00014', pinBumpCommit: 'h14',
      },
    })
    expect(result.evidence.webDossierCommit).toBeUndefined()
  })
  it('not-included when merged after the bump, and names admin-hub in its reasons', async () => {
    const late = await evaluatePin(hsInput(deps({ commits: HS_BUMP, info: HS_INFO }), { mergedAt: '2026-11-30T09:00:00Z' }))
    expect(late.verdict).toBe('not-included')
    const close = await evaluatePin(hsInput(deps({ commits: HS_BUMP, info: HS_INFO }), { mergedAt: '2026-11-30T07:42:35Z' }))
    expect(close).toMatchObject({ verdict: 'unknown', reason: 'merged 0.6 h before the pinned build reached admin-hub (margin 6 h); the build may predate the merge' })
    const none = await evaluatePin(hsInput(deps({ commits: [], info: HS_INFO })))
    expect(none.reason).toBe('no admin-hub commit in the last 300 changes to artifacts_info.json bumps workstation-homescreen-admin to 11.7.0100.00014')
  })
  it('unknown when the PR targets another branch', async () => {
    const result = await evaluatePin(hsInput(deps({ commits: HS_BUMP, info: HS_INFO }), { baseRef: 'm2612' }))
    expect(result).toMatchObject({
      verdict: 'unknown',
      reason: `PR merged into m2612; admin-hub in web-dossier ${HS_TAG} pins m2021 builds of workstation-homescreen-admin`,
    })
  })
})
