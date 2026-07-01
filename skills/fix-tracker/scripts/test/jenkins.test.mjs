// skills/fix-tracker/scripts/test/jenkins.test.mjs
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { correlateBuild, findWarBuild, findImageBuild } from '../lib/jenkins.mjs'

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

describe('findImageBuild', () => {
  it('correlates the image build then extracts the docker tag (real mstr_internal shape: METRICS_DOCKER param)', () => {
    const run = (args) => {
      const s = args.join(' ')
      if (s.includes('changeSet')) return read('stage1-dev-builds.json')
      if (s.includes('/api/json')) return read('docker-build.json')
      throw new Error(`unexpected jenkins call: ${s}`)
    }
    const r = findImageBuild('container-web-dossier-.-m2021-.-stage-1-docker', '6be12ea0', 60, run)
    expect(r).toEqual({ number: 842, result: 'SUCCESS', dockerTag: 'm2021-.-11.6.0700.01413' })
  })
})
