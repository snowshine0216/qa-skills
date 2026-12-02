import { describe, it, expect } from 'vitest'
import { evaluatePr } from '../lib/evaluate.mjs'
import { parsePrUrl, routeFor } from '../lib/routes.mjs'

const MERGE = { merged: true, mergeSha: '1111111', baseRef: 'm2021' }

function entry(name, tag, gitRepo, commit) {
  return { name, tag, components: { c: { git_repo: gitRepo, commit_hash: commit } } }
}

function target(entries, extra = {}) {
  return {
    label: 'env TEC',
    tagFor: async (name) => entries[name]?.tag ?? null,
    entryFor: async (name) => (entries[name] ? { entry: entries[name], containerVersion: '11.6.1200.0093', source: 'tags-url' } : null),
    ...extra,
  }
}

function github({ status = 'ahead', files = {} } = {}) {
  const compares = []
  return {
    compares,
    compare: (repo, base, head) => { compares.push(`${repo} ${base}...${head}`); return { status, aheadBy: 19, behindBy: 0 } },
    fileAtRef: (repo, path, ref) => {
      const text = files[`${repo}:${path}@${ref}`]
      if (text === undefined) throw new Error(`gh api repos/${repo}/contents/${path} failed: HTTP 404`)
      return text
    },
  }
}

const evalFor = (url, t, deps) => {
  const pr = parsePrUrl(url)
  return evaluatePr({ pr, route: routeFor(pr.repoFull), merge: MERGE, target: t, deps })
}

describe('evaluatePr sha image route', () => {
  it('compares the merge commit with the iserver component commit', async () => {
    const gh = github()
    const t = target({ iserver: entry('iserver', 'tag477', 'mstr-kiai/server', 'bfc5000') })
    const result = await evalFor('https://github.com/mstr-kiai/server/pull/15127', t, { github: gh })
    expect(gh.compares).toEqual(['mstr-kiai/server 1111111...bfc5000'])
    expect(result).toMatchObject({
      method: 'sha',
      verdict: 'included',
      evidence: {
        image: 'iserver', tag: 'tag477', containerVersion: '11.6.1200.0093', component: 'c', deployed: 'bfc5000',
        compareStatus: 'ahead', aheadBy: 19, behindBy: 0,
        compareUrl: 'https://github.com/mstr-kiai/server/compare/1111111...bfc5000',
        source: 'tags-url',
      },
    })
  })
  it('not-included when the deployed commit is behind', async () => {
    const t = target({ biweb: entry('biweb', 't', 'mstr-kiai/biweb', 'b100000') })
    const result = await evalFor('https://github.com/mstr-kiai/biweb/pull/1', t, { github: github({ status: 'behind' }) })
    expect(result.verdict).toBe('not-included')
  })
  it('unknown when the target does not run the image', async () => {
    const result = await evalFor('https://github.com/mstr-kiai/server/pull/1', target({}), { github: github() })
    expect(result).toMatchObject({ verdict: 'unknown', reason: 'env TEC has no iserver image' })
  })
  it('unknown with error when a read fails', async () => {
    const t = { label: 'env TEC', entryFor: async () => { throw new Error('ssh down') } }
    const result = await evalFor('https://github.com/mstr-kiai/server/pull/1', t, { github: github() })
    expect(result).toMatchObject({ verdict: 'unknown', error: 'ssh down' })
  })
})

describe('evaluatePr client-only route', () => {
  it('unknown with the route reason, without reading anything', async () => {
    const result = await evalFor('https://github.com/mstr-kiai/workstation-settings/pull/974', { label: 'env TEC', entryFor: async () => { throw new Error('must not read') } }, { github: github() })
    expect(result).toEqual({
      method: 'unknown',
      verdict: 'unknown',
      evidence: {},
      reason: 'mstr-kiai/workstation-settings ships in the Workstation app, not in a server image or container; check the Workstation build',
    })
  })
})

