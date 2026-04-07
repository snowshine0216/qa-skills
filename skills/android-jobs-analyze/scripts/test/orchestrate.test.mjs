import { describe, it, expect } from 'vitest'
import { parseArgs } from '../orchestrate.mjs'

// ─── parseArgs ───────────────────────────────────────────────────────────────

describe('parseArgs', () => {
  it('parses --view', () => {
    const result = parseArgs(['node', 'orchestrate.mjs', '--view', 'Android Nightly'])
    expect(result.view).toBe('Android Nightly')
  })

  it('parses --ci', () => {
    const result = parseArgs(['node', 'orchestrate.mjs', '--view', 'V', '--ci', 'android_ci'])
    expect(result.ciLabel).toBe('android_ci')
  })

  it('parses --dry-run', () => {
    const result = parseArgs(['node', 'orchestrate.mjs', '--view', 'V', '--dry-run'])
    expect(result.dryRun).toBe(true)
  })

  it('parses --resume', () => {
    const result = parseArgs(['node', 'orchestrate.mjs', '--resume', '/some/run/dir'])
    expect(result.resume).toBe('/some/run/dir')
  })

  it('defaults dryRun to false and ciLabel to null', () => {
    const result = parseArgs(['node', 'orchestrate.mjs', '--view', 'V'])
    expect(result.dryRun).toBe(false)
    expect(result.ciLabel).toBeNull()
  })

  it('throws on unknown argument', () => {
    expect(() => parseArgs(['node', 'orchestrate.mjs', '--unknown'])).toThrow(/Unknown argument/)
  })

  it('throws when --view has no value', () => {
    expect(() => parseArgs(['node', 'orchestrate.mjs', '--view'])).toThrow()
  })

  it('throws when --ci has no value', () => {
    expect(() => parseArgs(['node', 'orchestrate.mjs', '--view', 'V', '--ci'])).toThrow()
  })
})
