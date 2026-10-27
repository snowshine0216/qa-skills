import { afterEach, expect, it } from 'vitest'
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { admitApplicationRecords, listRetainedRecords, readRetainedRecord } from '../../lib/dashboard/record-store.mjs'
import { startServer } from '../../lib/dashboard/server.mjs'
import { sha256 } from '../../lib/dashboard/source.mjs'

const cleanup = []
afterEach(async () => { for (const action of cleanup.splice(0)) await action() })
function writeSource(root, id, data) {
  const bytes = JSON.stringify(data)
  writeFileSync(join(root, `${id}.json`), bytes)
  return { id, type: 'item-snapshot', path: `${id}.json`, sha256: sha256(bytes) }
}
function item(outcome, observedAt) {
  return { id: 'jira:date-only', key: 'SYN-DATE', stream: 'rtt', kind: 'verification',
    title: 'Date-only retained verification', outcome, ...(observedAt === undefined ? {} : { observedAt }),
    eventTime: '2026-10-27T01:00:00Z', sourceRef: 'evidence/date-only.json', metadata: { issueId: 'date-only' } }
}

it('persists legal date-only observation as valid JSON and qualifies it against a known-clock competitor', async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'avm-date-only-')))
  cleanup.push(async () => rmSync(root, { recursive: true, force: true }))
  const dateOnly = writeSource(root, 'date-only', { schema: 'qa-progress-review-items/v1',
    sourceRef: 'date-only', observedDate: '2026-10-27', items: [item('ai-verify-pass')] })
  const known = writeSource(root, 'known', { schema: 'qa-progress-review-items/v1', sourceRef: 'known',
    observedAt: '2026-10-27T04:00:00Z', items: [item('ai-verify-blocked', '2026-10-27T04:00:00Z')] })
  const dbPath = join(root, 'metrics.sqlite')
  await admitApplicationRecords({ root, dbPath, sources: [dateOnly] })
  const single = readRetainedRecord({ dbPath, recordId: 'jira:date-only' })
  expect(single).toMatchObject({ rawValue: 'ai-verify-pass', selection: { state: 'single' },
    sourceRevisions: [{ item: { observedAt: null, metadata: { observedDate: '2026-10-27' } } }] })
  expect(listRetainedRecords({ dbPath })).toHaveLength(1)

  await admitApplicationRecords({ root, dbPath, sources: [dateOnly, known] })
  const ambiguous = readRetainedRecord({ dbPath, recordId: 'jira:date-only' })
  expect(ambiguous).toMatchObject({ rawValue: null, selection: { state: 'ambiguous' },
    eligibility: { code: 'SOURCE_ORDER_AMBIGUOUS' }, sourceRevisions: [{}, {}] })
  expect(listRetainedRecords({ dbPath })).toEqual([ambiguous])

  const running = await startServer({ root, appDbPath: dbPath, port: 0 })
  cleanup.unshift(async () => new Promise(resolve => running.server.close(resolve)))
  expect(await (await fetch(`${running.url}/api/records/jira%3Adate-only`)).json()).toEqual(ambiguous)
  expect((await (await fetch(`${running.url}/api/records`)).json()).records).toEqual([ambiguous])
})
