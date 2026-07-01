// skills/fix-tracker/scripts/test/jenkins.test.mjs
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { correlateBuild, correlateBuildByVersion, findWarBuild, findImageBuildByVersion } from '../lib/jenkins.mjs'

const FIX = join(dirname(fileURLToPath(import.meta.url)), 'fixtures')
const read = (f) => readFileSync(join(FIX, f), 'utf8')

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
