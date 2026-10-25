import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { request, space } from './fixtures/space.mjs'
const queries = ['labels in (ai-verify-pass, ai-fix-confirmation) ORDER BY created ASC',
  'labels = ai-verify-failed ORDER BY created ASC', 'labels = ai-verify-blocked ORDER BY created ASC']
const sources = ['ai-verify-pass', 'ai-verify-failed', 'ai-verify-blocked'].map(sourceId => ({ sourceId }))
test('complete empty RTT is zero while held and unconfigured streams are explicitly unavailable', async () => {
  const s = space()
  try {
    const result = await s.cli(request({ sources }), { schema: 'qa-progress-source-package/v1',
      search: queries.map(jql => ({ jql, pages: [{ token: null, response: { issues: [] } }] })) })
    const report = JSON.parse(readFileSync(result.paths.reportPath))
    expect(report.streams[0]).toMatchObject({ state: 'complete', handled: 0, succeeded: 0, failed: 0, blocked: 0 })
    expect(report.sources).toContainEqual(expect.objectContaining({ id: 'fix-outcomes', state: 'unavailable' }))
    expect(report.gaps).toContainEqual(expect.objectContaining({ code: 'source-contract-unavailable', sourceId: 'rca-stages' }))
    expect(report.sources).toContainEqual(expect.objectContaining({ id: 'qa-plans', state: 'unavailable' }))
  } finally { s.cleanup() }
})
test('failed and partial source reads stay visible and never turn into zero RTT totals', async () => {
  const s = space()
  try {
    const result = await s.cli(request({ sources }), { schema: 'qa-progress-source-package/v1', search: [
      { jql: queries[0], pages: [{ token: null, error: { status: 403 } }] },
      { jql: queries[1], pages: [{ token: null, response: { issues: [], nextPageToken: 'second' } }, { token: 'second', error: { status: 503 } }] },
      { jql: queries[2], pages: [{ token: null, response: { issues: [] } }] },
    ] })
    const report = JSON.parse(readFileSync(result.paths.reportPath))
    expect(report.sources).toContainEqual(expect.objectContaining({ id: 'ai-verify-pass', state: 'denied' }))
    expect(report.sources).toContainEqual(expect.objectContaining({ id: 'ai-verify-failed', state: 'partial' }))
    expect(report.streams[0]).toMatchObject({ state: 'partial', handled: null, succeeded: null, failed: null })
  } finally { s.cleanup() }
})
