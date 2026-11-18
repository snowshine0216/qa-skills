// What qa-wdio-author `record-pr` writes is what the scorecard's author reader reads (SPEC-unit-details
// §2.5, test review 2026-11-18): the backfilled PRs (25313, 25357, 25162) must reach the ledger.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { recordPr } from '../../../../../qa-wdio-author/scripts/lib/pr/recordPr.mjs'
import { buildAuthorRow } from '../../../lib/readers/skills/author.mjs'

describe('record-pr → buildAuthorRow', () => {
  let root, runDir
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'hs-record-pr-'))
    runDir = join(root, 'output', 'qa-wdio-author', 'BCIN-152', 'runs', '20261021T012244Z-976894ef')
    mkdirSync(runDir, { recursive: true })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ status: 'blocked', pr_url: null, created_at: '2026-10-21T01:22:44Z', stages: { pr: { status: 'pending' } } }))
  })
  afterEach(() => rmSync(root, { recursive: true, force: true }))

  it('the recorded PR becomes the row id, repo and PR number', async () => {
    const url = 'https://github.com/mstr-kiai/web-dossier/pull/25313'
    expect((await recordPr({ argv: ['BCIN-152', '--run', '20261021T012244Z-976894ef', '--url', url], mainRoot: root })).exitCode).toBe(0)
    const read = (name) => JSON.parse(readFileSync(join(runDir, name), 'utf8'))
    const { row } = buildAuthorRow({
      key: 'BCIN-152', runId: '20261021T012244Z-976894ef', task: read('task.json'), run: null, pr: read('pr.json'), contract: null,
      authorReceipt: null, analyzeReceipt: null, ref: 'qa-wdio-author/BCIN-152/runs/20261021T012244Z-976894ef/task.json', hash: null,
    }, { readAt: '2026-11-18T00:00:00Z', cutoff: '2026-10-01' })
    expect(row).toMatchObject({ id: 'author-pr:mstr-kiai/web-dossier#25313', facts: { repo: 'mstr-kiai/web-dossier', prNumber: 25313, pr: 'mstr-kiai/web-dossier#25313' } })
  })
})
