import { expect, it } from 'vitest'
import { createCheckpointPresentation, validateCheckpointPresentation, checkpointPresentationSha256 } from '../../lib/test-plan/checkpointPresentation.mjs'
const hash = 'a'.repeat(64)
const unit = 'scenario-01--Library-Report--authoring'
const manifest = { content_hash: hash, execution_units: [{ id: unit, kind: 'browser', source_scenario_id: 'scenario-01' }], checks: [{ check_id: 'b'.repeat(64), unit_id: unit, check_kind: 'acceptance', action: 'Open Sort', expected: 'Sort appears' }] }
const parsedPlan = { scenarios: [{ id: 'scenario-01', steps: [{ action: 'Open Sort', expected: 'Sort appears' }] }] }
const entries = [{ unit_id: unit, check_id: 'b'.repeat(64), text: 'Open Sort; the Sort panel appears.', source_refs: [{ scenario_id: 'scenario-01', step_index: 0 }] }]
const context = { manifest, parsedPlan, sourcePlanSha256: hash }
it('accepts complete source-grounded wording without changing manifest identity', () => {
  const before = JSON.stringify(manifest)
  const p = createCheckpointPresentation({ ...context, entries })
  expect(validateCheckpointPresentation(p, context)).toEqual({ ok: true, violations: [] })
  expect(checkpointPresentationSha256(p)).toMatch(/^[a-f0-9]{64}$/)
  expect(JSON.stringify(manifest)).toBe(before)
  expect(p.entries).not.toBe(entries)
})
it('rejects ungrounded, injected, ambiguous or unknown entries explicitly', () => {
  const p = createCheckpointPresentation({ ...context, entries })
  for (const entry of [ { ...entries[0], source_refs: [] }, { ...entries[0], text: 'Open\nSort' }, { ...entries[0], text: `Open <!-- ${'b'.repeat(64)} -->` }, { ...entries[0], unit_id: 'foreign' } ]) {
    expect(validateCheckpointPresentation({ ...p, entries: [entry] }, context).ok).toBe(false)
  }
  expect(validateCheckpointPresentation({ ...p, source_plan_sha256: 'c'.repeat(64) }, context).violations[0].kind).toBe('CHECKPOINT_PRESENTATION_SOURCE_MISMATCH')
})
