import { afterEach, expect, test } from 'vitest'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { projectAttributionRange } from '../../../lib/dashboard/quality/attribution-range.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'
import { LEDGER_SETUP_ACTION } from '../../../lib/attribution/metrics/ledgers.mjs'
import { attributionNative, cutoff } from './fixtures/attribution.mjs'

// D4 (owner, 2026-11-04): a never-created owner-answer ledger is an empty answer set, not a permanent partial.
const cleanup = []
afterEach(() => cleanup.splice(0).reverse().forEach(close => close()))
const range = calendarRange('2026-10-27', '2026-10-27')
const notCreated = { family: 'ai-close-confirmations', state: 'not-created', answers: 0, action: LEDGER_SETUP_ACTION }

test('D4 a missing ai-close answer index is an empty answer set with a setup action', async () => {
  const f = await attributionNative(cleanup)
  rmSync(join(f.sourceRoot, 'qp-index-ai-close-confirmations.json'))
  const source = await f.capture()
  const evidence = source.envelope.attributionEvidence
  expect(source.envelope.gaps).toEqual([])
  expect(evidence).toMatchObject({ status: 'complete', confirmations: [], ledgers: [notCreated] })
  const projected = projectAttributionRange({ sources: [source], range, now: cutoff })
  expect(projected.span.coverage.status).toBe('complete')
  expect(projected.span.ledgers).toEqual([notCreated])
})

test('D4 an index that exists but names a missing entry stays a qualified gap', async () => {
  const f = await attributionNative(cleanup)
  await f.append('qp-index-ai-close-confirmations', 'qa-progress-index', { entries: ['qp-ghost'] })
  const source = await f.capture()
  expect(source.envelope.gaps).toContainEqual({ code: 'ATTRIBUTION_HISTORY_MISSING', key: 'qp-ghost' })
  expect(source.envelope.attributionEvidence.status).toBe('partial')
  expect(source.envelope.attributionEvidence.ledgers).toEqual([])
})

test('D4 heals evidence retained before D4: its missing-index gap reads as an empty ledger', async () => {
  const f = await attributionNative(cleanup)
  const source = await f.capture()
  const evidence = source.envelope.attributionEvidence
  const { ledgers, ...older } = evidence
  const retained = { ...source, envelope: { ...source.envelope, attributionEvidence: { ...older, status: 'partial',
    gaps: [{ code: 'ATTRIBUTION_HISTORY_MISSING', key: 'qp-index-ai-close-confirmations' }] } } }
  const projected = projectAttributionRange({ sources: [retained], range, now: cutoff })
  expect(projected.span.coverage.status).toBe('complete')
  expect(projected.span.ledgers).toEqual([notCreated])
})
