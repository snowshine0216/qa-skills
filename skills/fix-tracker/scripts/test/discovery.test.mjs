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

// Task 6 regression: METRICS_DOCKER can carry multiple repository entries in one build
// (e.g. an ARM/cgr image plus the real web-dossier image). The old parser picked
// entries[0] / the first regex match unconditionally, so a non-web-dossier entry
// ordered first silently produced the wrong tag on the board. The parser must select by
// repository identity, not array position.
describe('parseDockerTag selects by repository identity, not array position (Task 6)', () => {
  it('selects the web-dossier tag from a real build shape when it is NOT the first METRICS_DOCKER entry', () => {
    expect(parseDockerTag(read('docker-build-multi-repository.json'))).toBe('m2021-.-11.6.0700.01430')
  })

  it('selects the web-dossier tag when METRICS_DOCKER is wrapped in Jenkins log noise plus ANSI residue, and web-dossier is not first', () => {
    const b = {
      number: 26891, result: 'SUCCESS',
      actions: [{ _class: 'hudson.model.ParametersAction', parameters: [
        {
          name: 'METRICS_DOCKER',
          value: '2026-07-15T07:14:58.933Z [Pipeline] echo\n' +
            '[{"DOCKER_BUILD_REPOSITORY":"web-dossier-cgr","DOCKER_BUILD_TAG":"m2021-.-11.6.0700.01430-cgr-arm64","DOCKER_BUILD_STATUS":"PASS"},' +
            '{"DOCKER_BUILD_REPOSITORY":"web-dossier","DOCKER_BUILD_TAG":"m2021-.-11.6.0700.01430","DOCKER_BUILD_STATUS":"PASS"}]\x1b[0m',
        },
      ] }],
    }
    expect(parseDockerTag(JSON.stringify(b))).toBe('m2021-.-11.6.0700.01430')
  })

  it('falls back to the description/displayName behavior (or null) when valid JSON has no web-dossier entry', () => {
    const b = {
      number: 26892, result: 'SUCCESS', description: null,
      actions: [{ _class: 'hudson.model.ParametersAction', parameters: [
        {
          name: 'METRICS_DOCKER',
          value: JSON.stringify([
            { DOCKER_BUILD_REPOSITORY: 'web-dossier-cgr', DOCKER_BUILD_TAG: 'm2021-.-11.6.0700.01440-cgr-arm64', DOCKER_BUILD_STATUS: 'PASS' },
            { DOCKER_BUILD_REPOSITORY: 'web-dossier-arm64', DOCKER_BUILD_TAG: 'm2021-.-11.6.0700.01440-arm64', DOCKER_BUILD_STATUS: 'PASS' },
          ]),
        },
      ] }],
    }
    expect(parseDockerTag(JSON.stringify(b))).toBeNull()
  })

  it('does not mutate its input object', () => {
    const original = {
      number: 26893, result: 'SUCCESS',
      actions: [{ _class: 'hudson.model.ParametersAction', parameters: [
        {
          name: 'METRICS_DOCKER',
          value: JSON.stringify([
            { DOCKER_BUILD_REPOSITORY: 'web-dossier-cgr', DOCKER_BUILD_TAG: 'm2021-.-11.6.0700.01450-cgr-arm64', DOCKER_BUILD_STATUS: 'PASS' },
            { DOCKER_BUILD_REPOSITORY: 'web-dossier', DOCKER_BUILD_TAG: 'm2021-.-11.6.0700.01450', DOCKER_BUILD_STATUS: 'PASS' },
          ]),
        },
      ] }],
    }
    const snapshot = JSON.parse(JSON.stringify(original))
    const tag = parseDockerTag(original)
    expect(tag).toBe('m2021-.-11.6.0700.01450')
    expect(original).toEqual(snapshot)
  })
})

// Task 6 regression: parseDockerCandidates returns whatever JSON.parse produces without
// checking it's an array. A METRICS_DOCKER value that is valid JSON but not an array
// (e.g. "{}") makes selectByRepository call .find on a non-array and throw, instead of
// falling through to the description/displayName fallbacks like the pre-Task-6 code did.
describe('parseDockerTag falls through when METRICS_DOCKER parses to non-array JSON', () => {
  it('does not throw and falls back to displayName when METRICS_DOCKER is the valid-JSON object "{}"', () => {
    const b = {
      number: 26900, result: 'SUCCESS', displayName: '#26900 web-dossier:m2021-11.6.0700.09999',
      actions: [{ _class: 'hudson.model.ParametersAction', parameters: [
        { name: 'METRICS_DOCKER', value: '{}' },
      ] }],
    }
    expect(() => parseDockerTag(JSON.stringify(b))).not.toThrow()
    expect(parseDockerTag(JSON.stringify(b))).toBe('m2021-11.6.0700.09999')
  })

  it('does not throw and returns null when METRICS_DOCKER is the valid-JSON object "{}" and there is no fallback source', () => {
    const b = {
      number: 26901, result: 'SUCCESS',
      actions: [{ _class: 'hudson.model.ParametersAction', parameters: [
        { name: 'METRICS_DOCKER', value: '{}' },
      ] }],
    }
    expect(() => parseDockerTag(JSON.stringify(b))).not.toThrow()
    expect(parseDockerTag(JSON.stringify(b))).toBeNull()
  })

  it('does not throw when METRICS_DOCKER is a valid-JSON-but-non-array scalar (a quoted string)', () => {
    const b = {
      number: 26902, result: 'SUCCESS', description: 'tag: web-dossier:m2021-11.6.0700.08888',
      actions: [{ _class: 'hudson.model.ParametersAction', parameters: [
        { name: 'METRICS_DOCKER', value: '"just-a-string"' },
      ] }],
    }
    expect(() => parseDockerTag(JSON.stringify(b))).not.toThrow()
    expect(parseDockerTag(JSON.stringify(b))).toBe('m2021-11.6.0700.08888')
  })
})

