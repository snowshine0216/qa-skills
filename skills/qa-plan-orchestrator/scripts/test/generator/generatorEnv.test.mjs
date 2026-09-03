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

const CLI_COMPREHENSIVE = {
  FQPO_GENERATOR: 'comprehensive',
  FQPO_GENERATOR_CLI: '1',
}
const RECEIPT = { PLAN_QUALITY_ORCHESTRATOR_RECEIPT: '/campaign/receipt.json' }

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

  it('comprehensive remains a parseable token', () => {
    expect(resolveGeneratorToken({ FQPO_GENERATOR: 'comprehensive' }).ok).toBe(true)
    expect(GENERATOR_TOKENS).toContain('comprehensive')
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
    expect(decideGeneratorStamp({
      task: { current_phase: null },
      env: {},
      verb: 'generate',
    })).toEqual({ action: 'stamp', generator: DEFAULT_GENERATOR })
  })

  it('first entry, env comprehensive, no CLI → refuse', () => {
    const decision = decideGeneratorStamp({
      task: {},
      env: { FQPO_GENERATOR: 'comprehensive' },
      verb: 'generate',
    })
    expect(decision.action).toBe('refuse')
    expect(decision.error).toMatch(/PLAN_QUALITY_ORCHESTRATOR_RECEIPT/)
    expect(decision.error).toMatch(/FQPO_GENERATOR=comprehensive/)
  })

  it('first entry, env comprehensive + receipt, no CLI → refuse', () => {
    const decision = decideGeneratorStamp({
      task: { current_phase: '' },
      env: { FQPO_GENERATOR: 'comprehensive', ...RECEIPT },
      verb: 'generate',
    })
    expect(decision.action).toBe('refuse')
    expect(decision.error).toMatch(/FQPO_GENERATOR=comprehensive/)
  })

  it('first entry, CLI comprehensive + non-empty receipt → stamp comprehensive', () => {
    expect(decideGeneratorStamp({
      task: { current_phase: null },
      env: { ...CLI_COMPREHENSIVE, ...RECEIPT },
      verb: 'generate',
    })).toEqual({ action: 'stamp', generator: 'comprehensive' })
  })

  it('first entry, CLI comprehensive, no receipt → refuse', () => {
    const decision = decideGeneratorStamp({
      task: {},
      env: CLI_COMPREHENSIVE,
      verb: 'generate',
    })
    expect(decision.action).toBe('refuse')
    expect(decision.error).toMatch(/PLAN_QUALITY_ORCHESTRATOR_RECEIPT/)
  })

  it('first entry, CLI comprehensive, whitespace receipt → refuse', () => {
    const decision = decideGeneratorStamp({
      task: {},
      env: { ...CLI_COMPREHENSIVE, PLAN_QUALITY_ORCHESTRATOR_RECEIPT: '   ' },
      verb: 'generate',
    })
    expect(decision.action).toBe('refuse')
  })

  it('first entry, CLI simplified while env comprehensive → stamp simplified (CLI wins)', () => {
    expect(decideGeneratorStamp({
      task: { current_phase: '' },
      env: { FQPO_GENERATOR: 'simplified', FQPO_GENERATOR_CLI: '1' },
      verb: 'generate',
    })).toEqual({ action: 'stamp', generator: 'simplified' })
  })

  it('stamped simplified, unset live → keep', () => {
    expect(decideGeneratorStamp({
      task: { generator: 'simplified', current_phase: 'phase_1_evidence' },
      env: {},
      verb: 'resume',
    })).toMatchObject({ action: 'keep', generator: 'simplified' })
  })

  it('stamped comprehensive omit-keep does not need the receipt', () => {
    expect(decideGeneratorStamp({
      task: { generator: 'comprehensive', current_phase: 'phase_7_finalization' },
      env: {},
      verb: 'resume',
    })).toMatchObject({ action: 'keep', generator: 'comprehensive' })
  })

  it('stamped simplified, live comprehensive → refuse', () => {
    const decision = decideGeneratorStamp({
      task: { generator: 'simplified' },
      env: { FQPO_GENERATOR: 'comprehensive' },
      verb: 'generate',
    })
    expect(decision.action).toBe('refuse')
    expect(decision.error).toMatch(/simplified/)
    expect(decision.error).toMatch(/comprehensive/)
  })

  it('stamped comprehensive, live simplified → refuse', () => {
    const decision = decideGeneratorStamp({
      task: { generator: 'comprehensive' },
      env: { FQPO_GENERATOR: 'simplified' },
      verb: 'resume',
    })
    expect(decision.action).toBe('refuse')
    expect(decision.error).toMatch(/comprehensive/)
    expect(decision.error).toMatch(/simplified/)
  })

  it('unstamped, current_phase phase_0_runtime_setup, resume omit → stamp simplified', () => {
    expect(decideGeneratorStamp({
      task: { current_phase: 'phase_0_runtime_setup' },
      env: {},
      verb: 'resume',
    })).toEqual({ action: 'stamp', generator: 'simplified' })
  })

  it('unstamped shared-prefix resume + CLI simplified → stamp simplified', () => {
    expect(decideGeneratorStamp({
      task: { current_phase: 'phase_2_5_coverage_spine' },
      env: { FQPO_GENERATOR: 'simplified', FQPO_GENERATOR_CLI: '1' },
      verb: 'resume',
    })).toEqual({ action: 'stamp', generator: 'simplified' })
  })

  it('unstamped shared-prefix resume at phase_clarification omit → stamp simplified', () => {
    expect(decideGeneratorStamp({
      task: { current_phase: 'phase_clarification' },
      env: {},
      verb: 'resume',
    })).toEqual({ action: 'stamp', generator: 'simplified' })
  })

  it('unstamped resume at phase_3_coverage_mapping omit → refuse', () => {
    const decision = decideGeneratorStamp({
      task: { current_phase: 'phase_3_coverage_mapping' },
      env: {},
      verb: 'resume',
    })
    expect(decision.action).toBe('refuse')
    expect(decision.error).toMatch(/phase_3_coverage_mapping/)
    expect(decision.error).toMatch(/new run/)
  })

  it('unstamped later-phase resume omit → refuse; start a new run', () => {
    const decision = decideGeneratorStamp({
      task: { current_phase: 'phase_7_finalization' },
      env: {},
      verb: 'resume',
    })
    expect(decision.action).toBe('refuse')
    expect(decision.error).toMatch(/phase_7_finalization/)
    expect(decision.error).toMatch(/new run/)
    expect(decision.error).not.toMatch(/once/)
  })

  it('unstamped later-phase resume + CLI simplified → refuse', () => {
    const decision = decideGeneratorStamp({
      task: { current_phase: 'phase_3_coverage_mapping' },
      env: { FQPO_GENERATOR: 'simplified', FQPO_GENERATOR_CLI: '1' },
      verb: 'resume',
    })
    expect(decision.action).toBe('refuse')
    expect(decision.error).toMatch(/new run/)
  })

  it('unstamped, current_phase set, env comprehensive, no CLI, resume → refuse', () => {
    const decision = decideGeneratorStamp({
      task: { current_phase: 'phase_7_finalization' },
      env: { FQPO_GENERATOR: 'comprehensive' },
      verb: 'resume',
    })
    expect(decision.action).toBe('refuse')
    expect(decision.error).toMatch(/--generator comprehensive/)
  })

  it('unstamped, current_phase set, env comprehensive, no CLI, refine → stamp simplified', () => {
    expect(decideGeneratorStamp({
      task: { current_phase: 'phase_7_finalization' },
      env: { FQPO_GENERATOR: 'comprehensive' },
      verb: 'refine',
    })).toEqual({ action: 'stamp', generator: 'simplified' })
  })

  it('unstamped, current_phase set, CLI comprehensive → refuse (receipt does not unlock)', () => {
    const decision = decideGeneratorStamp({
      task: { current_phase: 'phase_7_finalization' },
      env: { ...CLI_COMPREHENSIVE, ...RECEIPT },
      verb: 'resume',
    })
    expect(decision.action).toBe('refuse')
    expect(decision.error).toMatch(/--generator comprehensive/)
  })

  it('unstamped finalized refine omit → stamp simplified', () => {
    expect(decideGeneratorStamp({
      task: { current_phase: 'phase_7_finalization' },
      env: {},
      verb: 'refine',
    })).toEqual({ action: 'stamp', generator: 'simplified' })
  })

  it('unstamped refine + CLI comprehensive → refuse', () => {
    const decision = decideGeneratorStamp({
      task: { current_phase: 'phase_7_finalization' },
      env: CLI_COMPREHENSIVE,
      verb: 'refine',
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
