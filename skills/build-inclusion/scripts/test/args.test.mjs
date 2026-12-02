import { describe, it, expect } from 'vitest'
import { parseArgs } from '../lib/args.mjs'

const PR = 'https://github.com/mstr-kiai/server/pull/15127'

describe('parseArgs check', () => {
  it('collects repeated --pr and options', () => {
    expect(parseArgs(['check', '--pr', PR, '--pr', `${PR}0`, '--key', 'BCFR-6784', '--env', 'TEC', '--json'])).toEqual({
      verb: 'check',
      opts: {
        prs: [PR, `${PR}0`],
        key: 'BCFR-6784',
        env: 'TEC',
        container: null,
        iosApp: null,
        iosDevice: null,
        branch: null,
        json: true,
      },
    })
  })
  it('needs at least one --pr', () => {
    expect(parseArgs(['check', '--env', 'TEC']).error).toMatch(/at least one --pr/)
  })
  it('rejects a non-PR URL', () => {
    expect(parseArgs(['check', '--pr', 'https://x/y', '--env', 'TEC']).error).toMatch(/not a GitHub PR URL/)
  })
  it('needs a target', () => {
    expect(parseArgs(['check', '--pr', PR]).error).toMatch(/--env, --container, --ios-app, or --ios-device/)
  })
  it('rejects both --env and --container', () => {
    expect(parseArgs(['check', '--pr', PR, '--env', 'A', '--container', '11.6.1200.0093']).error).toMatch(/not both/)
  })
  it('rejects both --ios-app and --ios-device', () => {
    expect(parseArgs(['check', '--pr', PR, '--ios-app', '/a', '--ios-device', 'x']).error).toMatch(/not both/)
  })
  it('validates the key and container formats', () => {
    expect(parseArgs(['check', '--pr', PR, '--env', 'A', '--key', '../etc']).error).toMatch(/--key/)
    expect(parseArgs(['check', '--pr', PR, '--container', 'latest']).error).toMatch(/--container/)
  })
  it('has no default branch: it comes from the target unless --branch is given', () => {
    expect(parseArgs(['check', '--pr', PR, '--env', 'A', '--branch', 'm2612']).opts.branch).toBe('m2612')
    expect(parseArgs(['check', '--pr', PR, '--env', 'A', '--branch', 'm26;12']).error).toMatch(/--branch/)
  })
  it('rejects unknown flags and missing values', () => {
    expect(parseArgs(['check', '--bogus']).error).toMatch(/unknown option --bogus/)
    expect(parseArgs(['check', '--pr']).error).toMatch(/--pr needs a value/)
  })
})

describe('parseArgs upgrade', () => {
  it('parses the gate flag', () => {
    expect(parseArgs(['upgrade', '--env', 'TEC', '--version', 'latest', '--allow-upgrade'])).toEqual({
      verb: 'upgrade',
      opts: { env: 'TEC', version: 'latest', branch: null, allowUpgrade: true },
    })
  })
  it('requires --env and --version', () => {
    expect(parseArgs(['upgrade', '--version', 'latest']).error).toMatch(/--env/)
    expect(parseArgs(['upgrade', '--env', 'TEC']).error).toMatch(/--version/)
  })
})

describe('parseArgs find', () => {
  it('collects PRs with an optional branch and JSON output', () => {
    expect(parseArgs(['find', '--pr', PR, '--pr', `${PR}0`, '--branch', 'm2612', '--json'])).toEqual({
      verb: 'find',
      opts: { prs: [PR, `${PR}0`], branch: 'm2612', json: true },
    })
  })
  it('needs a PR and rejects target flags', () => {
    expect(parseArgs(['find', '--json']).error).toMatch(/at least one --pr/)
    expect(parseArgs(['find', '--pr', PR, '--container', '11.7.0100.0025']).error).toMatch(/unknown option --container/)
  })
})

describe('parseArgs verbs', () => {
  it('help for -h and no verb', () => {
    expect(parseArgs(['--help'])).toEqual({ verb: 'help' })
    expect(parseArgs([])).toEqual({ verb: 'help', error: 'missing verb' })
  })
  it('rejects an unknown verb', () => {
    expect(parseArgs(['sweep']).error).toMatch(/unknown verb sweep/)
  })
})
