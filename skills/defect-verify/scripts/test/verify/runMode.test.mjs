import { describe, it, expect } from 'vitest'
import { DEFAULT_MODE, MODE_FILE, buildModeRecord, modeOf, parseModeFlag, readRunMode } from '../../lib/verify/runMode.mjs'

const RUN_DIR = '/main/output/defect-verify/BCVE-1/20261121T0905Z-claude'

describe('parseModeFlag', () => {
  it('defaults to auto', () => {
    expect(DEFAULT_MODE).toBe('auto')
    expect(parseModeFlag(['BCVE-1'])).toEqual({ mode: 'auto' })
  })
  it('reads --mode auto|interactive', () => {
    expect(parseModeFlag(['BCVE-1', '--mode', 'interactive'])).toEqual({ mode: 'interactive' })
    expect(parseModeFlag(['--mode', 'auto', 'BCVE-1'])).toEqual({ mode: 'auto' })
  })
  it('rejects any other value or a missing value', () => {
    expect(parseModeFlag(['BCVE-1', '--mode', 'yolo']).error).toMatch(/auto\|interactive/)
    expect(parseModeFlag(['BCVE-1', '--mode']).error).toMatch(/auto\|interactive/)
  })
})

describe('buildModeRecord', () => {
  it('is { mode, at }', () => {
    expect(buildModeRecord('auto', new Date('2026-11-27T01:02:03.000Z'))).toEqual({ mode: 'auto', at: '2026-11-27T01:02:03.000Z' })
  })
})

describe('modeOf', () => {
  it('reads a valid mode', () => {
    expect(modeOf({ mode: 'auto' })).toBe('auto')
    expect(modeOf({ mode: 'interactive' })).toBe('interactive')
  })
  it('anything else is interactive (older runs keep their gates)', () => {
    for (const v of [null, undefined, {}, { mode: 'AUTO' }, 'auto', []]) expect(modeOf(v)).toBe('interactive')
  })
})

describe('readRunMode', () => {
  it('reads <RUN_DIR>/mode.json', () => {
    const seen = []
    const deps = { readJson: (p) => { seen.push(p); return { mode: 'auto', at: 'x' } } }
    expect(readRunMode(RUN_DIR, deps)).toBe('auto')
    expect(seen).toEqual([`${RUN_DIR}/${MODE_FILE}`])
  })
  it('a missing or unreadable file is interactive', () => {
    expect(readRunMode(RUN_DIR, { readJson: () => { throw new Error('ENOENT') } })).toBe('interactive')
    expect(readRunMode(RUN_DIR, {})).toBe('interactive')
    expect(readRunMode(undefined, { readJson: () => ({ mode: 'auto' }) })).toBe('interactive')
  })
})
