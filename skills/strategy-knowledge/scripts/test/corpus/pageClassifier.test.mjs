import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { classifyPage } from '../../lib/corpus/pageClassifier.mjs'

const testDir = dirname(fileURLToPath(import.meta.url))
const fixtures = JSON.parse(readFileSync(join(testDir, '../fixtures/corpus/labeled-pages.json'), 'utf8'))

describe('page classification', () => {
  it.each(fixtures)('classifies $name as $expected', fixture => {
    expect(classifyPage({
      page: { page_id: fixture.name, title: fixture.title, status: 'mirrored', attachments: [] },
      body: fixture.body,
      ingestRecords: fixture.ingests,
    })).toMatchObject({ class: fixture.expected, evidence: expect.any(Array) })
  })

  it('accounts for release folders, excluded pages, supporting files, and unknown content', () => {
    expect(classifyPage({ page: { title: '26.08', status: 'mirrored', attachments: [] }, body: '' }).class)
      .toBe('release-folder')
    expect(classifyPage({ page: { title: 'Secret', status: 'excluded', attachments: [] }, body: '' }).class)
      .toBe('excluded')
    expect(classifyPage({
      page: { title: 'BCIN-2 assets', status: 'mirrored', attachments: [{}] },
      body: 'Design references', ingestRecords: [{ kind: 'image', status: 'unsupported' }],
    }).class).toBe('feature-supporting-material')
    expect(classifyPage({
      page: { title: 'BCIN-3 notes', status: 'mirrored', attachments: [] },
      body: 'A sufficiently long narrative that is neither a plan nor a summary and therefore needs explicit review before use.',
    }).class).toBe('unclassified')
  })
})
