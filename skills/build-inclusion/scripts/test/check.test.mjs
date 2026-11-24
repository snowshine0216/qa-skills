import { describe, it, expect } from 'vitest'
import { runCheck } from '../lib/check.mjs'

const SERVER_PR = 'https://github.com/mstr-kiai/server/pull/15127'
const IOS_PR = 'https://github.com/mstr-kiai/dossier-mobile/pull/3248'
const MOJO_PR = 'https://github.com/mstr-kiai/mojojs/pull/10752'
const BINSOURCE_PR = 'https://github.com/mstr-kiai/binsource/pull/1402'
const STRINGS_PR = 'https://github.com/mstr-kiai/productstrings/pull/17589'
const PDS_PATCH = '-<P INCREMENTAL_UPDATE="11.06.10.0000">\n+<P INCREMENTAL_UPDATE="11.06.12.0000">\n+<PROPERTYDEF NAME="ApplyAll"/>'

const iserver = (tag, commit) => ({ name: 'iserver', tag, components: { BIN: { git_repo: 'mstr-kiai/server', commit_hash: commit } } })
const webDossier = (tag) => ({ name: 'web-dossier', tag, components: { wd: { git_repo: 'mstr-kiai/web-dossier', commit_hash: 'dd00000' } } })

const SLOT = {
  QA_ENV_TEC_KIND: 'k3s',
  QA_ENV_TEC_HOST: 'h',
  QA_ENV_TEC_SSH_USER: 'u',
  QA_ENV_TEC_SSH_PASS: 'pw',
  QA_ENV_TEC_LIBRARY_URL: 'https://lib',
}

// `included` lists the deployed heads that contain the merge commit.
function makeDeps({ tags = {}, latest = '11.6.1200.0093', images = { iserver: 'abc0000' }, included = [], merged = true, mergeSha = '1111111', baseRef = 'm2021', apps = {}, latestApp = null, slotError, files = [] } = {}) {
  const asked = []
  return {
    asked,
    config: SLOT,
    now: () => new Date('2026-11-17T12:00:00Z'),
    github: {
      pull: () => ({ merged, mergeSha: merged ? mergeSha : null, baseRef }),
      compare: (repo, base, head) => ({ status: included.includes(head) ? 'ahead' : 'behind', aheadBy: 1, behindBy: 1 }),
      prFiles: () => files,
      tagRefs: () => ['refs/tags/11.6.1200.0093_installation_start'],
      fileAtRef: () => "a('isVizCopyContentEnabled')",
    },
    devops: {
      dockerTagsUrl: (v) => `tags?${v}`,
      latest: async (branch) => { asked.push(`latest:${branch}`); return { latest_container_version: latest } },
      dockerTags: async (v) => tags[v] ?? { images: [] },
    },
    readSlotImages: () => {
      if (slotError) throw new Error(slotError)
      return { images, walkStart: null, source: 'k3s' }
    },
    readAppInfo: (path) => {
      if (!apps[path]) throw new Error(`no commit_id in ${path}/Info.plist`)
      return apps[path]
    },
    installedApp: () => ({ path: '/sim/App.app', udid: 'U1', name: 'iPad', via: 'bundle-dir' }),
    latestAppPath: () => latestApp,
    served: () => ({ status: 200, body: 'a(b)' }),
  }
}

const opts = (over) => ({ prs: [SERVER_PR], key: 'BCFR-6784', env: 'TEC', container: null, iosApp: null, iosDevice: null, branch: null, json: true, ...over })

