// The server reads the codebook at the I/O edge (injectable) for the queue and the answer handler.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { dataPaths } from '../../../../../lib/scorecard-ledger/paths.mjs'
import { openStore } from '../../lib/ledger/store.mjs'
import { startServer } from '../../lib/ui/server.mjs'
import { codebookOrNull } from '../../lib/metrics/codebook.mjs'

const codebook = codebookOrNull('| code | label | definition |\n|---|---|---|\n| env-gap | Environment gap | d |\n\nSigned: owner, 2026-11-20')
const escape = {
  id: 'defect:BCIN-61', lane: 'defect', date: '2026-11-05', project: 'BCIN', view: null, job: null, model: null,
  facts: { labels: [], escapeState: 'confirmed', missedAt: 'run', escapeFeature: 'BCIN-100', escapeLabelInJira: true },
  source: { kind: 'jira-search', ref: 'jira:BCIN-61', hash: 'sha256:x', readAt: '2026-11-17T00:00:00Z' },
}

describe('server: escape-code cards come from the loaded codebook', () => {
  let main, paths, server, base

  beforeAll(async () => {
    main = mkdtempSync(join(tmpdir(), 'hs-codebook-'))
    paths = dataPaths(main)
    const store = openStore(paths.store)
    store.appendRows([escape], '2026-11-17T00:00:00Z')
    store.close()
    server = await startServer({ paths, port: 0, asOf: () => '2026-11-17', loadCodebook: () => codebook, labelAllowed: () => false })
    base = `http://127.0.0.1:${server.port}`
  })
  afterAll(async () => { await server.close(); rmSync(main, { recursive: true, force: true }) })

  it('lists the card and records the answered code', async () => {
    const queue = await (await fetch(`${base}/api/queue`)).json()
    expect(queue.items.map((i) => i.id)).toEqual(['escape-code:defect:BCIN-61'])
    const res = await fetch(`${base}/api/corrections`, {
      method: 'POST', headers: { 'x-scorecard': '1', 'content-type': 'application/json' },
      body: JSON.stringify({ itemId: 'escape-code:defect:BCIN-61', answer: 'env-gap', reason: 'no env' }),
    })
    expect(res.status).toBe(200)
    expect(JSON.parse(readFileSync(paths.corrections, 'utf8').trim())).toMatchObject({ rowId: 'defect:BCIN-61', field: 'facts.escapeCode', to: 'env-gap' })
    expect((await (await fetch(`${base}/api/queue`)).json()).items).toEqual([])
  })
})
