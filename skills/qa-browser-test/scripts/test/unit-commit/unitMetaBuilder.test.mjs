// Pure seam of unitMetaBuilder.mjs — the meta.json document a committed unit leaves behind.
// It was an eighteen-key literal inside commitUnitLocked carrying three separate
// `kind === 'object'` ternaries; the object/scenario divergence is exactly what the ternaries
// encoded and what nothing asserted directly.
import { describe, it, expect } from 'vitest'
import { buildUnitMeta } from '../../lib/unit-commit/unitMetaBuilder.mjs'

const FINDINGS = { findingsBefore: 1, findingsAfter: 4, findingsCaptured: 3, findingsSynced: ['a.md'] }
const RESULT = { status: 'pass', started_at: '2026-05-04T00:00:00Z', completed_at: '2026-05-04T00:01:00Z' }

const build = (overrides = {}) => buildUnitMeta({
  kind: 'scenario',
  unitId: 'scenario-01',
  agentName: undefined,
  agentRuntime: undefined,
  fallbackUsed: false,
  attempt: 1,
  result: RESULT,
  priorMeta: null,
  findings: FINDINGS,
  screenshotsCount: 2,
  writtenAt: '2026-05-04T00:02:00Z',
  ...overrides,
})

describe('buildUnitMeta — identity key and paths follow `kind`', () => {
  it('a scenario is keyed by scenario_id and points at scenarios/<id>/', () => {
    const meta = build()
    expect(meta.scenario_id).toBe('scenario-01')
    expect(meta.object_name).toBeUndefined()
    expect(meta.result_path).toBe('scenarios/scenario-01/result.json')
    expect(meta.usage_path).toBe('scenarios/scenario-01/usage.json')
  })

  it('an object is keyed by object_name and points at objects/<id>/', () => {
    const meta = build({ kind: 'object', unitId: 'QA-Report' })
    expect(meta.object_name).toBe('QA-Report')
    expect(meta.scenario_id).toBeUndefined()
    expect(meta.result_path).toBe('objects/QA-Report/result.json')
    expect(meta.usage_path).toBe('objects/QA-Report/usage.json')
  })

  it('defaults the agent name per kind', () => {
    expect(build().agent_name).toBe('qa-scenario-executor')
    expect(build({ kind: 'object' }).agent_name).toBe('qa-object-creator')
  })

  it('an explicit agentName / agentRuntime overrides both defaults', () => {
    const meta = build({ agentName: 'custom-agent', agentRuntime: 'copilot' })
    expect(meta.agent_name).toBe('custom-agent')
    expect(meta.agent_runtime).toBe('copilot')
  })

  it('defaults the runtime to claude', () => {
    expect(build().agent_runtime).toBe('claude')
  })
})

describe('buildUnitMeta — carried-through facts', () => {
  it('copies the four findings counters straight from the findings phase', () => {
    const meta = build()
    expect(meta.findings_before).toBe(1)
    expect(meta.findings_after).toBe(4)
    expect(meta.findings_captured).toBe(3)
    expect(meta.findings_synced_files).toEqual(['a.md'])
  })

  it('records screenshotsCount, attempt, fallback_used and writtenAt verbatim', () => {
    const meta = build({ attempt: 3, fallbackUsed: true })
    expect(meta.screenshots_count).toBe(2)
    expect(meta.attempt).toBe(3)
    expect(meta.fallback_used).toBe(true)
    expect(meta.written_at).toBe('2026-05-04T00:02:00Z')
  })

  it('defaults nothing_durable to false when the result omits it', () => {
    expect(build().nothing_durable).toBe(false)
  })

  it('honours nothing_durable:true from the result', () => {
    expect(build({ result: { ...RESULT, nothing_durable: true } }).nothing_durable).toBe(true)
  })
})

describe('buildUnitMeta — timing normalization is applied, not passed through', () => {
  it('passes ordered timestamps through with timing_anomaly false', () => {
    const meta = build()
    expect(meta.started_at).toBe('2026-05-04T00:00:00Z')
    expect(meta.completed_at).toBe('2026-05-04T00:01:00Z')
    expect(meta.timing_anomaly).toBe(false)
  })

  it('clamps an inverted span to completed_at and flags the anomaly', () => {
    const meta = build({
      result: { status: 'pass', started_at: '2026-05-04T00:05:00Z', completed_at: '2026-05-04T00:01:00Z' },
    })
    expect(meta.started_at).toBe('2026-05-04T00:01:00Z')
    expect(meta.timing_anomaly).toBe(true)
  })

  it('prefers a usable prior started_at over the clamp when re-opening a unit', () => {
    const meta = build({
      result: { status: 'pass', started_at: '2026-05-04T00:05:00Z', completed_at: '2026-05-04T00:01:00Z' },
      priorMeta: { started_at: '2026-05-04T00:00:30Z' },
    })
    expect(meta.started_at).toBe('2026-05-04T00:00:30Z')
    expect(meta.timing_anomaly).toBe(true)
  })

  it('nulls absent timestamps rather than emitting undefined', () => {
    const meta = build({ result: { status: 'pass' } })
    expect(meta.started_at).toBeNull()
    expect(meta.completed_at).toBeNull()
  })

  it('records the orchestrator envelope and its source for a timestamp-less blocked attempt', () => {
    const meta = build({
      result: { status: 'blocked' },
      dispatchStartedAt: '2026-08-02T12:28:11Z',
      commitEndedAt: '2026-08-02T12:41:45Z',
    })
    expect(meta.started_at).toBe('2026-08-02T12:28:11Z')
    expect(meta.completed_at).toBe('2026-08-02T12:41:45Z')
    expect(meta.timing_source).toBe('orchestrator_envelope')
    expect(meta.orchestrator_started_at).toBe('2026-08-02T12:28:11Z')
    expect(meta.orchestrator_completed_at).toBe('2026-08-02T12:41:45Z')
  })
})
