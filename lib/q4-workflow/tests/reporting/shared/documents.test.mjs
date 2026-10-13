import { test, expect } from 'vitest'
import { digestBytes } from '../../../evidence/codec.mjs'
import { runWeeklyAlignment, continueWeeklyAlignment } from '../../../reporting/weekly/workflow.mjs'
import { setup, request } from '../weekly/fixtures/accepted-preview.mjs'
import { authored } from './fixtures/source-bundle.mjs'

const changedText = (bundle, transform) => {
  const markdown = transform(bundle.weekly.markdown)
  return { ...bundle, weekly: { markdown, sha256: digestBytes(markdown) } }
}
test.each([
  ['missing census member', b => changedText(b, text => text.replace(/^\| unit-customer.*\n/m, '')), 'INVALID_DOCUMENT_CENSUS'],
  ['wrong source bytes', b => changedText(b, text => text.replace(/q4:goals-fixture@[^)]+/, 'q4:wrong-source')), 'INVALID_DOCUMENT_BINDINGS'],
  ['wrong source owner', b => changedText(b, text => text.replace('fixture-source-owner', 'invented-owner')), 'INVALID_DOCUMENT_BINDINGS'],
  ['unsupported prose claim', b => changedText(b, text => text + '\nAll goals achieved. Customer recovery confirmed.\n'), 'INVALID_REPORT_CLAIM'],
  ['unreviewed result selection', b => ({ ...b, selectedResults: [{ id: 'shared-work', revisionId: 'r1', digest: 'a'.repeat(64) }] }), 'INVALID_SELECTED_RESULT'],
  ['unsupported declared attainment', b => ({ ...b, claims: [{ kind: 'attainment', declaration: true }] }), 'INVALID_REPORT_CLAIM'],
  ['explicit unsupported saving ratio', b => changedText(b, text => text + '\n100% attainment.\n'), 'INVALID_REPORT_CLAIM'],
  ['empty risk section', b => changedText(b, text => text.replace(/## Risks\n[\s\S]*?## Reviewed evidence/, '## Risks\n\n## Reviewed evidence')), 'INVALID_DOCUMENT_SECTIONS'],
  ['missing detail', b => ({ ...b, detail: null }), 'INVALID_DOCUMENT'],
  ['wrong output digest', b => ({ ...b, weekly: { ...b.weekly, sha256: 'a'.repeat(64) } }), 'INVALID_DOCUMENT_DIGEST'],
  ['generic stub', b => ({ ...b, weekly: { markdown: '# Stub\n', sha256: digestBytes('# Stub\n') } }), 'INVALID_DOCUMENT'],
])('authored %s is rejected with the saved request still pending', async (_, change, error) => {
  const f = await setup()
  try {
    const checkpoint = await runWeeklyAlignment(request(f.inventoryRef), { store: f.store })
    const result = await continueWeeklyAlignment({ apiVersion: 'q4-workflow/v1', permitted: true, id: checkpoint.id,
      expectedRevision: checkpoint.revisionId, sourceKey: 'fixture:adopt', actor: 'fixture-steward',
      adoptedAt: '2026-10-16T16:07:00+08:00', authored: change(authored(checkpoint)) }, { store: f.store })
    expect(result).toMatchObject({ exitCode: 1, error, save: { verified: false } })
    expect((await f.store.read(checkpoint.id)).revisionId).toBe(checkpoint.revisionId)
  } finally { f.cleanup() }
})
