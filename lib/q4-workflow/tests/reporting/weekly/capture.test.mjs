import { test, expect } from 'vitest'
import { mkdirSync, readFileSync, readdirSync, copyFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { digestBytes } from '../../../evidence/codec.mjs'
import { assertNoLinks } from '../../../evidence/safety.mjs'
import { runWeeklyAlignment, continueWeeklyAlignment, reviewWeeklyAlignment, readWeeklyAlignment } from '../../../reporting/weekly/workflow.mjs'
import { fullFixture } from '../shared/fixtures/full-inventory.mjs'
import { fullAuthoring } from '../shared/fixtures/full-authoring.mjs'
import { reviewRequest } from '../shared/fixtures/draft.mjs'
import { request } from './fixtures/accepted-preview.mjs'

function retain(fixture, values) {
  const root = assertNoLinks(resolve(process.env.Q4_WEEKLY_EVIDENCE_ROOT ?? join(fixture.root, 'captures'), `capture-${Date.now()}`))
  mkdirSync(join(root, 'records'), { recursive: true })
  const json = (name, value) => writeFileSync(join(root, name), JSON.stringify(value, null, 2) + '\n')
  Object.entries(values).forEach(([name, value]) => json(name + '.json', value))
  readdirSync(fixture.root).filter(name => name.endsWith('.json')).forEach(name =>
    copyFileSync(join(fixture.root, name), join(root, 'records', name)))
  writeFileSync(join(root, 'weekly.md'), values.draft.documents.weekly.markdown)
  writeFileSync(join(root, 'detail.md'), values.draft.documents.detail.markdown)
  const paths = [...Object.keys(values).map(name => name + '.json'), 'weekly.md', 'detail.md',
    ...readdirSync(join(root, 'records')).map(name => 'records/' + name)]
  json('receipts.json', { synthetic: true, operationalProof: false, capturedAt: new Date().toISOString(),
    sourceKey: values.request.sourceKey, sourceRefs: values.request.sourceRefs, inventoryRef: values.request.inventoryRef,
    rows: paths.map(path => ({ path, sha256: digestBytes(readFileSync(join(root, path))) })) })
  return root
}

test('current public walkthrough retains actual sanitized inputs, source bytes, supplied authoring, draft/review/reload and paired readable files', async () => {
  const f = await fullFixture()
  try {
    const input = { ...request(f.inventoryRef), sourceRefs: f.sourceRefs }
    const checkpoint = await runWeeklyAlignment(input, { store: f.store })
    const supplied = await fullAuthoring(checkpoint, f.store)
    const resume = { apiVersion: 'q4-workflow/v1', permitted: true, id: checkpoint.id, expectedRevision: checkpoint.revisionId,
      sourceKey: 'fixture:captured:adopt', actor: 'fixture-author', adoptedAt: '2026-10-16T16:07:00+08:00', authored: supplied }
    const draft = await continueWeeklyAlignment(resume, { store: f.store })
    expect(draft.exitCode).toBe(0)
    expect(draft.documents.weekly.markdown).toContain('[Outcome and Evidence Record](detail.md)')
    const review = reviewRequest(draft), accepted = await reviewWeeklyAlignment(review, { store: f.store })
    expect(accepted.review.state).toBe('accepted')
    const reloaded = await readWeeklyAlignment({ id: draft.id }, { store: f.store })
    const root = retain(f, { request: input, checkpoint, supplied, resume, draft, review, accepted, reloaded })
    const receipts = JSON.parse(readFileSync(join(root, 'receipts.json'), 'utf8'))
    expect(receipts.rows.every(row => digestBytes(readFileSync(join(root, row.path))) === row.sha256)).toBe(true)
    expect(reloaded.snapshot.communication.send.state).toBe('unknown')
  } finally { f.cleanup() }
})
