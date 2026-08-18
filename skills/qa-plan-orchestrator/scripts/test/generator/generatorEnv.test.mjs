import { describe, expect, it } from 'vitest'
import {
  DEFAULT_GENERATOR,
  GENERATOR_TOKENS,
  decideGeneratorStamp,
  readGeneratorStamp,
  resolveGeneratorToken,
  resolveLiveGenerator,
  withGeneratorStamp,
} from '../../lib/generator/generatorEnv.mjs'

describe('resolveGeneratorToken', () => {
  it('unset env → token undefined', () => {
    expect(resolveGeneratorToken({})).toEqual({ ok: true, token: undefined, source: 'unset' })
  })

  it('FQPO_GENERATOR=simplified / Comprehensive (mixed case, surrounding space)', () => {
    expect(resolveGeneratorToken({ FQPO_GENERATOR: 'simplified' }))
      .toEqual({ ok: true, token: 'simplified', source: 'env' })
    expect(resolveGeneratorToken({ FQPO_GENERATOR: '  Comprehensive ' }))
      .toEqual({ ok: true, token: 'comprehensive', source: 'env' })
  })

  it('FQPO_GENERATOR empty, whitespace, or unknown is not ok', () => {
    for (const value of ['', '   ', 'legacy']) {
      const resolved = resolveGeneratorToken({ FQPO_GENERATOR: value })
      expect(resolved.ok).toBe(false)
      expect(resolved.error).toMatch(/simplified/)
      expect(resolved.error).toMatch(/comprehensive/)
    }
  })
})

describe('resolveLiveGenerator', () => {
  it('CLI simplified wins over env comprehensive', () => {
    expect(resolveLiveGenerator({
      FQPO_GENERATOR: 'simplified',
      FQPO_GENERATOR_CLI: '1',
    })).toEqual({ ok: true, token: 'simplified', source: 'cli' })
  })

  it('without CLI flag, env comprehensive is the live token', () => {
    expect(resolveLiveGenerator({ FQPO_GENERATOR: 'comprehensive' }))
      .toEqual({ ok: true, token: 'comprehensive', source: 'env' })
  })
})

describe('decideGeneratorStamp', () => {
  it('first entry, unset → stamp simplified', () => {
    expect(decideGeneratorStamp({ task: { current_phase: null }, env: {} }))
      .toEqual({ action: 'stamp', generator: DEFAULT_GENERATOR })
  })

  it('first entry, env comprehensive, no CLI → stamp comprehensive', () => {
    expect(decideGeneratorStamp({
      task: {},
      env: { FQPO_GENERATOR: 'comprehensive' },
    })).toEqual({ action: 'stamp', generator: 'comprehensive' })
  })

  it('first entry, CLI simplified while env comprehensive → stamp simplified (CLI wins)', () => {
    expect(decideGeneratorStamp({
      task: { current_phase: '' },
      env: { FQPO_GENERATOR: 'simplified', FQPO_GENERATOR_CLI: '1' },
    })).toEqual({ action: 'stamp', generator: 'simplified' })
  })

  it('stamped simplified, unset live → keep', () => {
    expect(decideGeneratorStamp({
      task: { generator: 'simplified', current_phase: 'phase_1_evidence' },
      env: {},
    })).toMatchObject({ action: 'keep', generator: 'simplified' })
  })

  it('stamped simplified, live comprehensive → refuse', () => {
    const decision = decideGeneratorStamp({
      task: { generator: 'simplified' },
      env: { FQPO_GENERATOR: 'comprehensive' },
    })
    expect(decision.action).toBe('refuse')
    expect(decision.error).toMatch(/simplified/)
    expect(decision.error).toMatch(/comprehensive/)
  })

  it('stamped comprehensive, live simplified → refuse', () => {
    const decision = decideGeneratorStamp({
      task: { generator: 'comprehensive' },
      env: { FQPO_GENERATOR: 'simplified' },
    })
    expect(decision.action).toBe('refuse')
    expect(decision.error).toMatch(/comprehensive/)
    expect(decision.error).toMatch(/simplified/)
  })

  it('unstamped, current_phase phase_0_runtime_setup, omit → refuse', () => {
    const decision = decideGeneratorStamp({
      task: { current_phase: 'phase_0_runtime_setup' },
      env: {},
    })
    expect(decision.action).toBe('refuse')
    expect(decision.error).toMatch(/--generator comprehensive/)
    expect(decision.error).toMatch(/phase_0_runtime_setup/)
  })

  it('unstamped, current_phase set, env comprehensive, no CLI → refuse', () => {
    const decision = decideGeneratorStamp({
      task: { current_phase: 'phase_7_finalization' },
      env: { FQPO_GENERATOR: 'comprehensive' },
    })
    expect(decision.action).toBe('refuse')
    expect(decision.error).toMatch(/--generator comprehensive/)
  })

  it('unstamped, current_phase set, CLI comprehensive → stamp comprehensive', () => {
    expect(decideGeneratorStamp({
      task: { current_phase: 'phase_7_finalization' },
      env: { FQPO_GENERATOR: 'comprehensive', FQPO_GENERATOR_CLI: '1' },
    })).toEqual({ action: 'stamp', generator: 'comprehensive' })
  })

  it('unstamped, current_phase set, CLI simplified → refuse', () => {
    const decision = decideGeneratorStamp({
      task: { current_phase: 'phase_0_runtime_setup' },
      env: { FQPO_GENERATOR: 'simplified', FQPO_GENERATOR_CLI: '1' },
    })
    expect(decision.action).toBe('refuse')
    expect(decision.error).toMatch(/--generator comprehensive/)
  })
})

describe('withGeneratorStamp / readGeneratorStamp', () => {
  it('does not mutate inputs; writes both objects', () => {
    const task = { feature_id: 'BCIN-1' }
    const run = { run_key: 'r1' }
    const next = withGeneratorStamp({ task, run, generator: 'simplified' })
    expect(task).toEqual({ feature_id: 'BCIN-1' })
    expect(run).toEqual({ run_key: 'r1' })
    expect(next.task).toEqual({ feature_id: 'BCIN-1', generator: 'simplified' })
    expect(next.run).toEqual({ run_key: 'r1', generator: 'simplified' })
    expect(readGeneratorStamp(next.task)).toBe('simplified')
    expect(readGeneratorStamp(next.run)).toBe('simplified')
    expect(readGeneratorStamp({})).toBeNull()
    expect(GENERATOR_TOKENS).toEqual(['simplified', 'comprehensive'])
  })
})
