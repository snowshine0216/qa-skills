import { createHash } from 'node:crypto'
import { describe, it, expect } from 'vitest'
import { validateRepairContext, buildRepairContext, buildDispatchInput, RepairContextError } from '../lib/coverageRepairContext.mjs'

const digest = (s) => createHash('sha256').update(s).digest('hex')

const PRIMARY_PATH = 'docs/primary-sources/BCIN-8337-design-notes.md'
const ARTICLE_PATH = 'knowledge/domain/capability-matrix-advanced-sort.md'
const SPINE_PATH = 'skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/coverage_spine.json'
const TELEMETRY_PATH = 'output/qa-plan-orchestrator/BCIN-8337/runs/r1/eval/coverage_telemetry_round-2.json'

const CONTENT = {
  [PRIMARY_PATH]: 'primary source bytes',
  [ARTICLE_PATH]: 'capability article bytes',
  [SPINE_PATH]: 'spine bytes',
  [TELEMETRY_PATH]: 'sanitized telemetry bytes',
}

const digestOf = (path) => digest(CONTENT[path] ?? path)

const ALLOW = {
  primarySourcePaths: [PRIMARY_PATH],
  capabilityArticlePaths: [ARTICLE_PATH],
  sourceSpinePath: SPINE_PATH,
  sanitizedTelemetryPath: TELEMETRY_PATH,
}

function round1Ctx() {
  return {
    schema_version: 1,
    feature_id: 'BCIN-8337',
    round: 1,
    sources: [
      { path: PRIMARY_PATH, sha256: digestOf(PRIMARY_PATH), kind: 'primary-source' },
      { path: ARTICLE_PATH, sha256: digestOf(ARTICLE_PATH), kind: 'capability-article' },
    ],
    spine: { path: SPINE_PATH, sha256: digestOf(SPINE_PATH) },
    telemetry: null,
  }
}

function round2Ctx() {
  return { ...round1Ctx(), round: 2, telemetry: { path: TELEMETRY_PATH, sha256: digestOf(TELEMETRY_PATH), validated: true } }
}

describe('validateRepairContext — accepts allowlisted references', () => {
  it('accepts a well-formed round-1 context with no telemetry', () => {
    expect(validateRepairContext(round1Ctx(), { round: 1, allow: ALLOW })).toEqual({ valid: true, errors: [] })
  })

  it('accepts a well-formed round-2 context with validated telemetry', () => {
    expect(validateRepairContext(round2Ctx(), { round: 2, allow: ALLOW })).toEqual({ valid: true, errors: [] })
  })
})

describe('validateRepairContext — round/telemetry boundary', () => {
  it('rejects round 1 with a non-null telemetry reference', () => {
    const ctx = { ...round1Ctx(), telemetry: { path: TELEMETRY_PATH, sha256: digestOf(TELEMETRY_PATH), validated: true } }
    const result = validateRepairContext(ctx, { round: 1, allow: ALLOW })
    expect(result.valid).toBe(false)
    expect(result.errors.some((e) => e.includes('must be null for round 1'))).toBe(true)
  })

  it('rejects round 2 with a null telemetry reference (no prior score)', () => {
    const result = validateRepairContext(round1Ctx(), { round: 2, allow: ALLOW })
    expect(result.valid).toBe(false)
  })

  it('rejects round 2 telemetry that is not marked validated', () => {
    const ctx = { ...round2Ctx(), telemetry: { path: TELEMETRY_PATH, sha256: digestOf(TELEMETRY_PATH), validated: false } }
    const result = validateRepairContext(ctx, { round: 2, allow: ALLOW })
    expect(result.valid).toBe(false)
    expect(result.errors.some((e) => e.includes('validated telemetry'))).toBe(true)
  })

  it('rejects a context whose round field does not match the requested round', () => {
    const result = validateRepairContext(round1Ctx(), { round: 2, allow: ALLOW })
    expect(result.valid).toBe(false)
  })
})

describe('validateRepairContext — hard-denied categories, even if mistakenly allowlisted', () => {
  const dangerousPaths = {
    'golden path': 'skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/goldens/BCIN-8337.xmind',
    'scope audit': 'skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/audits/BCIN-8337.scope-audit.json',
    'score bundle': 'output/qa-plan-orchestrator/BCIN-8337/runs/r1/eval/golden_oracle_score_bundle.json',
    'judge result': 'output/qa-plan-orchestrator/BCIN-8337/runs/r1/eval/golden_oracle_recall_result.json',
    'judge diagnostic': 'output/qa-plan-orchestrator/BCIN-8337/runs/r1/eval/golden_oracle_calibration_diagnostic.json',
    'residual export': 'output/qa-plan-orchestrator/BCIN-8337/runs/r1/eval/recall_residual.json',
    'final plan': 'output/qa-plan-orchestrator/BCIN-8337/runs/r1/drafts/qa_plan_final.md',
  }

  for (const [label, dangerousPath] of Object.entries(dangerousPaths)) {
    it(`rejects a ${label} even when it is present in the allowlist`, () => {
      const allowWithDanger = {
        primarySourcePaths: [PRIMARY_PATH, dangerousPath],
        capabilityArticlePaths: [ARTICLE_PATH],
        sourceSpinePath: SPINE_PATH,
        sanitizedTelemetryPath: TELEMETRY_PATH,
      }
      const ctx = {
        ...round1Ctx(),
        sources: [...round1Ctx().sources, { path: dangerousPath, sha256: digest(dangerousPath), kind: 'primary-source' }],
      }
      const result = validateRepairContext(ctx, { round: 1, allow: allowWithDanger })
      expect(result.valid).toBe(false)
      expect(result.errors.some((e) => e.includes('denied'))).toBe(true)
    })
  }
})

