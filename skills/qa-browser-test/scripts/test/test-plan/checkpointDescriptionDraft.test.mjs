import { it, expect } from 'vitest'
import { proseFixture } from '../progress-tracking/proseLifecycle.fixtures.mjs'
import { buildDescriptionPackets } from '../../lib/test-plan/checkpointDescriptionContext.mjs'
import { validateDescriptionDraft } from '../../lib/test-plan/checkpointDescriptionDraft.mjs'
import { draftFor } from './checkpointAuthoring.fixtures.mjs'
it('validates exact packet membership and source binding without claiming semantic PASS', () => {
  const context = proseFixture(), packet = buildDescriptionPackets(context)[0]
  const draft = draftFor(context, packet)
  expect(validateDescriptionDraft(draft, packet, context).ok).toBe(true)
  for (const invalid of [null, { ...draft, source_plan_sha256: 'f'.repeat(64) }, { ...draft, entries: [] }, { ...draft, entries: [...draft.entries, draft.entries[0]] }, { ...draft, entries: draft.entries.map((e) => ({ ...e, source_refs: [] })) }]) {
    expect(validateDescriptionDraft(invalid, packet, context).ok).toBe(false)
  }
})
it('surfaces a presentation validator programming failure instead of classifying it as an invalid draft', () => {
  const context = proseFixture(), packet = buildDescriptionPackets(context)[0]
  const draft = draftFor(context, packet)
  expect(() => validateDescriptionDraft(draft, packet, { ...context,
    parsedPlan: { ...context.parsedPlan, scenarios: {} } })).toThrow(TypeError)
})
