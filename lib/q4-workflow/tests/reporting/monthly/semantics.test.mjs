import { test, expect } from 'vitest'
import { digestBytes } from '../../../evidence/codec.mjs'
import { continueMonthlyScorecard } from '../../../reporting/monthly/workflow.mjs'
import { fixture, supplied } from './fixtures/workflow.mjs'

test('monthly/detail adoption requires bound period, trend/milestone and every source fact outside hidden comments/code', async () => {
  const f = await fixture()
  try {
    expect(f.prepared.snapshot.projection.monthly.boundFacts.length).toBeGreaterThan(3)
    const authored = supplied(f.prepared), before = await f.store.read(f.prepared.id)
    const row = f.prepared.snapshot.projection.monthly.boundFacts[0]
    for (const replace of ['', `<!--${row}-->`, '```\n' + row + '\n```']) {
      const markdown = authored.monthly.markdown.replace(row, replace)
      const result = await continueMonthlyScorecard({ apiVersion: 'q4-workflow/v1', permitted: true, id: before.id,
        expectedRevision: before.revisionId, actor: 'fixture-steward', sourceKey: 'fixture:missing-bound-fact',
        adoptedAt: '2026-10-16T16:07:00+08:00', authored: { ...authored, monthly: { markdown, sha256: digestBytes(markdown) } } }, { store: f.store })
      expect(result.exitCode).not.toBe(0)
      expect(await f.store.read(before.id)).toEqual(before)
    }
  } finally { f.cleanup() }
})
