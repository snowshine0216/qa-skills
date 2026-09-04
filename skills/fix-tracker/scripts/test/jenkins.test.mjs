// skills/fix-tracker/scripts/test/jenkins.test.mjs
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { correlateBuild, correlateBuildByVersion, findWarBuild, findImageBuildByVersion, warBuildRows, listBuildRows, listWarBuilds, imageBuildRows, listImageBuilds, buildRows } from '../lib/jenkins.mjs'

const FIX = join(dirname(fileURLToPath(import.meta.url)), 'fixtures')
const read = (f) => readFileSync(join(FIX, f), 'utf8')

describe('buildRows', () => {
  it('falls back to APPLICATION_COMMIT_HASH when Jenkins BuildData is absent', () => {
    const actions = [{ parameters: [
      { name: 'APPLICATION_VERSION', value: '11.6.1000.00296' },
      { name: 'APPLICATION_COMMIT_HASH', value: 'server-commit' },
    ] }]
    expect(buildRows({ builds: [{ number: 1, result: 'SUCCESS', actions }] })).toEqual([
      { number: 1, result: 'SUCCESS', version: '11.6.1000.00296', dockerTag: null, checkoutSha: 'server-commit', url: null },
    ])
  })

  it('retains the parsed METRICS_DOCKER tag on generic image rows', () => {
    const actions = [{ _class: 'hudson.model.ParametersAction', parameters: [{ name: 'METRICS_DOCKER', value: '[{"DOCKER_BUILD_REPOSITORY":"web-dossier","DOCKER_BUILD_TAG":"m2021-.-11.6.1000.00278"}]' }] }]
    expect(buildRows({ builds: [{ number: 2, result: 'SUCCESS', actions }] })[0].dockerTag).toBe('m2021-.-11.6.1000.00278')
  })

  it('selects an iserver tag when the route declares its Docker repository', () => {
    const actions = [{ _class: 'hudson.model.ParametersAction', parameters: [{ name: 'METRICS_DOCKER', value: '[{"DOCKER_BUILD_REPOSITORY":"iserver","DOCKER_BUILD_TAG":"iserver-tag"},{"DOCKER_BUILD_REPOSITORY":"web-dossier","DOCKER_BUILD_TAG":"wrong"}]' }] }]
    expect(buildRows({ builds: [{ number: 3, actions }] }, 'iserver')[0].dockerTag).toBe('iserver-tag')
  })
})

describe('listBuildRows', () => {
  it('forwards the configured CI to the runner', () => {
    const calls = []
    listBuildRows('configured-job', 60, (args, ci) => {
      calls.push({ args, ci })
      return JSON.stringify({ builds: [] })
    }, undefined, 'configured-ci')
    expect(calls[0].ci).toBe('configured-ci')
  })
})

describe('correlateBuild (first build whose changeSet holds the commit)', () => {
  it('picks build 842 (lowest number) over 843, both containing the commit', () => {
    const builds = JSON.parse(read('stage1-dev-builds.json'))
    expect(correlateBuild(builds, '6be12ea0')).toEqual({ number: 842, result: 'SUCCESS' })
  })
  it('returns null when the commit is in no build within the window', () => {
    const builds = JSON.parse(read('stage1-dev-builds.json'))
    expect(correlateBuild(builds, 'deadbeef')).toBeNull()
  })
})

describe('findWarBuild', () => {
  it('correlates the build then extracts APPLICATION_VERSION from its build detail (real mstr_internal shape: ParametersAction, not injectedEnvVars)', () => {
    const run = (args) => {
      const s = args.join(' ')
      if (s.includes('changeSet')) return read('stage1-dev-builds.json')
      if (s.includes('injectedEnvVars') || s.includes('/api/json')) return read('war-build-injectedEnvVars.json')
      throw new Error(`unexpected jenkins call: ${s}`)
    }
    const r = findWarBuild('web-dossier-.-m2021-.-stage-1-dev', '6be12ea0', 60, run)
    // B7: warVersion stays the plain value (equality use elsewhere); a non-'params'
    // source is surfaced separately via warVersionSource for config-drift visibility.
    expect(r).toEqual({ number: 842, result: 'SUCCESS', warVersion: '11.6.0700.01404', warVersionSource: 'params' })
  })

  it('B7: surfaces a non-params provenance (BUILD_TAG fallback = config drift) via warVersionSource', () => {
    const run = (args) => {
      const s = args.join(' ')
      if (s.includes('changeSet')) return read('stage1-dev-builds.json')
      if (s.includes('injectedEnvVars') || s.includes('/api/json')) return JSON.stringify({ envMap: { BUILD_TAG: 'jenkins-x-842' } })
      throw new Error(`unexpected jenkins call: ${s}`)
    }
    const r = findWarBuild('web-dossier-.-m2021-.-stage-1-dev', '6be12ea0', 60, run)
    expect(r).toEqual({ number: 842, result: 'SUCCESS', warVersion: 'jenkins-x-842', warVersionSource: 'build_tag' })
  })
})

