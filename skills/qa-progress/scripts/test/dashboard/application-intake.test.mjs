import { expect, it } from 'vitest'
import { existsSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { appendIntake, rebuildDashboard } from '../../lib/dashboard/registry.mjs'
import { applicationPaths, correctRetainedRecord, readRetainedRecord } from '../../lib/dashboard/record-store.mjs'
import { sha256 } from '../../lib/dashboard/source.mjs'

it('intake retains admitted records outside the disposable review index', async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'avm-application-intake-')))
  const source = { schema: 'qa-progress-review-items/v1', sourceRef: 'retained/source.json',
    observedAt: '2026-10-27T03:00:00Z', items: [{ id: 'jira:2001', key: 'SYN-2001', stream: 'rtt',
      kind: 'verification', outcome: 'ai-verify-failed', eventTime: '2026-10-27T01:00:00Z',
      sourceRef: 'evidence/SYN-2001.json', metadata: { issueId: '2001' } }] }
  const bytes = JSON.stringify(source)
  writeFileSync(join(root, 'source.json'), bytes)
  try {
    const result = await appendIntake({ root, sources: [
      { id: 'retained-verification', type: 'item-snapshot', path: 'source.json', sha256: sha256(bytes) },
    ] })
    const appDbPath = applicationPaths(root).dbPath
    expect(readRetainedRecord({ dbPath: appDbPath, recordId: 'jira:2001' })).toMatchObject({
      effectiveValue: 'ai-verify-failed', evidence: { sourceId: 'retained-verification' },
    })

    rmSync(result.dbPath)
    expect(readRetainedRecord({ dbPath: appDbPath, recordId: 'jira:2001' })).toMatchObject({
      effectiveValue: 'ai-verify-failed', revision: 1,
    })
  } finally { rmSync(root, { recursive: true, force: true }) }
})

function sourceFixture(root) {
  const data = { schema: 'qa-progress-review-items/v1', sourceRef: 'retained/source.json',
    observedAt: '2026-10-27T03:00:00Z', items: [{ id: 'jira:2002', key: 'SYN-2002', stream: 'rtt',
      kind: 'verification', title: 'Separate database boundary', outcome: 'ai-verify-failed',
      eventTime: '2026-10-27T01:00:00Z', sourceRef: 'evidence/SYN-2002.json', metadata: { issueId: '2002' } }] }
  const bytes = JSON.stringify(data)
  writeFileSync(join(root, 'source-2002.json'), bytes)
  return [{ id: 'retained-2002', type: 'item-snapshot', path: 'source-2002.json', sha256: sha256(bytes) }]
}

it('rejects canonical review/application path aliases before writing intake state', async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'avm-database-alias-')))
  const same = join(root, 'same.sqlite')
  try {
    await expect(appendIntake({ root, sources: sourceFixture(root), dbPath: join(root, 'nested', '..', 'same.sqlite'),
      appDbPath: same })).rejects.toThrow('DATABASE_PATH_CONFLICT')
    expect(existsSync(same)).toBe(false)
    expect(existsSync(join(root, 'output/qa-progress/dashboard/intake.json'))).toBe(false)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

it('refuses to rebuild over a recognized application database and preserves its acknowledged save', async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'avm-rebuild-guard-')))
  try {
    const intake = await appendIntake({ root, sources: sourceFixture(root) })
    const saved = correctRetainedRecord({ dbPath: intake.appDbPath, recordId: 'jira:2002', expectedRevision: 1,
      mutationId: 'guarded-save', value: 'ai-verify-pass', reason: 'Must survive rejected rebuild.' })
    await expect(rebuildDashboard({ root, dbPath: intake.appDbPath, registryPath: intake.registryPath }))
      .rejects.toThrow('APPLICATION_DB_AS_REVIEW_INDEX')
    expect(readRetainedRecord({ dbPath: intake.appDbPath, recordId: 'jira:2002' })).toEqual(saved)

    const rebuilt = await rebuildDashboard({ root, dbPath: intake.dbPath, registryPath: intake.registryPath })
    expect(rebuilt.accepted).toBe(1)
    expect(readRetainedRecord({ dbPath: intake.appDbPath, recordId: 'jira:2002' })).toEqual(saved)
  } finally { rmSync(root, { recursive: true, force: true }) }
})