describe('runCheck', () => {
  it('VERIFY when the env includes every PR; latest is not consulted', async () => {
    const deps = makeDeps({ images: { iserver: 't477' }, tags: { '11.6.1200.0093': { images: [iserver('t477', 'bfc5000')] } }, included: ['bfc5000'] })
    const { result, exitCode } = await runCheck(opts(), deps)
    expect(exitCode).toBe(0)
    expect(result).toMatchObject({
      schema: 'build-inclusion/check/v1',
      key: 'BCFR-6784',
      checkedAt: '2026-11-17T12:00:00.000Z',
      target: { label: 'env TEC' },
      verdict: 'included',
      nextAction: 'VERIFY',
      latest: null,
    })
    expect(result.prs[0]).toMatchObject({ repo: 'mstr-kiai/server', number: 15127, method: 'sha', verdict: 'included', mergeSha: '1111111', action: 'VERIFY' })
  })

  it('AWAIT_ENV_UPGRADE when the env lacks it and the latest container has it', async () => {
    const deps = makeDeps({
      latest: '11.6.1200.0094',
      images: { iserver: 't477' },
      tags: {
        '11.6.1200.0094': { images: [iserver('t480', 'abc0001')] },
        '11.6.1200.0093': { images: [iserver('t477', 'bfc5000')] },
      },
      included: ['abc0001'],
    })
    const { result } = await runCheck(opts(), deps)
    expect(result.verdict).toBe('not-included')
    expect(result.nextAction).toBe('AWAIT_ENV_UPGRADE')
    expect(result.latest).toEqual({ label: 'container 11.6.1200.0094', containerVersion: '11.6.1200.0094', iosApp: null })
    expect(result.prs[0].latest).toMatchObject({ verdict: 'included', evidence: { tag: 't480' } })
    expect(result.hint).toContain('plan only: bash skills/build-inclusion/scripts/run.sh upgrade --env TEC --version 11.6.1200.0094')
    expect(result.hint).not.toContain('--allow-upgrade')
  })

  it('WAITING_FOR_BUILD when the latest container runs the same image', async () => {
    const deps = makeDeps({ images: { iserver: 't477' }, tags: { '11.6.1200.0093': { images: [iserver('t477', 'bfc5000')] } } })
    const { result } = await runCheck(opts(), deps)
    expect(result.prs[0].latest).toMatchObject({ verdict: 'not-included', sameBuild: true })
    expect(result.nextAction).toBe('WAITING_FOR_BUILD')
    expect(result.hint).toMatch(/not BLOCKED/)
  })

  it('takes the branch from the env image tags, not a fixed m2021 (m2612 env)', async () => {
    const tag = 'm2612-.-11.6.1200.00477'
    const deps = makeDeps({
      latest: '11.6.1200.0094',
      baseRef: 'm2612',
      images: { iserver: tag },
      tags: {
        '11.6.1200.0094': { images: [iserver('m2612-.-11.6.1200.00480', 'abc0001')] },
        '11.6.1200.0093': { images: [iserver(tag, 'bfc5000')] },
      },
      included: ['abc0001'],
    })
    const { result } = await runCheck(opts(), deps)
    expect(result).toMatchObject({ branch: 'm2612', branchSource: 'target', nextAction: 'AWAIT_ENV_UPGRADE' })
    expect(deps.asked.every((q) => q === 'latest:m2612')).toBe(true)
    expect(result.prs[0].warning).toBeUndefined()
    expect(result.hint).toMatch(/--branch m2612$/)
  })

  it('--branch overrides the detected branch', async () => {
    const deps = makeDeps({ images: { iserver: 'm2612-.-x' }, tags: { '11.6.1200.0093': { images: [iserver('m2612-.-x', 'bfc5000')] } } })
    const { result } = await runCheck(opts({ branch: 'm2603' }), deps)
    expect(result).toMatchObject({ branch: 'm2603', branchSource: 'flag' })
    expect(deps.asked).toContain('latest:m2603')
  })

  it('warns when the PR was merged into another branch than the target runs', async () => {
    const deps = makeDeps({ images: { iserver: 'm2612-.-x' }, tags: { '11.6.1200.0093': { images: [iserver('m2612-.-x', 'bfc5000')] } } })
    const { result } = await runCheck(opts(), deps)
    expect(result.prs[0]).toMatchObject({ baseRef: 'm2021', warning: expect.stringMatching(/PR merged into m2021, but the target runs m2612/) })
  })

  it('says why the branch fell back to the default', async () => {
    const base = makeDeps()
    const deps = { ...base, devops: { ...base.devops, dockerTags: async () => { throw new Error('devops-api tags?x returned HTTP 502') } } }
    const { result } = await runCheck(opts({ env: null, container: '11.6.1200.0093' }), deps)
    expect(result).toMatchObject({ branch: 'm2021', branchSource: 'default', branchError: 'devops-api tags?x returned HTTP 502' })
  })

  it('UNKNOWN for an unmerged PR, and the hint says so', async () => {
    const { result } = await runCheck(opts(), makeDeps({ merged: false }))
    expect(result.prs[0]).toMatchObject({ verdict: 'unknown', reason: 'PR not merged', action: 'UNKNOWN' })
    expect(result.prs[0].latest).toBeUndefined()
    expect(result.nextAction).toBe('UNKNOWN')
    expect(result.hint).toBe('missing evidence: mstr-kiai/server#15127: PR not merged')
  })

  it('UNKNOWN for a merged PR whose merge SHA is malformed (no repository read)', async () => {
    const deps = makeDeps({ mergeSha: 'main' })
    const { result } = await runCheck(opts(), { ...deps, readSlotImages: () => { throw new Error('must not read') } })
    expect(result.prs[0]).toMatchObject({ verdict: 'unknown', reason: 'merge SHA "main" is not a commit SHA', action: 'UNKNOWN' })
  })

  it('INSTALL_APP when the installed app lacks the fix and the fetched build has it', async () => {
    const deps = makeDeps({
      apps: { '/sim/App.app': { commit: 'abc0000', version: '75370' }, '/latest/App.app': { commit: 'abc0001', version: '75394' } },
      latestApp: '/latest/App.app',
      included: ['abc0001'],
    })
    const { result, exitCode } = await runCheck(opts({ prs: [IOS_PR], key: 'BCIN-10815', env: null, iosDevice: 'iPad' }), deps)
    expect(exitCode).toBe(0)
    expect(result.target.label).toBe('iOS app')
    expect(result.prs[0]).toMatchObject({ verdict: 'not-included', evidence: { appVersion: '75370' }, latest: { verdict: 'included' } })
    expect(result.nextAction).toBe('INSTALL_APP')
    expect(result.hint).toContain('ios-install --app "/latest/App.app" --device "iPad"')
  })

  it('UNKNOWN for mojojs when the latest container ships a newer web-dossier', async () => {
    const files = [{ filename: 'production/code/mojo/js/source/vi/A.js', status: 'modified', patch: "+ a('isVizCopyContentEnabled')" }]
    const deps = makeDeps({ files, images: { 'web-dossier': 'wd678' }, tags: { '11.6.1200.0093': { images: [webDossier('wd680')] } } })
    const { result } = await runCheck(opts({ prs: [MOJO_PR] }), deps)
    expect(result.prs[0].verdict).toBe('not-included')
    expect(result.nextAction).toBe('UNKNOWN')
    expect(result.missing[0]).toMatch(/mstr-kiai\/mojojs#10752: .*web-dossier wd680/)
  })

  it('VERIFY for an included binsource PR, with the metadata update it needs (issue #1242)', async () => {
    const deps = makeDeps({
      images: { iserver: 'm2021-.-11.6.1200.00477' },
      tags: { '11.6.1200.0093': { images: [iserver('m2021-.-11.6.1200.00477', 'bfc5000')] } },
      included: ['11.6.1200.0093_installation_start'],
      files: [{ filename: 'CNFGPROP.PDS', status: 'modified', patch: PDS_PATCH }],
    })
    const { result, exitCode } = await runCheck(opts({ prs: [BINSOURCE_PR] }), deps)
    expect(exitCode).toBe(0)
    expect(result.prs[0]).toMatchObject({
      verdict: 'included',
      evidence: { snapshot: '11.6.1200.0093_installation_start' },
      requires: { metadataUpdate: '11.06.12.0000', files: ['CNFGPROP.PDS'] },
    })
    expect(result.requires).toEqual([{ pr: 'mstr-kiai/binsource#1402', metadataUpdate: '11.06.12.0000' }])
    expect(result.branchError).toBeUndefined()
    expect(result.nextAction).toBe('VERIFY')
    expect(result.hint).toContain('requires: metadata update to 11.06.12.0000 (mstr-kiai/binsource#1402)')
  })

  it('exits 3 when the PR files for the metadata check cannot be read', async () => {
    const base = makeDeps({ images: { iserver: 't' }, tags: { '11.6.1200.0093': { images: [iserver('t', 'c')] } }, included: ['11.6.1200.0093_installation_start'] })
    const deps = { ...base, github: { ...base.github, prFiles: () => { throw new Error('gh api repos/mstr-kiai/binsource/pulls/1402/files failed: HTTP 502') } } }
    const { result, exitCode } = await runCheck(opts({ prs: [BINSOURCE_PR] }), deps)
    expect(exitCode).toBe(3)
    expect(result.prs[0].requires).toEqual({ error: 'gh api repos/mstr-kiai/binsource/pulls/1402/files failed: HTTP 502' })
  })

  it('no metadata requirement for routes that do not ship PDS files', async () => {
    const deps = makeDeps({ images: { iserver: 't477' }, tags: { '11.6.1200.0093': { images: [iserver('t477', 'bfc5000')] } }, included: ['bfc5000'], files: [{ filename: 'CNFGPROP.PDS', patch: PDS_PATCH }] })
    const { result } = await runCheck(opts(), deps)
    expect(result.prs[0].requires).toBeUndefined()
    expect(result.requires).toEqual([])
  })

  it('exits 3 when an evidence read fails, still returning a result', async () => {
    const { result, exitCode } = await runCheck(opts(), makeDeps({ slotError: 'k3s image read failed (exit 255): denied' }))
    expect(exitCode).toBe(3)
    expect(result.prs[0]).toMatchObject({ verdict: 'unknown', error: 'k3s image read failed (exit 255): denied', action: 'UNKNOWN' })
  })

  it('CONFIRM_IN_UI for a productstrings PR merged into next, with no branch warning', async () => {
    const files = [{ filename: 'WORKSTATION_HOMESCREEN_ADMIN/Strings.fdb', status: 'modified' }]
    const deps = makeDeps({ images: { iserver: 'm2021-.-11.6.1200.0093' }, baseRef: 'next', files })
    const { result, exitCode } = await runCheck(opts({ prs: [STRINGS_PR] }), deps)
    expect(exitCode).toBe(0)
    expect(result).toMatchObject({ branch: 'm2021', verdict: 'unknown', nextAction: 'CONFIRM_IN_UI', missing: [] })
    expect(result.prs[0]).toMatchObject({ method: 'ui', verdict: 'unknown', action: 'CONFIRM_IN_UI', baseRef: 'next' })
    expect(result.prs[0].warning).toBeUndefined()
    expect(result.hint).toMatch(/^no build records mstr-kiai\/productstrings#17589; confirm each changed string/)
  })

  it('UNKNOWN, not CONFIRM_IN_UI, for an unmerged productstrings PR', async () => {
    const { result } = await runCheck(opts({ prs: [STRINGS_PR] }), makeDeps({ merged: false, baseRef: 'next' }))
    expect(result).toMatchObject({ nextAction: 'UNKNOWN', missing: ['mstr-kiai/productstrings#17589: PR not merged'] })
  })

  it('exits 1 for an invalid slot', async () => {
    const deps = { ...makeDeps(), config: {} }
    const { exitCode, error } = await runCheck(opts(), deps)
    expect(exitCode).toBe(1)
    expect(error).toMatch(/QA_ENV_TEC_KIND/)
  })
})