describe('correlateBuildByVersion (image job — matched by APPLICATION_VERSION, not commit)', () => {
  it('picks the build whose APPLICATION_VERSION equals the war version', () => {
    const builds = JSON.parse(read('image-builds.json'))
    expect(correlateBuildByVersion(builds, '11.6.0700.01413')).toEqual({ number: 26565, result: 'SUCCESS' })
  })
  it('returns null when no build carries that version within the window', () => {
    const builds = JSON.parse(read('image-builds.json'))
    expect(correlateBuildByVersion(builds, '11.6.0700.99999')).toBeNull()
  })

  it('returns null for a null/empty version instead of matching a versionless build', () => {
    // A build with no APPLICATION_VERSION parses to value===null; correlating on null
    // must NOT match it (would falsely report an image for a war with no real version).
    const builds = { builds: [{ number: 10, result: 'SUCCESS' }] }
    expect(correlateBuildByVersion(builds, null)).toBeNull()
    expect(correlateBuildByVersion(builds, '')).toBeNull()
  })

  it('picks the newest build when a version was retried (newer SUCCESS beats older FAILURE)', () => {
    const av = (v) => [{ _class: 'hudson.model.ParametersAction', parameters: [{ name: 'APPLICATION_VERSION', value: v }] }]
    const builds = { builds: [
      { number: 100, result: 'FAILURE', actions: av('11.6.0700.01500') },
      { number: 105, result: 'SUCCESS', actions: av('11.6.0700.01500') },
    ] }
    expect(correlateBuildByVersion(builds, '11.6.0700.01500')).toEqual({ number: 105, result: 'SUCCESS' })
  })
})

// Retention-robust war correlation (BCIN-8897): once Jenkins discards the build that
// first carried the fix, changeSet correlation can never find it. warBuildRows exposes
// each surviving build's built git revision (lastBuiltRevision.SHA1) + version + result so
// resolve.mjs can fall back to git-ancestry (earliest surviving build whose revision
// descends from the merge commit).
describe('warBuildRows (pure: surviving builds -> {number, result, gitSha, warVersion}, ascending)', () => {
  const rev = (sha) => ({ _class: 'hudson.plugins.git.util.BuildData', lastBuiltRevision: { SHA1: sha } })
  const av = (v) => ({ _class: 'hudson.model.ParametersAction', parameters: [{ name: 'APPLICATION_VERSION', value: v }] })

  it('parses the built git sha + APPLICATION_VERSION (+ its provenance) per build, sorted lowest-number first', () => {
    const buildsJson = { builds: [
      { number: 33970, result: 'SUCCESS', actions: [rev('260b8030'), av('11.6.0800.00023')] },
      { number: 33941, result: 'SUCCESS', actions: [rev('00ccc840'), av('11.6.0700.01378')] },
    ] }
    expect(warBuildRows(buildsJson)).toEqual([
      { number: 33941, result: 'SUCCESS', gitSha: '00ccc840', warVersion: '11.6.0700.01378', warVersionSource: 'params' },
      { number: 33970, result: 'SUCCESS', gitSha: '260b8030', warVersion: '11.6.0800.00023', warVersionSource: 'params' },
    ])
  })

  it('tolerates a build missing git BuildData (gitSha null) and missing version (warVersion null, source build_tag)', () => {
    const buildsJson = { builds: [{ number: 5, result: 'FAILURE', actions: [] }] }
    expect(warBuildRows(buildsJson)).toEqual([{ number: 5, result: 'FAILURE', gitSha: null, warVersion: null, warVersionSource: 'build_tag' }])
  })

  it('returns [] for an empty builds list', () => {
    expect(warBuildRows({})).toEqual([])
  })
})

