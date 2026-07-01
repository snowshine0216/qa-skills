// skills/fix-tracker/scripts/test/discovery.test.mjs
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import {
  parsePackageVersion, parseDepVersion, versionMatch, parseDiffDepBump,
  parseBotComments, parseAutoBumpCommitMessage, parseApplicationVersion, parseDockerTag,
} from '../lib/discovery.mjs'

const FIX = join(dirname(fileURLToPath(import.meta.url)), 'fixtures')
const read = (f) => readFileSync(join(FIX, f), 'utf8')

describe('parsePackageVersion / parseDepVersion', () => {
  const pkg = read('object-browser-457-package.json')
  it('reads top-level version', () => {
    expect(parsePackageVersion(pkg)).toBe('3.16.73')
  })
  it('reads a dependency range', () => {
    expect(parseDepVersion(pkg, 'react')).toBe('^18.2.0')
  })
  it('returns null for an absent dependency', () => {
    expect(parseDepVersion(pkg, '@mstr/nope')).toBeNull()
  })
})

describe('versionMatch (opaque equality after range strip)', () => {
  it('matches ^3.16.73 to 3.16.73', () => {
    expect(versionMatch('^3.16.73', '3.16.73')).toBe(true)
  })
  it('matches calendar 1.2607.22 exactly', () => {
    expect(versionMatch('1.2607.22', '1.2607.22')).toBe(true)
  })
  it('does not match a different version', () => {
    expect(versionMatch('^3.16.72', '3.16.73')).toBe(false)
  })
})

describe('parseDiffDepBump', () => {
  it('extracts from/to of the report-editor bump of object-browser', () => {
    const diff = read('report-editor-1584.diff')
    expect(parseDiffDepBump(diff, '@mstr/react-object-browser')).toEqual({ from: '^3.16.72', to: '^3.16.73' })
  })
  it('returns null when the package is not bumped', () => {
    expect(parseDiffDepBump(read('report-editor-1584.diff'), '@mstr/nope')).toBeNull()
  })
})

describe('parseBotComments', () => {
  const parsed = parseBotComments(read('jira-bot-comments.txt'))
  it('parses merged + created events with repo/number/branch', () => {
    expect(parsed).toContainEqual({
      action: 'merged', user: 'asmith', branch: 'm2021',
      repo: 'mstr-modules/react-object-browser', number: 457,
      url: 'https://github.com/mstr-modules/react-object-browser/pull/457',
    })
    expect(parsed).toContainEqual({
      action: 'merged', user: 'bjones', branch: 'm2021',
      repo: 'mstr-modules/react-report-editor', number: 1584,
      url: 'https://github.com/mstr-modules/react-report-editor/pull/1584',
    })
    expect(parsed.some((e) => e.action === 'created' && e.number === 457)).toBe(true)
  })
})

describe('parseAutoBumpCommitMessage', () => {
  it('parses the svc-corp-jenkins auto-bump message', () => {
    const msg = 'update react-report-editor version from 1.2607.21 to 1.2607.22'
    expect(parseAutoBumpCommitMessage(msg, 'react-report-editor')).toEqual({ from: '1.2607.21', to: '1.2607.22' })
  })
  it('returns null for an unrelated message', () => {
    expect(parseAutoBumpCommitMessage('Merge branch m2021', 'react-report-editor')).toBeNull()
  })
})

// B7 regression: the BUILD_TAG fallback used to collapse to a bare string
// indistinguishable from a real APPLICATION_VERSION, so a misconfigured job (config
// drift) rendered a BUILD_TAG on the card as if it were a real version. The parser
// now returns provenance so non-'params' sources can be surfaced.
describe('parseApplicationVersion (§13 open item — resolved against live mstr_internal; B7 provenance)', () => {
  it('reads APPLICATION_VERSION from a real war-job build\'s ParametersAction (no EnvInject/injectedEnvVars on this job) — source: params', () => {
    expect(parseApplicationVersion(read('war-build-injectedEnvVars.json'))).toEqual({ value: '11.6.0700.01404', source: 'params' })
  })
  it('still supports the legacy envMap shape (EnvInject-style, kept as a fallback source) — source: envMap', () => {
    const json = JSON.stringify({ envMap: { APPLICATION_VERSION: '11.6.0700.12345' } })
    expect(parseApplicationVersion(json)).toEqual({ value: '11.6.0700.12345', source: 'envMap' })
  })
  it('falls back to BUILD_TAG when APPLICATION_VERSION absent — source: build_tag (config-drift signal)', () => {
    const json = JSON.stringify({ envMap: { BUILD_TAG: 'jenkins-x-842' } })
    expect(parseApplicationVersion(json)).toEqual({ value: 'jenkins-x-842', source: 'build_tag' })
  })
  it('returns a null value (source build_tag) when neither is present', () => {
    expect(parseApplicationVersion(JSON.stringify({ envMap: {} }))).toEqual({ value: null, source: 'build_tag' })
  })
})

describe('parseDockerTag (§13 open item — resolved against live mstr_internal)', () => {
  it('reads the docker tag from a real image-job build\'s METRICS_DOCKER parameter (DOCKER_BUILD_TAG)', () => {
    expect(parseDockerTag(read('docker-build.json'))).toBe('m2021-.-11.6.0700.01413')
  })
  it('still supports the placeholder displayName/description shape as a fallback source', () => {
    const b = { number: 511, result: 'SUCCESS', displayName: '#511 web-dossier:m2021-11.6.0700.12345' }
    expect(parseDockerTag(JSON.stringify(b))).toBe('m2021-11.6.0700.12345')
  })
  it('extracts DOCKER_BUILD_TAG even when METRICS_DOCKER carries ANSI escape residue that breaks JSON.parse', () => {
    // Live mstr_internal image builds ship METRICS_DOCKER with a trailing ANSI reset
    // (\x1b[0m) before the closing ] — valid-looking but unparseable JSON. The tag must
    // still be recovered rather than silently lost (which would leave a Built fix stuck).
    const b = {
      number: 26567, result: 'SUCCESS',
      actions: [{ _class: 'hudson.model.ParametersAction', parameters: [
        { name: 'METRICS_DOCKER', value: '[{"DOCKER_BUILD_REPOSITORY":"web-dossier","DOCKER_BUILD_TAG":"m2021-.-11.6.0700.01415","DOCKER_BUILD_STATUS":"PASS"}[0m]' },
      ] }],
    }
    expect(parseDockerTag(JSON.stringify(b))).toBe('m2021-.-11.6.0700.01415')
  })
  it('returns null when no tag is discoverable', () => {
    expect(parseDockerTag(JSON.stringify({ number: 1, result: 'SUCCESS' }))).toBeNull()
  })
})