describe('validateRepairContext — default-deny for arbitrary unapproved paths', () => {
  it('rejects a plausible-looking source path that was never allowlisted', () => {
    const ctx = {
      ...round1Ctx(),
      sources: [{ path: 'docs/some-other-notes.md', sha256: digest('other'), kind: 'primary-source' }],
    }
    const result = validateRepairContext(ctx, { round: 1, allow: ALLOW })
    expect(result.valid).toBe(false)
    expect(result.errors.some((e) => e.includes('not present in the approved allowlist'))).toBe(true)
  })

  it('rejects a spine path that is not the approved source spine', () => {
    const ctx = { ...round1Ctx(), spine: { path: 'some/other/spine.json', sha256: digest('x') } }
    expect(validateRepairContext(ctx, { round: 1, allow: ALLOW }).valid).toBe(false)
  })

  it('rejects an extra top-level field on the context', () => {
    const ctx = { ...round1Ctx(), residual_hint: 'do not do this' }
    expect(validateRepairContext(ctx, { round: 1, allow: ALLOW }).valid).toBe(false)
  })
})

describe('buildRepairContext — fail-closed builder', () => {
  it('builds a valid round-1 context from allowlisted sources', () => {
    const ctx = buildRepairContext(
      {
        round: 1,
        feature_id: 'BCIN-8337',
        sources: [{ path: PRIMARY_PATH, kind: 'primary-source' }, { path: ARTICLE_PATH, kind: 'capability-article' }],
        spine: { path: SPINE_PATH },
        telemetry: null,
      },
      { digestOf, allow: ALLOW },
    )
    expect(ctx.sources[0].sha256).toBe(digestOf(PRIMARY_PATH))
    expect(validateRepairContext(ctx, { round: 1, allow: ALLOW }).valid).toBe(true)
  })

  it('builds a valid round-2 context including validated telemetry', () => {
    const ctx = buildRepairContext(
      {
        round: 2,
        feature_id: 'BCIN-8337',
        sources: [{ path: PRIMARY_PATH, kind: 'primary-source' }],
        spine: { path: SPINE_PATH },
        telemetry: { path: TELEMETRY_PATH, validated: true },
      },
      { digestOf, allow: ALLOW },
    )
    expect(ctx.telemetry).toEqual({ path: TELEMETRY_PATH, sha256: digestOf(TELEMETRY_PATH), validated: true })
  })

  it('throws RepairContextError instead of building a context from an unapproved source path', () => {
    expect(() =>
      buildRepairContext(
        { round: 1, feature_id: 'BCIN-8337', sources: [{ path: 'docs/unapproved.md', kind: 'primary-source' }], spine: { path: SPINE_PATH }, telemetry: null },
        { digestOf, allow: ALLOW },
      ),
    ).toThrow(RepairContextError)
  })

  it('throws when building a round-2 context without telemetry', () => {
    expect(() =>
      buildRepairContext(
        { round: 2, feature_id: 'BCIN-8337', sources: [{ path: PRIMARY_PATH, kind: 'primary-source' }], spine: { path: SPINE_PATH }, telemetry: null },
        { digestOf, allow: ALLOW },
      ),
    ).toThrow(RepairContextError)
  })

  it('throws instead of building a context that references a golden path, even inside sources', () => {
    expect(() =>
      buildRepairContext(
        {
          round: 1,
          feature_id: 'BCIN-8337',
          sources: [{ path: 'skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/goldens/BCIN-8337.xmind', kind: 'primary-source' }],
          spine: { path: SPINE_PATH },
          telemetry: null,
        },
        { digestOf, allow: { ...ALLOW, primarySourcePaths: [...ALLOW.primarySourcePaths, 'skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/goldens/BCIN-8337.xmind'] } },
      ),
    ).toThrow(RepairContextError)
  })
})

describe('buildDispatchInput — assembled only from a validated context', () => {
  it('returns exactly the allowlisted, digest-checked artifacts for a round-1 context', () => {
    const ctx = round1Ctx()
    const dispatchInput = buildDispatchInput(ctx, { round: 1, allow: ALLOW })
    expect(dispatchInput).toEqual({
      feature_id: 'BCIN-8337',
      round: 1,
      artifacts: [
        { path: PRIMARY_PATH, sha256: digestOf(PRIMARY_PATH), kind: 'primary-source' },
        { path: ARTICLE_PATH, sha256: digestOf(ARTICLE_PATH), kind: 'capability-article' },
        { path: SPINE_PATH, sha256: digestOf(SPINE_PATH), kind: 'source-spine' },
      ],
    })
  })

  it('includes the sanitized-telemetry artifact for a round-2 context', () => {
    const dispatchInput = buildDispatchInput(round2Ctx(), { round: 2, allow: ALLOW })
    expect(dispatchInput.artifacts).toContainEqual({ path: TELEMETRY_PATH, sha256: digestOf(TELEMETRY_PATH), kind: 'sanitized-telemetry' })
  })

  it('throws instead of assembling dispatch input from an invalid context (tampered to add a judge-result reference)', () => {
    const tampered = {
      ...round1Ctx(),
      sources: [...round1Ctx().sources, { path: 'eval/golden_oracle_recall_result.json', sha256: digest('x'), kind: 'primary-source' }],
    }
    expect(() => buildDispatchInput(tampered, { round: 1, allow: ALLOW })).toThrow(RepairContextError)
  })

  it('throws instead of assembling dispatch input from a context carrying an extra unapproved field', () => {
    const tampered = { ...round1Ctx(), extra_context_hint: 'leaked evaluator data' }
    expect(() => buildDispatchInput(tampered, { round: 1, allow: ALLOW })).toThrow(RepairContextError)
  })
})
