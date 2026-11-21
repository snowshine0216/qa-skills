import { describe, expect, it } from 'vitest'
import { isSamePair, isSetupPath, parseSetupArgs, plainStatus, setupFileErrors } from '../../../lib/hand/setup/args.mjs'

const FILE = { kind: 'HandSetup', caseId: 'c', baseUrl: 'https://lib.test/L/', proxy: null, specFiles: 'evidence/_spec/7c8d9e0f', testRepo: { path: '/r', specRoot: 'tests/wdio' }, setup: [{ recipe: 'custom-app.create', args: {} }], cleanup: [] }

describe('parseSetupArgs', () => {
  it('takes two files and an optional --cleanup, nothing else', () => {
    expect(parseSetupArgs(['s.json', 'setup.json'])).toEqual({ ok: true, secrets: 's.json', setup: 'setup.json', cleanup: false })
    expect(parseSetupArgs(['s.json', 'setup.json', '--cleanup']).cleanup).toBe(true)
    expect(parseSetupArgs(['s.json']).ok).toBe(false)
    expect(parseSetupArgs(['--url', 'setup.json']).ok).toBe(false)
    expect(parseSetupArgs(['s.json', 'setup.json', '--recipe', 'x']).ok).toBe(false)
  })
})

describe('paths', () => {
  it('the setup file is <run>/hand/<slug>/setup.json, paired with <run>/hand/secrets/<slug>.json', () => {
    expect(isSetupPath('/r/run/hand/c1/setup.json')).toBe(true)
    expect(isSetupPath('/r/run/hand/secrets/setup.json')).toBe(false)
    expect(isSamePair('/r/run/hand/secrets/c1.json', '/r/run/hand/c1/setup.json')).toBe(true)
    expect(isSamePair('/r/run/hand/secrets/c1.json', '/r/run/hand/c2/setup.json')).toBe(false)
    expect(isSamePair('/r/run/hand/secrets/c1.json', '/r/other/hand/c1/setup.json')).toBe(false)
  })
})

describe('setupFileErrors', () => {
  it('accepts a HandSetup of the same case', () => {
    expect(setupFileErrors(FILE, 'c')).toEqual([])
  })

  it.each([
    ['another case', { ...FILE, caseId: 'd' }],
    ['a non-http base URL', { ...FILE, baseUrl: 'file:///etc' }],
    ['a socks proxy', { ...FILE, proxy: 'socks5://p:1' }],
    ['spec files outside the run', { ...FILE, specFiles: '../x' }],
    // Security audit H1 (b): only the saved spec sources, never a folder the agent can write.
    ['spec files in the hand folder', { ...FILE, specFiles: 'hand/c1/x' }],
    ['spec files not a saved sha8 folder', { ...FILE, specFiles: 'evidence/_spec/7c8d9e0f/../../hand' }],
    ['malformed steps', { ...FILE, setup: [{ recipe: 'x' }] }],
    ['another kind', { ...FILE, kind: 'Other' }],
  ])('refuses %s', (_, file) => {
    expect(setupFileErrors(file, 'c').length).toBeGreaterThan(0)
  })
})

describe('plainStatus', () => {
  it('keeps plain words only', () => {
    expect(plainStatus('create 403 {x} | <y>\n(z)')).toBe('create 403 x y z')
  })
})