// M4 (#374): the scoped-regex fallback matched candidate objects with `\{[^{}]*\}`, which
// cannot span a NESTED object. A METRICS_DOCKER value too polluted to JSON.parse whose
// web-dossier entry carries any nested field therefore matched nothing and returned null.
// It degraded safely (never a wrong tag), so this is robustness only — but the fix costs
// a balanced-brace scan and does not weaken the repository scoping, which is the property
// that matters: the tag must come from an object that itself names web-dossier.
describe('parseDockerTag scoped-regex fallback handles nested objects (M4)', () => {
  const polluted = (arrayText) => JSON.stringify({
    number: 27001, result: 'SUCCESS', description: null,
    actions: [{
      _class: 'hudson.model.ParametersAction',
      parameters: [{ name: 'METRICS_DOCKER', value: `noise {{ not json ${arrayText} trailing garbage }` }],
    }],
  })

  it('finds the tag when the web-dossier entry contains a nested object', () => {
    const value = '[{"DOCKER_BUILD_REPOSITORY":"web-dossier-cgr","DOCKER_BUILD_TAG":"m2021-.-11.6.0700.01500-cgr"},'
      + '{"DOCKER_BUILD_REPOSITORY":"web-dossier","DOCKER_BUILD_META":{"arch":"x86","layers":{"base":"ubi9"}},'
      + '"DOCKER_BUILD_TAG":"m2021-.-11.6.0700.01500"}]'
    expect(parseDockerTag(polluted(value))).toBe('m2021-.-11.6.0700.01500')
  })

  it('still refuses to take a tag from a NON-web-dossier object that has a nested field', () => {
    const value = '[{"DOCKER_BUILD_REPOSITORY":"web-dossier-arm64","DOCKER_BUILD_META":{"arch":"arm64"},'
      + '"DOCKER_BUILD_TAG":"m2021-.-11.6.0700.01500-arm64"}]'
    expect(parseDockerTag(polluted(value))).toBeNull()
  })

  it('does not leak a tag across object boundaries when web-dossier has no tag of its own', () => {
    const value = '[{"DOCKER_BUILD_REPOSITORY":"web-dossier","DOCKER_BUILD_META":{"arch":"x86"}},'
      + '{"DOCKER_BUILD_REPOSITORY":"web-dossier-cgr","DOCKER_BUILD_TAG":"m2021-.-11.6.0700.01500-cgr"}]'
    expect(parseDockerTag(polluted(value))).toBeNull()
  })

  it('still works for the flat (non-nested) polluted shape', () => {
    const value = '[{"DOCKER_BUILD_REPOSITORY":"web-dossier","DOCKER_BUILD_TAG":"m2021-.-11.6.0700.01501"}]'
    expect(parseDockerTag(polluted(value))).toBe('m2021-.-11.6.0700.01501')
  })
})

// N1 (#374 re-review finding): nesting-awareness (M4) fixed the false-null case but
// introduced a worse one — the scoped-regex fallback took the FIRST DOCKER_BUILD_TAG
// found anywhere inside the matched span, including one belonging to a NESTED sibling
// object (e.g. a "prev" field). That silently returns another object's tag instead of
// the entry's own. Before M4 this input returned null (safe); the regression made it
// return a wrong tag (unsafe) — the exact defect class this fallback exists to prevent.
describe('parseDockerTag scoped-regex fallback never borrows a nested sibling tag (N1)', () => {
  it('takes the entry\'s OWN top-level DOCKER_BUILD_TAG, not a nested "prev" sibling\'s', () => {
    const b = {
      number: 27100, result: 'SUCCESS',
      actions: [{
        _class: 'hudson.model.ParametersAction',
        parameters: [{
          name: 'METRICS_DOCKER',
          value: '{"DOCKER_BUILD_REPOSITORY":"web-dossier","prev":{"DOCKER_BUILD_TAG":"DECOY"},"DOCKER_BUILD_TAG":"REAL"}',
        }],
      }],
    }
    expect(parseDockerTag(JSON.stringify(b))).toBe('REAL')
  })

  it('returns null (fail safe) rather than guess when the entry itself carries two same-level tags', () => {
    const polluted = (arrayText) => JSON.stringify({
      number: 27101, result: 'SUCCESS', description: null,
      actions: [{
        _class: 'hudson.model.ParametersAction',
        parameters: [{ name: 'METRICS_DOCKER', value: `noise {{ not json ${arrayText} trailing garbage }` }],
      }],
    })
    const value = '[{"DOCKER_BUILD_REPOSITORY":"web-dossier","DOCKER_BUILD_TAG":"FIRST","DOCKER_BUILD_TAG":"SECOND"}]'
    expect(parseDockerTag(polluted(value))).toBeNull()
  })
})
