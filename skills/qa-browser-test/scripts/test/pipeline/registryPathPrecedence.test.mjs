// Unit tests for the profile-registry path resolution — pipeline/stageOptsBuilder.mjs,
// pipeline/profileRegistryVerbs.mjs, and the shared default they and
// environment/envParserCli.mjs now agree on.
//
// The default path used to be spelled four separate times: three inside
// stageDispatch's main and one in envParserCli. Nothing checked they matched, and
// nothing checked that the two RESOLUTION ORDERS around them differ on purpose.
// Both facts are pinned here.

import { describe, it, expect } from 'vitest'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { defaultProfileRegistryPath } from '../../lib/environment/profileRegistry.mjs'
import { profileVerbRegistryPath } from '../../lib/pipeline/profileRegistryVerbs.mjs'
import { buildStageOpts } from '../../lib/pipeline/stageOptsBuilder.mjs'
import { parseCliArgs } from '../../lib/environment/envParserCli.mjs'

const EXPECTED_DEFAULT = join(homedir(), '.qa-skills', 'qa-browser-test', 'profiles.json')

describe('defaultProfileRegistryPath', () => {
  it('is ~/.qa-skills/qa-browser-test/profiles.json', () => {
    expect(defaultProfileRegistryPath()).toBe(EXPECTED_DEFAULT)
  })

  it('is what every consumer falls back to', () => {
    expect(profileVerbRegistryPath({})).toBe(EXPECTED_DEFAULT)
    expect(buildStageOpts({}).registryPath).toBe(EXPECTED_DEFAULT)
    // envParserCli's --profile-registry fallback was the fourth hand-rolled copy.
    expect(parseCliArgs(['--write-exports', '/tmp/x']).profiles.registryPath).toBe(EXPECTED_DEFAULT)
  })
})

describe('the two resolution orders differ, on purpose', () => {
  // envParserCli ALWAYS fills opts.profiles.registryPath (defaulting it itself), so
  // by the time a stage handler runs, the parsed value is the authoritative one and
  // a raw --profile-registry flag can only win if envParserCli never ran. The two
  // verbs run before all of that and take the flag at face value. Harmonising these
  // two orders would silently change which registry a stage handler writes to.
  const both = { profileRegistry: '/from-flag.json', profiles: { registryPath: '/from-parser.json' } }

  it('the profiles verbs prefer the raw --profile-registry flag', () => {
    expect(profileVerbRegistryPath(both)).toBe('/from-flag.json')
  })

  it('stage opts prefer envParserCli\'s parsed value', () => {
    expect(buildStageOpts(both).registryPath).toBe('/from-parser.json')
  })

  it('they agree whenever only one source is present', () => {
    const flagOnly = { profileRegistry: '/from-flag.json' }
    const parserOnly = { profiles: { registryPath: '/from-parser.json' } }
    expect(profileVerbRegistryPath(flagOnly)).toBe(buildStageOpts(flagOnly).registryPath)
    expect(profileVerbRegistryPath(parserOnly)).toBe(buildStageOpts(parserOnly).registryPath)
  })

  it('profileVerbRegistryPath tolerates opts with no profiles block at all', () => {
    expect(profileVerbRegistryPath({ profileRegistry: null })).toBe(EXPECTED_DEFAULT)
  })
})

describe('buildStageOpts', () => {
  it('preserves every original opt while adding the profile fields', () => {
    const opts = { stage: 'execution', runDir: '/r', scenarioFilter: 'S1' }
    const built = buildStageOpts(opts)
    expect(built.stage).toBe('execution')
    expect(built.runDir).toBe('/r')
    expect(built.scenarioFilter).toBe('S1')
  })

  it('resolves cliDefault parsed-value-first, then flag, then null', () => {
    expect(buildStageOpts({}).cliDefault).toBeNull()
    expect(buildStageOpts({ profileCliDefault: 'flagged' }).cliDefault).toBe('flagged')
    expect(buildStageOpts({ profiles: { cliDefault: 'parsed' }, profileCliDefault: 'flagged' }).cliDefault)
      .toBe('parsed')
  })

  it('mirrors overrides onto both flagOverrides and runtimeProfiles', () => {
    // The mirror is deliberate: flag-overrides are the only runtime source here, so
    // they both fill missing fields (mergeLayered) and drive conflict detection
    // against the registry (detectConflicts). A change that fed only one would
    // leave the other silently empty.
    const overrides = { library: { url: 'https://x' } }
    const built = buildStageOpts({ profiles: { overrides } })
    expect(built.flagOverrides).toEqual(overrides)
    expect(built.runtimeProfiles).toEqual(overrides)
  })

  it('defaults the override and supporting maps to empty objects, never undefined', () => {
    const built = buildStageOpts({})
    expect(built.flagOverrides).toEqual({})
    expect(built.runtimeProfiles).toEqual({})
    expect(built.supportingOverrides).toEqual({})
  })
})