// Retention-robust IMAGE correlation: the image job checks out container-web-dossier (no
// web-dossier revision to ancestry-test), so an image "contains the fix" iff its
// APPLICATION_VERSION equals a surviving WAR build that ancestry-confirms the fix. These
// rows expose {number, result, version} for that version bridge in resolve.mjs.
describe('imageBuildRows (pure: surviving image builds -> {number, result, version}, ascending)', () => {
  const av = (v) => ({ _class: 'hudson.model.ParametersAction', parameters: [{ name: 'APPLICATION_VERSION', value: v }] })
  it('parses APPLICATION_VERSION per build, lowest-number first', () => {
    const buildsJson = { builds: [
      { number: 26616, result: 'SUCCESS', actions: [av('11.6.0800.00008')] },
      { number: 26600, result: 'FAILURE', actions: [av('11.6.0700.01450')] },
    ] }
    expect(imageBuildRows(buildsJson)).toEqual([
      { number: 26600, result: 'FAILURE', version: '11.6.0700.01450' },
      { number: 26616, result: 'SUCCESS', version: '11.6.0800.00008' },
    ])
  })
  it('returns [] for an empty builds list', () => {
    expect(imageBuildRows({})).toEqual([])
  })
})

describe('listImageBuilds (effect: fetch surviving image builds with version for the war-version bridge)', () => {
  it('requests parameters in the tree and returns parsed rows', () => {
    const calls = []
    const run = (args) => {
      calls.push(args.join(' '))
      return JSON.stringify({ builds: [
        { number: 26616, result: 'SUCCESS', actions: [{ _class: 'hudson.model.ParametersAction', parameters: [{ name: 'APPLICATION_VERSION', value: '11.6.0800.00008' }] }] },
      ] })
    }
    const rows = listImageBuilds('container-web-dossier-.-m2021-.-stage-1-docker', 60, run)
    expect(rows).toEqual([{ number: 26616, result: 'SUCCESS', version: '11.6.0800.00008' }])
    expect(calls[0]).toContain('parameters[name,value]')
    expect(calls[0]).toContain('{0,60}')
  })
})

describe('listWarBuilds (effect: fetch survivors with revision + version for ancestry)', () => {
  it('requests lastBuiltRevision + parameters in the tree and returns parsed rows', () => {
    const calls = []
    const run = (args) => {
      calls.push(args.join(' '))
      return JSON.stringify({ builds: [
        { number: 842, result: 'SUCCESS', actions: [
          { _class: 'hudson.plugins.git.util.BuildData', lastBuiltRevision: { SHA1: 'deadbeef' } },
          { _class: 'hudson.model.ParametersAction', parameters: [{ name: 'APPLICATION_VERSION', value: '11.6.0700.01378' }] },
        ] },
      ] })
    }
    const rows = listWarBuilds('web-dossier-.-m2021-.-stage-1-dev', 60, run)
    expect(rows).toEqual([{ number: 842, result: 'SUCCESS', gitSha: 'deadbeef', warVersion: '11.6.0700.01378', warVersionSource: 'params' }])
    expect(calls[0]).toContain('lastBuiltRevision[SHA1]')
    expect(calls[0]).toContain('parameters[name,value]')
    expect(calls[0]).toContain('{0,60}')
  })
})

describe('findImageBuildByVersion', () => {
  it('locates the image build by APPLICATION_VERSION match then extracts the docker tag (METRICS_DOCKER param)', () => {
    const run = (args) => {
      const s = args.join(' ')
      // version-match query pulls parameters, not changeSet
      if (s.includes('parameters')) return read('image-builds.json')
      if (s.includes('--build')) return read('docker-build.json')
      throw new Error(`unexpected jenkins call: ${s}`)
    }
    const r = findImageBuildByVersion('container-web-dossier-.-m2021-.-stage-1-docker', '11.6.0700.01413', 60, run)
    expect(r).toEqual({ number: 26565, result: 'SUCCESS', dockerTag: 'm2021-.-11.6.0700.01413' })
  })

  it('returns null when no image build matches the war version', () => {
    const run = (args) => {
      const s = args.join(' ')
      if (s.includes('parameters')) return read('image-builds.json')
      throw new Error(`unexpected jenkins call: ${s}`)
    }
    expect(findImageBuildByVersion('container-web-dossier-.-m2021-.-stage-1-docker', '11.6.0700.99999', 60, run)).toBeNull()
  })
})
