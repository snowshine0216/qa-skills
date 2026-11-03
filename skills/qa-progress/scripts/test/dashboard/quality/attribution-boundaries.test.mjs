import { afterEach, expect, test } from 'vitest'
import { projectAttributionRange } from '../../../lib/dashboard/quality/attribution-range.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'
import { attributionNative, cutoff, observedAt } from './fixtures/attribution.mjs'
const cleanup = []
afterEach(() => cleanup.splice(0).reverse().forEach(close => close()))
const project = (sources, now = cutoff, sourceRead = null) => projectAttributionRange({ sources,
  range: calendarRange('2026-10-27', '2026-10-27'), now, sourceRead })
test('native accepted R without an issue preserves answer/capture provenance and qualifies span and day', async () => {
  const f = await attributionNative(cleanup)
  await f.answer('ai-close-confirmation', { issueKey: 'BCIN-999' })
  const source = await f.capture([]), input = JSON.stringify(source), result = project([source])
  for (const value of [result.span, ...result.days]) {
    expect(value).toMatchObject({ total: 0, rows: [], missCheck: { eligible: 0, answered: 0 } })
    expect(value.status).not.toBe('complete')
    expect(JSON.stringify(value.unjoinedAnswers)).toContain(source.sha256)
    expect(JSON.stringify(value.unjoinedAnswers)).toContain('synthetic-owner-answer')
    for (const input of source.envelope.inputs) expect(JSON.stringify(value.unjoinedAnswers)).toContain(input.sha256)
  }
  expect(JSON.stringify(source)).toBe(input)
  expect(f.calls).toHaveLength(2)
})
test('maximal equal-clock native frames retain history gaps in either order with absent or successful current read', async () => {
  const f = await attributionNative(cleanup), complete = await f.capture()
  await f.answer('ai-label-confirmation', { reviewer: 'stranger' })
  const partial = await f.capture(undefined, '2026-10-28T12:00:00+08:00')
  for (const sourceRead of [null, { state: 'succeeded', readAt: observedAt }]) {
    const forward = project([complete, partial], cutoff, sourceRead), reverse = project([partial, complete], cutoff, sourceRead)
    expect(forward).toEqual(reverse)
    expect(forward.span).toMatchObject({ total: 1, status: 'partial' })
    expect(forward.span.coverage.gaps).toContainEqual(expect.objectContaining({ code: 'ATTRIBUTION_ANSWER_UNPROVEN' }))
    for (const source of [complete, partial]) expect(JSON.stringify(forward.span.coverage)).toContain(source.sha256)
  }
})
test('rejected native future answer gap starts exactly at its own clock; raw partial stays intact', async () => {
  const f = await attributionNative(cleanup)
  await f.answer('ai-label-confirmation', { reviewer: 'stranger' }, cutoff)
  const source = await f.capture(), before = JSON.stringify(source)
  expect(project([source], observedAt).span).toMatchObject({ total: 1, status: 'complete' })
  expect(project([source], cutoff).span).toMatchObject({ total: 1, status: 'partial' })
  expect(source.envelope.attributionEvidence.status).toBe('partial')
  expect(JSON.stringify(source)).toBe(before)
})
