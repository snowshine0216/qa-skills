import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { afterEach, describe, expect, it } from 'vitest'
import { createDraftPromotion } from '../lib/draftPromotion.mjs'

const roots = []; const digest = value => `sha256:${createHash('sha256').update(value).digest('hex')}`
afterEach(() => roots.splice(0).forEach(path => rmSync(path, { recursive: true, force: true })))
describe('draft promotion', () => it('changes only the draft frontmatter status and records both byte digests', async () => {
  const root = mkdtempSync(join(tmpdir(), 'promotion-')); roots.push(root); const path = join(root, 'article.md'); const before = '---\ntitle: Example\nstatus: draft\n---\nBody\n'; writeFileSync(path, before)
  const promotion = createDraftPromotion({ roots: { knowledgeRoot: root }, artifactReader: { inventoryPreview: async () => ({ artifact_id: 'draft:one', title: 'Example', path: 'article.md', status: 'draft', digest: digest(before), version: 1 }) }, reservations: { run: async (_id, _input, operation) => operation({ record: {}, replay: false, save: async () => {} }) }, journal: { append: async event => ({ ...event, event_id: 'promoted-1' }) } })
  const result = await promotion.promote('draft:one', { request_id: 'r-1', comment: 'Ready to publish.', actor: 'qa', expected_digest: digest(before), expected_version: 1 })
  expect(readFileSync(path, 'utf8')).toBe(before.replace('status: draft', 'status: published'))
  expect(result).toMatchObject({ status: 'published', reviewed_digest: digest(before), resulting_digest: digest(readFileSync(path)) })
}))