describe('evaluatePr productstrings route', () => {
  it('asks for a UI confirmation and lists the changed string files, without reading the target', async () => {
    const t = { label: 'env TEC', entryFor: async () => { throw new Error('must not read') } }
    const files = [
      { filename: 'WORKSTATION_HOMESCREEN_ADMIN/Strings.fdb', status: 'modified' },
      { filename: 'OLD_APP/Strings.fdb', status: 'removed' },
    ]
    const gh = { ...github(), prFiles: () => files }
    const result = await evalFor('https://github.com/mstr-kiai/productstrings/pull/17589', t, { github: gh })
    expect(result).toEqual({
      method: 'ui',
      verdict: 'unknown',
      confirmInUi: true,
      evidence: { changedFiles: ['WORKSTATION_HOMESCREEN_ADMIN/Strings.fdb'] },
      reason: 'mstr-kiai/productstrings ships string bundles that each consuming plugin pulls at build time, and no deployed build records which bundle it holds; confirm the changed strings in the served UI (new text shown, old text gone)',
    })
  })
  it('unknown with error, and no UI confirmation, when the PR files cannot be read', async () => {
    const gh = { ...github(), prFiles: () => { throw new Error('HTTP 502') } }
    const result = await evalFor('https://github.com/mstr-kiai/productstrings/pull/17589', target({}), { github: gh })
    expect(result).toEqual({ method: 'ui', verdict: 'unknown', evidence: {}, error: 'HTTP 502' })
  })
})

describe('evaluatePr compare-ref validation', () => {
  it('unknown, without calling GitHub, when the deployed ref is not a SHA or v-tag', async () => {
    const gh = github()
    const t = target({}, { ios: { path: '/a.app', source: '--ios-app' } })
    const deps = { github: gh, readAppInfo: () => ({ commit: '../../evil', version: '1' }) }
    const result = await evalFor('https://github.com/mstr-kiai/dossier-mobile/pull/1', t, deps)
    expect(result).toMatchObject({ method: 'sha', verdict: 'unknown', reason: 'deployed ref "../../evil" is not a commit SHA, a v<version> tag, or a <version>_installation_start tag' })
    expect(gh.compares).toEqual([])
  })
  it('unknown when the merge SHA is malformed', async () => {
    const gh = github()
    const pr = parsePrUrl('https://github.com/mstr-kiai/server/pull/1')
    const t = target({ iserver: entry('iserver', 't', 'mstr-kiai/server', 'bfc5000') })
    const result = await evaluatePr({ pr, route: routeFor(pr.repoFull), merge: { merged: true, mergeSha: 'HEAD~1' }, target: t, deps: { github: gh } })
    expect(result).toMatchObject({ verdict: 'unknown', reason: 'merge SHA "HEAD~1" is not a commit SHA' })
    expect(gh.compares).toEqual([])
  })
})

describe('evaluatePr RRE route', () => {
  it('maps the web-dossier commit to the exact RRE tag and compares', async () => {
    const gh = github({
      files: { 'mstr-kiai/web-dossier:production/src/react/package.json@3342000': '{"dependencies":{"@mstr/react-report-editor":"1.2612.141"}}' },
    })
    const t = target({ 'web-dossier': entry('web-dossier', 't678', 'mstr-kiai/web-dossier', '3342000') })
    const result = await evalFor('https://github.com/mstr-modules/react-report-editor/pull/1853', t, { github: gh })
    expect(gh.compares).toEqual(['mstr-modules/react-report-editor 1111111...v1.2612.141'])
    expect(result).toMatchObject({ verdict: 'included', evidence: { webDossierCommit: '3342000', rreVersion: '1.2612.141', deployed: 'v1.2612.141' } })
  })
  it('unknown for a prerelease pin, whose tag is not v<digits and dots>', async () => {
    const gh = github({
      files: { 'mstr-kiai/web-dossier:production/src/react/package.json@3342000': '{"dependencies":{"@mstr/react-report-editor":"1.2.3-rc.1"}}' },
    })
    const t = target({ 'web-dossier': entry('web-dossier', 't', 'mstr-kiai/web-dossier', '3342000') })
    const result = await evalFor('https://github.com/mstr-modules/react-report-editor/pull/1', t, { github: gh })
    expect(result).toMatchObject({ verdict: 'unknown', reason: 'deployed ref "v1.2.3-rc.1" is not a commit SHA, a v<version> tag, or a <version>_installation_start tag' })
    expect(gh.compares).toEqual([])
  })
  it('unknown when the pin is a range', async () => {
    const gh = github({
      files: { 'mstr-kiai/web-dossier:production/src/react/package.json@3342000': '{"dependencies":{"@mstr/react-report-editor":"^1.0.0"}}' },
    })
    const t = target({ 'web-dossier': entry('web-dossier', 't', 'mstr-kiai/web-dossier', '3342000') })
    const result = await evalFor('https://github.com/mstr-modules/react-report-editor/pull/1', t, { github: gh })
    expect(result).toMatchObject({ verdict: 'unknown', reason: 'range "^1.0.0" is not an exact pin' })
  })
})

