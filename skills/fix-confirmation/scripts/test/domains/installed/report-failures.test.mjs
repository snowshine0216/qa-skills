import { test, expect } from 'vitest'
import { writeFileSync } from 'node:fs'
import { installation } from './fixtures/installation.mjs'
import { dispatch, api } from './fixtures/processes.mjs'
import { analyticChain, declareSeries } from './fixtures/analytic-chain.mjs'
import { reportChain, authoredDocuments } from './fixtures/report-chain.mjs'
import { retain, retainFailure } from './fixtures/retain.mjs'

//15public20s children maximum plus5s headroom.
test('stale authored binding remains pending and publication conflict stays distinct from verified saved review', async () => {
  const f = installation()
  try {
    const analytic = await analyticChain(f), inventory = await declareSeries(f, analytic)
    const complete = await reportChain(f, inventory, analytic, 'monthly')
    const request = { ...complete.request, id: 'monthly-pending', sourceKey: 'installed:pending:report' }
    const prepared = dispatch(f, 'monthly-scorecard', ['start'], request)
    const authored = await authoredDocuments(f, prepared, analytic, 'monthly')
    const stale = dispatch(f, 'monthly-scorecard', ['resume'], { apiVersion: 'q4-workflow/v1', permitted: true,
      id: request.id, expectedRevision: prepared.revisionId, sourceKey: 'installed:stale-author', actor: 'fixture-author',
      adoptedAt: '2026-10-16T16:07:00+08:00', authored: { ...authored, binding: { ...authored.binding, unexpected: 'changed' } } }, { exit: 1 })
    expect(stale.error).toBe('STALE_EVIDENCE')
    const pending = dispatch(f, 'monthly-scorecard', ['read', '--id', request.id])
    expect(pending.snapshot.phase).toBe('awaiting-authoring')
    expect(pending.resultRevisionId).toBe(prepared.revisionId)
    expect(pending.headRevisionId).toBe(prepared.revisionId)
    expect(pending.digest).toBe(prepared.digest)
    writeFileSync(complete.read.artifacts.monthly, 'Conflicting scratch publication; original saved draft must survive')
    const conflict = dispatch(f, 'monthly-scorecard', ['read', '--id', complete.request.id], undefined, { exit: 3 })
    expect(conflict).toMatchObject({ error: 'ARTIFACT_CONFLICT', outputStatus: 'failed', save: { verified: true } })
    const durable = api(f, { module: 'lib/q4-workflow/reporting/monthly/workflow.mjs', operation: 'readMonthlyScorecard',
      input: { id: complete.request.id } })
    expect(durable.review.state).toBe('accepted')
    expect(durable.snapshot.documents.monthly.markdown).toBe(complete.authored.monthly.markdown)
    retain('report-author-publication-failures', f, { complete, prepared, stale, pending, conflict, durable })
  } catch (error) { retainFailure('pending-monthly-read-bug', f, error); throw error }
  finally { f.cleanup() }
}, 305000)
