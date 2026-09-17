import { describe, expect, it } from 'vitest'
import { buildExecutionScope, validateExecutionScope } from '../../lib/scenario-execution/executionScope.mjs'
import {
  normalizeScopeSegments,
  resolveScopeContinuation,
  segmentRequestSha256,
} from '../../lib/scenario-execution/scopeSegments.mjs'

const candidates = [
  { id: 'scenario-01--Library-Report--consumption', priority: 'P0' },
  { id: 'scenario-01--Library-Report--authoring', priority: 'P0' },
  { id: 'scenario-02--Library-Report--consumption', priority: 'P1' },
  { id: 'scenario-02--Library-Report--authoring', priority: 'P1' },
  { id: 'scenario-03--Library-Report--consumption', priority: 'P2' },
  { id: 'scenario-03--Library-Report--authoring', priority: 'P2' },
]

const p0Ids = [
  'scenario-01--Library-Report--consumption',
  'scenario-01--Library-Report--authoring',
]

describe('scope segments', () => {
  it('resolveScopeContinuation appends a second segment whose union keeps the first selection and adds only the new ids', () => {
    const { segments: _ignored, ...existing } = buildExecutionScope({
      expression: 'priority:P0',
      candidates,
      sourceDigest: 'abc',
    })
    const expression = 'scenario-02--Library-Report--consumption,scenario-01--Library-Report--consumption'
    const result = resolveScopeContinuation({
      existing,
      expression,
      candidates,
      sourceDigest: 'abc',
    })

    expect(result.ok).toBe(true)
    expect(result.scope.segments).toHaveLength(2)
    expect(result.scope.segments[0]).toEqual(normalizeScopeSegments(existing)[0])
    expect(result.scope.segments[0]).toMatchObject({
      index: 1,
      expression: 'priority:P0',
      added_ids: p0Ids,
    })

    const second = result.scope.segments[1]
    expect(second.index).toBe(2)
    expect(second.expression).toBe(
      'scenario-01--Library-Report--consumption,scenario-02--Library-Report--consumption',
    )
    expect(second.selected_ids).toHaveLength(2)
    expect(second.added_ids).toEqual(['scenario-02--Library-Report--consumption'])
    expect(second.request_sha256).toMatch(/^[0-9a-f]{64}$/)
    expect(second.request_sha256).toBe(segmentRequestSha256({
      expression: second.expression,
      selected_ids: second.selected_ids,
    }))
    expect(result.addedIds).toEqual(second.added_ids)
    expect(result.scope.selected_ids).toEqual([
      'scenario-01--Library-Report--consumption',
      'scenario-01--Library-Report--authoring',
      'scenario-02--Library-Report--consumption',
    ])
    expect(result.scope.selector).toEqual({
      kind: 'ids',
      value: [
        'scenario-01--Library-Report--authoring',
        'scenario-01--Library-Report--consumption',
        'scenario-02--Library-Report--consumption',
      ],
    })
    expect(result.scope.expression).toBe(result.scope.selector.value.join(','))
    expect(result.scope.created_at).toBe(existing.created_at)
    expect(() => validateExecutionScope(result.scope, { candidates, sourceDigest: 'abc' })).not.toThrow()
  })

  it('resolveScopeContinuation refuses continuation_adds_nothing when every requested id is already selected', () => {
    const { segments: _ignored, ...existing } = buildExecutionScope({
      expression: 'priority:P0',
      candidates,
      sourceDigest: 'abc',
    })
    const expression = 'scenario-02--Library-Report--consumption,scenario-01--Library-Report--consumption'
    const result = resolveScopeContinuation({ existing, expression, candidates, sourceDigest: 'abc' })
    const second = resolveScopeContinuation({
      existing: result.scope,
      expression,
      candidates,
      sourceDigest: 'abc',
    })
    expect(second).toMatchObject({ ok: false, reason: 'continuation_adds_nothing' })
  })

  it('resolveScopeContinuation surfaces buildExecutionScope failures as scenario_selector_invalid', () => {
    const { segments: _ignored, ...existing } = buildExecutionScope({
      expression: 'priority:P0',
      candidates,
      sourceDigest: 'abc',
    })
    const result = resolveScopeContinuation({
      existing,
      expression: 'priority:P9',
      candidates,
      sourceDigest: 'abc',
    })
    expect(result).toMatchObject({ ok: false, reason: 'scenario_selector_invalid' })
  })

  it('normalizeScopeSegments reads a legacy scope as one implicit segment', () => {
    const { segments: _ignored, ...existing } = buildExecutionScope({
      expression: 'priority:P0',
      candidates,
      sourceDigest: 'abc',
    })
    const [segment] = normalizeScopeSegments(existing)
    expect(normalizeScopeSegments(existing)).toHaveLength(1)
    expect(segment).toMatchObject({
      index: 1,
      expression: 'priority:P0',
      selector: existing.selector,
      selected_ids: p0Ids,
      added_ids: p0Ids,
      created_at: existing.created_at,
      source_digest: 'abc',
    })
    expect(segment.request_sha256).toBe(segmentRequestSha256({
      expression: existing.expression,
      selected_ids: existing.selected_ids,
    }))
    expect(segment.added_scenario_ids).toEqual(['scenario-01'])
  })
})
