// skills/strategy-knowledge/scripts/test/cli-argparse/expectValue.test.mjs
import { describe, it, expect } from 'vitest'
import { expectValue, RequiredValueError } from '../../lib/cli-argparse/expectValue.mjs'

describe('expectValue helper (ADR-0005)', () => {
  it('returns { value, nextIndex } when the slot after the flag is a real value', () => {
    const r = expectValue(['--foo', 'bar'], 0, '--foo')
    expect(r).toEqual({ value: 'bar', nextIndex: 1 })
  })

  it('handles flag at non-zero index', () => {
    const r = expectValue(['kbpath', '--foo', 'bar'], 1, '--foo')
    expect(r).toEqual({ value: 'bar', nextIndex: 2 })
  })

  it('throws RequiredValueError when the flag is at end of args (no value slot)', () => {
    expect(() => expectValue(['--foo'], 0, '--foo')).toThrow(RequiredValueError)
    try { expectValue(['--foo'], 0, '--foo') } catch (err) {
      expect(err.message).toBe('Error: --foo requires a value')
      expect(err.flag).toBe('--foo')
      expect(err.exitCode).toBe(2)
    }
  })

  it('throws RequiredValueError when the next slot is another flag (value stolen)', () => {
    expect(() => expectValue(['--foo', '--bar'], 0, '--foo')).toThrow(RequiredValueError)
    try { expectValue(['--foo', '--bar'], 0, '--foo') } catch (err) {
      expect(err.message).toBe("Error: --foo requires a value (got '--bar')")
      expect(err.flag).toBe('--foo')
      expect(err.exitCode).toBe(2)
    }
  })

  it('treats values that merely contain "--" but do not start with it as valid', () => {
    const r = expectValue(['--foo', 'a--b'], 0, '--foo')
    expect(r).toEqual({ value: 'a--b', nextIndex: 1 })
  })

  it('treats single-dash values (negative numbers, -h-like) as valid values', () => {
    const r = expectValue(['--limit', '-5'], 0, '--limit')
    expect(r).toEqual({ value: '-5', nextIndex: 1 })
  })

  it('AC-K-1: throws RequiredValueError when the next slot is an empty string', () => {
    expect(() => expectValue(['--foo', ''], 0, '--foo')).toThrow(RequiredValueError)
    try { expectValue(['--foo', ''], 0, '--foo') } catch (err) {
      expect(err.message).toBe("Error: --foo requires a value (got '')")
      expect(err.flag).toBe('--foo')
      expect(err.exitCode).toBe(2)
    }
  })
})