describe('evaluatePr RRE dependency route (react-qualification-panel)', () => {
  const WD_PKG = 'mstr-kiai/web-dossier:production/src/react/package.json@3342000'
  const RRE_PKG = 'mstr-modules/react-report-editor:production/package.json@v1.2701.39'
  const url = 'https://github.com/mstr-modules/react-qualification-panel/pull/643'
  const t = () => target({ 'web-dossier': entry('web-dossier', 't', 'mstr-kiai/web-dossier', '3342000') })
  it('follows web-dossier -> RRE pin -> qualification-panel pin and compares with its tag', async () => {
    const gh = github({
      files: {
        [WD_PKG]: '{"dependencies":{"@mstr/react-report-editor":"1.2701.39"}}',
        [RRE_PKG]: '{"dependencies":{"@mstr/react-qualification-panel":"1.2701.6"}}',
      },
    })
    const result = await evalFor(url, t(), { github: gh })
    expect(gh.compares).toEqual(['mstr-modules/react-qualification-panel 1111111...v1.2701.6'])
    expect(result).toMatchObject({
      method: 'sha',
      verdict: 'included',
      evidence: { webDossierCommit: '3342000', rreVersion: '1.2701.39', package: '@mstr/react-qualification-panel', packageVersion: '1.2701.6', deployed: 'v1.2701.6' },
    })
  })
  it('unknown, naming the RRE hop, when RRE does not pin the package', async () => {
    const gh = github({ files: { [WD_PKG]: '{"dependencies":{"@mstr/react-report-editor":"1.2701.39"}}', [RRE_PKG]: '{"dependencies":{}}' } })
    const result = await evalFor(url, t(), { github: gh })
    expect(result).toMatchObject({ verdict: 'unknown', reason: 'react-report-editor v1.2701.39: @mstr/react-qualification-panel is not a dependency' })
    expect(gh.compares).toEqual([])
  })
  it('unknown when web-dossier pins no exact RRE', async () => {
    const gh = github({ files: { [WD_PKG]: '{"dependencies":{"@mstr/react-report-editor":"^1.0.0"}}' } })
    const result = await evalFor(url, t(), { github: gh })
    expect(result).toMatchObject({ verdict: 'unknown', reason: 'range "^1.0.0" is not an exact pin' })
  })
})

describe('evaluatePr iOS route', () => {
  const url = 'https://github.com/mstr-kiai/dossier-mobile/pull/3248'
  it('compares the app commit_id', async () => {
    const t = target({}, { ios: { path: '/a.app', source: '--ios-app' } })
    const deps = { github: github(), readAppInfo: () => ({ commit: '68d1000', version: '11.6.1200.75394' }) }
    const result = await evalFor(url, t, deps)
    expect(result).toMatchObject({ verdict: 'included', evidence: { app: '/a.app', appVersion: '11.6.1200.75394', deployed: '68d1000' } })
  })
  it('unknown without an app', async () => {
    const result = await evalFor(url, target({}), { github: github() })
    expect(result).toMatchObject({ verdict: 'unknown', reason: 'pass --ios-app <path> or --ios-device <name|udid>' })
  })
  it('unknown with the lookup error', async () => {
    const result = await evalFor(url, target({}, { ios: { error: 'not installed' } }), { github: github() })
    expect(result).toMatchObject({ verdict: 'unknown', error: 'not installed' })
  })
})

describe('evaluatePr unsupported repository', () => {
  it('unknown with no route', async () => {
    const result = await evalFor('https://github.com/a/b/pull/1', target({}), { github: github() })
    expect(result).toEqual({ method: 'unknown', verdict: 'unknown', evidence: {}, reason: 'no inclusion route for a/b' })
  })
})

describe('evaluatePr on a nearest-below build', () => {
  const near = { deployedTag: 'm2021-.-11.7.0100.00306', usedTag: 'm2021-.-11.7.0100.00286' }
  const t = () => ({
    label: 'env TEC',
    tagFor: async () => near.deployedTag,
    entryFor: async () => ({ entry: entry('iserver', near.usedTag, 'mstr-kiai/server', 'abc2860'), containerVersion: '11.7.0100.0024', source: 'tags-url', nearestBelow: near }),
  })
  it('keeps included: the deployed build is newer on the same branch', async () => {
    const result = await evalFor('https://github.com/mstr-kiai/server/pull/15127', t(), { github: github({ status: 'ahead' }) })
    expect(result).toMatchObject({ verdict: 'included', evidence: { nearestBelow: near } })
  })
  it('turns not-included into unknown: the fix may sit between the two builds', async () => {
    const result = await evalFor('https://github.com/mstr-kiai/server/pull/15127', t(), { github: github({ status: 'diverged' }) })
    expect(result.verdict).toBe('unknown')
    expect(result.reason).toMatch(/nearest build below.*00286.*00306/)
  })
})

