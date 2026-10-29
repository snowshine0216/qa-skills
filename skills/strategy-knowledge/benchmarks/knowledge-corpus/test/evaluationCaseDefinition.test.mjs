import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  definitionDigest,
  RETRIEVAL_SUITES,
  normalizeEvaluationCaseDefinition,
} from '../lib/evaluationCaseDefinition.mjs'
import { commonDefinition } from './evaluationCaseDefinition.fixture.mjs'

const expectInvalid = (change, error, suite = 'phase0') => expect(
  () => normalizeEvaluationCaseDefinition(suite, { ...commonDefinition(), ...change }),
).toThrow(error)

describe('evaluation case definition schema v1', () => {
  it('normalizes a complete Phase 0 definition without losing evaluator fields', () => {
    const definition = {
      ...commonDefinition(),
      required_facets: { product_objects: ['prompt', 'document'] },
      assert_selected_facets: { product_objects: ['prompt'] },
      excluded_keys: ['BCFR-100'],
      exact_rank1: 'knowledge:intended',
      expected_empty: false,
      mutation_guard: 'facets',
    }

    expect(RETRIEVAL_SUITES).toEqual(['phase0', 'phase45'])
    expect(Object.isFrozen(RETRIEVAL_SUITES)).toBe(true)
    expect(normalizeEvaluationCaseDefinition('phase0', definition)).toEqual(definition)
  })

  it('normalizes a complete Phase 4.5 definition without losing evaluator fields', () => {
    const definition = {
      ...commonDefinition(),
      case_id: 'XF-complete',
      limit: 100,
      min_overlap: 2,
      expected_projection_errors: 1,
      expected_empty: false,
      mutation_guard: 'projection',
    }

    expect(normalizeEvaluationCaseDefinition('phase45', definition)).toEqual(definition)
  })

  it('rejects Golden and unknown suites before considering the definition', () => {
    expect(() => normalizeEvaluationCaseDefinition('golden', commonDefinition()))
      .toThrow(/unsupported retrieval suite: golden/)
    expect(() => normalizeEvaluationCaseDefinition('phase46', commonDefinition()))
      .toThrow(/unsupported retrieval suite: phase46/)
  })

  it('rejects unknown definition and nested fixture keys', () => {
    expectInvalid({ dataset: 'phase0-retrieval' }, /unknown field: dataset/)

    const [fixture] = commonDefinition().fixtures
    expectInvalid({ fixtures: [{ ...fixture, dashboard_label: 'derived' }] },
      /fixtures\[0\].*unknown field: dashboard_label/)
  })

  it('rejects a fixture missing a required executable field', () => {
    const [{ search_text: _missing, ...fixture }] = commonDefinition().fixtures
    expect(() => normalizeEvaluationCaseDefinition('phase0', {
      ...commonDefinition(), fixtures: [fixture],
    })).toThrow(/fixtures\[0\].*missing required field: search_text/)
  })

  it('rejects a wrong nested evaluator type', () => {
    expectInvalid({ gates: { recall: 1, precision: '0.8', ndcg: 0.9 } },
      /gates\.precision must be a finite number/)
  })

  it('rejects a missing required common field', () => {
    const { primary_assertion: _missing, ...definition } = commonDefinition()
    expect(() => normalizeEvaluationCaseDefinition('phase0', definition))
      .toThrow(/definition missing required field: primary_assertion/)
  })

  it('validates common scalar and ordered-list field shapes', () => {
    expectInvalid({ case_id: '' }, /case_id must be a non-empty string/)
    expectInvalid({ limit: 2.5 }, /limit must be a positive integer/)
    expectInvalid({ positives: ['knowledge:intended', 42] }, /positives must be an array of strings/)
    expectInvalid({ fixtures: {} }, /fixtures must be a non-empty array/)
  })

  it('preserves the legacy positive and negative label constraints', () => {
    expectInvalid({ positives: [] }, /positives must be non-empty unless expected_empty is true/)
    expectInvalid({ negatives: [] }, /negatives must be a non-empty array of strings/)

    const expectedEmpty = { ...commonDefinition(), expected_empty: true, positives: [] }
    expect(normalizeEvaluationCaseDefinition('phase0', expectedEmpty)).toEqual(expectedEmpty)
  })

  it('validates fixture evaluator shapes recursively', () => {
    const [fixture] = commonDefinition().fixtures
    expectInvalid({ fixtures: [{ ...fixture, lineage_keys: 'BCIN-99' }] },
      /fixtures\[0\]\.lineage_keys must be an array of strings/)
    expectInvalid({ fixtures: [{ ...fixture, facets: { product_objects: 'prompt' } }] },
      /fixtures\[0\]\.facets\.product_objects must be an array of strings/)
    expectInvalid({ fixtures: [{ ...fixture, applies: 'yes' }] }, /fixtures\[0\]\.applies must be a boolean/)
  })

  it('rejects malformed Phase 0 evaluator shapes', () => {
    expectInvalid({ required_facets: { product_objects: 'prompt' } },
      /required_facets\.product_objects must be an array of strings/)
    expectInvalid({ excluded_keys: ['BCIN-1', 2] }, /excluded_keys must be an array of strings/)
    expectInvalid({ exact_rank1: false }, /exact_rank1 must be a non-empty string/)
  })

  it('rejects malformed Phase 4.5 evaluator shapes', () => {
    expectInvalid({ min_overlap: 0 }, /min_overlap must be a positive integer/, 'phase45')
    expectInvalid({ expected_projection_errors: -1 },
      /expected_projection_errors must be a non-negative integer/, 'phase45')
    expectInvalid({ expected_empty: 'false' }, /expected_empty must be a boolean/, 'phase45')
  })

  it('rejects unknown guards and accepts the evaluator shared cross-suite vocabulary', () => {
    expectInvalid({ mutation_guard: 'not-a-guard' },
      /mutation_guard not-a-guard is not supported for phase0/)

    const phase0Overlap = { ...commonDefinition(), mutation_guard: 'overlap' }
    const phase45Facets = { ...commonDefinition(), mutation_guard: 'facets' }
    expect(normalizeEvaluationCaseDefinition('phase0', phase0Overlap)).toEqual(phase0Overlap)
    expect(normalizeEvaluationCaseDefinition('phase45', phase45Facets)).toEqual(phase45Facets)
  })

  it('rejects evaluator fields from the other retrieval suite', () => {
    expectInvalid({ min_overlap: 2 }, /unknown field: min_overlap/)
    expectInvalid({ required_facets: { product_objects: ['prompt'] } },
      /unknown field: required_facets/, 'phase45')
  })

  it('preserves array order in an independent normalized definition', () => {
    const base = commonDefinition()
    const definition = {
      ...base,
      positives: ['knowledge:second', 'knowledge:first'],
      fixtures: [...base.fixtures, {
        artifact_id: 'knowledge:second', label: 'positive', search_text: 'second',
      }],
    }

    const normalized = normalizeEvaluationCaseDefinition('phase0', definition)
    expect(normalized).not.toBe(definition)
    expect(normalized.positives).toEqual(['knowledge:second', 'knowledge:first'])
    expect(normalized.fixtures.map(({ artifact_id }) => artifact_id))
      .toEqual(['knowledge:intended', 'knowledge:second'])
  })

  it('keeps nested input and normalized output independent in both directions', () => {
    const input = commonDefinition()
    const normalized = normalizeEvaluationCaseDefinition('phase0', input)

    normalized.positives.push('knowledge:output-only')
    normalized.fixtures[0].artifact_id = 'knowledge:output-fixture'
    normalized.fixtures[0].facets.product_objects.push('output-facet')
    normalized.gates.recall = 0.5
    expect(input).toEqual(commonDefinition())

    const outputAfterMutation = structuredClone(normalized)
    input.negatives.push('knowledge:input-only')
    input.fixtures[0].lineage_keys.push('BCIN-input')
    input.fixtures[0].facets.product_objects[0] = 'input-facet'
    input.gates.precision = 0.25
    expect(normalized).toEqual(outputAfterMutation)
  })

  it('returns the canonical prefixed SHA-256 digest while retaining array significance', () => {
    const definition = {
      case_id: 'P0-digest', query: 'query', evidence_fixture: 'fixture', required_behavior: 'behavior',
      required_negatives: 'negative', primary_assertion: 'assertion', as_of: '2026-08-03T00:00:00.000Z',
      source_snapshot_id: 'source', knowledge_snapshot_id: 'knowledge', limit: 1,
      positives: ['b', 'a'], negatives: ['c'], gates: { recall: 1, precision: 1, ndcg: 1 },
      fixtures: [
        { artifact_id: 'b', label: 'positive', search_text: 'query' },
        { artifact_id: 'a', label: 'positive', search_text: 'query' },
      ],
    }
    const reorderedKeys = { ...definition, gates: { ndcg: 1, recall: 1, precision: 1 } }
    const reorderedArray = { ...definition, positives: ['a', 'b'] }

    expect(definitionDigest(definition))
      .toBe('sha256:e96d616f8ecab361f6b82bc59b109f863de619a907b735104eb020206568974a')
    expect(definitionDigest(reorderedKeys)).toBe(definitionDigest(definition))
    expect(definitionDigest(reorderedArray)).not.toBe(definitionDigest(definition))
  })

  it.each([
    ['phase0', '../cases/phase0-retrieval.json'],
    ['phase45', '../cases/phase45-retrieval.json'],
  ])('accepts every governed %s schema-v1 case', (suite, relativePath) => {
    const caseFile = JSON.parse(readFileSync(new URL(relativePath, import.meta.url), 'utf8'))
    expect(caseFile.schema_version).toBe(1)
    expect(caseFile.suite).toBe(suite)
    expect(caseFile.cases.map(definition => normalizeEvaluationCaseDefinition(suite, definition)))
      .toEqual(caseFile.cases)
  })
})
