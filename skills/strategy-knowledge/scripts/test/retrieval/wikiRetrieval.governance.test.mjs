import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { retrieve } from '../../lib/retrieval/wikiRetrieval.mjs'

let root
afterEach(() => root && rmSync(root, { recursive: true, force: true }))

const article = (title, status, availableAt) => `---\ntitle: ${title}\ntype: domain\ntags: [snapshot]\nstatus: ${status}\navailable_at: ${availableAt}\n---\nSnapshot coverage`

describe('production retrieval governance', () => {
  it('excludes staging, draft, deprecated, and future articles while allowing reviewed history', async () => {
    root = mkdtempSync(join(tmpdir(), 'retrieval-governance-'))
    mkdirSync(join(root, 'domain'))
    writeFileSync(join(root, 'domain/reviewed.md'), article('Reviewed', 'reviewed', '2026-07-01T00:00:00Z'))
    writeFileSync(join(root, 'domain/staging.md'), article('Staging', 'staging', '2026-07-01T00:00:00Z'))
    writeFileSync(join(root, 'domain/draft.md'), article('Draft', 'draft', '2026-07-01T00:00:00Z'))
    writeFileSync(join(root, 'domain/future.md'), article('Future', 'reviewed', '2026-09-01T00:00:00Z'))

    const result = await retrieve(root, 'snapshot', {
      productionOnly: true, asOf: '2026-08-03T00:00:00Z', limit: 10,
    })

    expect(result.articles.map(row => row.slug)).toEqual(['reviewed'])
  })
})
