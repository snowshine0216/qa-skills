import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  buildExecutionScope,
  projectScenariosToScope,
  resolveExecutionScope,
  scopeV3Runtime,
  validateExecutionScope,
} from '../../lib/scenario-execution/executionScope.mjs'
import { normalizeScopeSegments } from '../../lib/scenario-execution/scopeSegments.mjs'
import { ingestV3Results } from '../../lib/coverage-contract/v3ExecutionRuntime.mjs'

const candidates = [
  { id: 'C1:master', priority: 'P0' },
  { id: 'C1:canary', priority: 'P0' },
  { id: 'C2:master', priority: 'P1' },
]

describe('execution scope', () => {
  it('resolves priority and exact-id selectors without changing candidate order', () => {
    expect(buildExecutionScope({ expression: 'priority:P0', candidates, sourceDigest: 'abc' }))
      .toMatchObject({ selector: { kind: 'priority', value: 'P0' }, selected_ids: ['C1:master', 'C1:canary'] })
    expect(buildExecutionScope({ expression: 'C2:master,C1:master', candidates, sourceDigest: 'abc' }))
      .toMatchObject({ selector: { kind: 'ids', value: ['C1:master', 'C2:master'] }, selected_ids: ['C1:master', 'C2:master'] })
  })

  it('fails closed when an explicit selector matches nothing', () => {
    expect(() => buildExecutionScope({ expression: 'priority:P9', candidates })).toThrow(/matched no scenarios/)
    expect(() => buildExecutionScope({ expression: 'missing', candidates })).toThrow(/unknown scenario id/)
  })

  it('persists the first scope, inherits it without a flag, and rejects a conflicting resume', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-scope-'))
    const first = await resolveExecutionScope({ runDir, expression: 'priority:P0', candidates, sourceDigest: 'abc' })
    expect((await resolveExecutionScope({ runDir, expression: null, candidates, sourceDigest: 'abc' })).selected_ids)
      .toEqual(first.selected_ids)
    await expect(resolveExecutionScope({ runDir, expression: 'priority:P1', candidates, sourceDigest: 'abc' }))
      .rejects.toThrow(/conflicts with frozen execution scope/)
    expect(JSON.parse(await readFile(join(runDir, 'execution_scope.json'), 'utf8'))).toEqual(first)
  })

  it('accepts equivalent exact-id selectors regardless of order or duplicates', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-scope-'))
    const first = await resolveExecutionScope({
      runDir, expression: 'C2:master,C1:master,C2:master', candidates, sourceDigest: 'abc',
    })

    const resumed = await resolveExecutionScope({
      runDir, expression: 'C1:master,C2:master', candidates, sourceDigest: 'abc',
    })

    expect(resumed).toEqual(first)
    expect(first.selector.value).toEqual(['C1:master', 'C2:master'])
  })

  it.each([
    ['missing schema', (scope) => ({ ...scope, schema_version: undefined })],
    ['missing selector', (scope) => ({ ...scope, selector: undefined })],
    ['empty explicit selection', (scope) => ({ ...scope, selected_ids: [] })],
    ['unknown selected id', (scope) => ({ ...scope, selected_ids: [...scope.selected_ids, 'UNKNOWN'] })],
    ['incomplete partition', (scope) => ({ ...scope, excluded_ids: [] })],
    ['wrong priorities', (scope) => ({ ...scope, selected_priorities: ['P1'] })],
    ['missing digest', (scope) => ({ ...scope, source_digest: null })],
  ])('fails closed on a corrupt frozen scope: %s', async (_label, corrupt) => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-scope-corrupt-'))
    const scope = buildExecutionScope({ expression: 'priority:P0', candidates, sourceDigest: 'abc' })
    await writeFile(join(runDir, 'execution_scope.json'), JSON.stringify(corrupt(scope)))

    await expect(resolveExecutionScope({
      runDir, expression: null, candidates, sourceDigest: 'abc',
    })).rejects.toThrow(/EXECUTION_SCOPE_INVALID/)
  })

  it('buildExecutionScope emits a single segment equal to its own selection', () => {
    const scope = buildExecutionScope({ expression: 'priority:P0', candidates, sourceDigest: 'abc' })
    expect(scope.segments).toHaveLength(1)
    expect(scope.segments[0]).toMatchObject({
      index: 1,
      expression: scope.expression,
      selector: scope.selector,
      selected_ids: scope.selected_ids,
      added_ids: scope.selected_ids,
      created_at: scope.created_at,
      source_digest: 'abc',
    })
    expect(scope.segments[0].added_scenario_ids).toEqual(['C1:canary', 'C1:master'])
  })

  it('validateExecutionScope accepts the legacy { expression } scope shape planReuseCopy.test.mjs writes', () => {
    const { segments: _ignored, ...legacy } = buildExecutionScope({
      expression: 'priority:P0',
      candidates,
      sourceDigest: 'abc',
    })
    expect(() => validateExecutionScope(legacy, { candidates, sourceDigest: 'abc' })).not.toThrow()
    const fingerprint = { expression: 'priority:P0' }
    expect(() => normalizeScopeSegments(fingerprint)).not.toThrow()
    const [segment] = normalizeScopeSegments(fingerprint)
    expect(segment).toMatchObject({ index: 1, expression: 'priority:P0', added_ids: [] })
    expect(() => validateExecutionScope(fingerprint, { candidates, sourceDigest: 'abc' }))
      .toThrow(/EXECUTION_SCOPE_INVALID/)
  })

  it('validateExecutionScope fails closed when the segments union does not match selected_ids', () => {
    const scope = buildExecutionScope({ expression: 'priority:P0', candidates, sourceDigest: 'abc' })
    const corrupt = {
      ...scope,
      segments: [{ ...scope.segments[0], selected_ids: [scope.selected_ids[0]] }],
    }
    expect(() => validateExecutionScope(corrupt, { candidates, sourceDigest: 'abc' }))
      .toThrow(/EXECUTION_SCOPE_INVALID/)
  })

  it('projectScenariosToScope restores a previously excluded scenario that the union now selects', () => {
    const pending = { id: 'C1:master', priority: 'P0' }
    const excluded = {
      id: 'C1:canary',
      priority: 'P0',
      status: 'out_of_scope',
      testable: false,
      status_reason: { code: 'EXECUTION_SCOPE_EXCLUDED', detail: 'Excluded by frozen execution scope priority:P0' },
    }
    const deferred = {
      id: 'C2:master',
      priority: 'P1',
      status: 'out_of_scope',
      testable: false,
      status_reason: { code: 'EXECUTION_SCOPE_DEFERRED' },
    }
    const projected = projectScenariosToScope(
      [pending, excluded, deferred],
      { selected_ids: ['C1:master', 'C1:canary', 'C2:master'] },
    )
    expect(projected[0]).toBe(pending)
    expect(projected[1]).toEqual({ id: 'C1:canary', priority: 'P0', status: 'pending', testable: true })
    expect(projected[1]).not.toHaveProperty('status_reason')
    expect(projected[2]).toBe(deferred)
  })

  it('projects excluded task scenarios explicitly as out_of_scope', () => {
    const projected = projectScenariosToScope(candidates, { selected_ids: ['C1:master'] })
    expect(projected[0]).toEqual(candidates[0])
    expect(projected[1]).toMatchObject({ status: 'out_of_scope', testable: false })
    expect(projected[1].status_reason.code).toBe('EXECUTION_SCOPE_EXCLUDED')
  })

  it('filters the v3 scheduling view while preserving excluded journal history', () => {
    const runtime = {
      view: {
        campaigns: [{ id: 'C1' }, { id: 'C2' }],
        units: [
          { unit_id: 'C1:master', campaign_id: 'C1' },
          { unit_id: 'C2:master', campaign_id: 'C2' },
        ],
      },
      document: { paused: false, events: [
        { unit_id: 'C1:master', status: 'pass' },
        { unit_id: 'C2:master', status: 'running' },
      ] },
    }
    expect(scopeV3Runtime(runtime, { selected_ids: ['C1:master'] })).toEqual({
      view: { campaigns: [{ id: 'C1' }], units: [{ unit_id: 'C1:master', campaign_id: 'C1' }] },
      document: { paused: false, events: [
        { unit_id: 'C1:master', status: 'pass' },
        { unit_id: 'C2:master', status: 'running' },
      ] },
    })
  })

  it('keeps excluded events when scoped ingestion rewrites the canonical journal', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-scope-journal-'))
    const runtime = {
      view: {
        campaigns: [{ id: 'C1' }, { id: 'C2' }],
        units: [
          { unit_id: 'C1:master', campaign_id: 'C1', role: 'master' },
          { unit_id: 'C2:master', campaign_id: 'C2', role: 'master' },
        ],
      },
      document: { paused: false, events: [
        { unit_id: 'C1:master', status: 'pass', attempt: 1 },
        { unit_id: 'C2:master', status: 'blocked', attempt: 1 },
      ] },
    }

    await ingestV3Results(runDir, scopeV3Runtime(runtime, { selected_ids: ['C1:master'] }))

    const journal = JSON.parse(await readFile(join(runDir, 'coverage_v3_unit_journal.json'), 'utf8'))
    expect(journal.events.map((event) => event.unit_id)).toEqual(['C1:master', 'C2:master'])
  })
})
