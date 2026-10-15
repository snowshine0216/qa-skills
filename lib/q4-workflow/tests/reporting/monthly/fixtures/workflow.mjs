import { readFileSync } from 'node:fs'
import { setup } from '../../weekly/fixtures/accepted-preview.mjs'
import { digestBytes } from '../../../../evidence/codec.mjs'
import { readMonthlyScorecard, runMonthlyScorecard, continueMonthlyScorecard } from '../../../../reporting/monthly/workflow.mjs'

export const request = inventoryRef => ({ apiVersion: 'q4-workflow/v1', permitted: true,
  id: 'monthly-fixture', expectedRevision: null, sourceKey: 'fixture:monthly:prepare', actor: 'fixture-steward',
  preparedAt: '2026-10-16T16:05:00+08:00', asOf: '2026-10-16T16:00:00+08:00',
  monthStart: '2026-10-01T00:00:00+08:00', inventoryRef, sourceRefs: [] })
export const reviewRequest = (draft, extra = {}) => ({ apiVersion: 'q4-workflow/v1', id: draft.id,
  expectedRevision: draft.headRevisionId, revisionId: draft.resultRevisionId, digest: draft.digest,
  sourceKey: 'fixture:monthly:review', reviewer: 'fixture-steward', action: 'accept',
  reviewedAt: '2026-10-16T16:10:00+08:00', binding: draft.binding, ...extra })
export function supplied(checkpoint) {
  const render = name => readFileSync(new URL(name, import.meta.url), 'utf8')
    .replaceAll('{{FACTS}}', checkpoint.snapshot.projection.monthly.factRows.join('\n'))
    .replaceAll('{{BOUND_FACTS}}', checkpoint.snapshot.projection.monthly.boundFacts.join('\n'))
    .replaceAll('{{CENSUS}}', checkpoint.manifest.requests[0].dispatch.args.task.match(/FACT_CENSUS\n([\s\S]*?)\nEND_CENSUS/)[1])
    .replaceAll('{{LINKS}}', checkpoint.snapshot.projection.bindings.map(ref => `q4:${ref.id}@${ref.revisionId}#${ref.digest}`).join('\n'))
    .replaceAll('{{SOURCES}}', checkpoint.snapshot.projection.monthly.sourceRows.join('\n'))
  const document = markdown => ({ markdown, sha256: digestBytes(markdown) })
  return { binding: checkpoint.snapshot.authoringBinding, monthly: document(render('accepted-monthly.md')),
    detail: document(render('accepted-detail.md')), selectedResults: [], claims: [],
    origin: { kind: 'supplied', actor: 'fixture-author', actualAt: '2026-10-16T16:06:00+08:00',
      provenance: 'Explicit complete authored monthly fixture, no actual model dispatch' } }
}
export async function fixture() {
  const f = await setup()
  const prepared = await runMonthlyScorecard(request(f.inventoryRef), { store: f.store })
  if (prepared.exitCode !== 0) throw new Error(JSON.stringify(prepared))
  return { ...f, prepared }
}
export async function draftFixture() {
  const f = await fixture(), authored = supplied(f.prepared)
  const adoption = { apiVersion: 'q4-workflow/v1', permitted: true, id: f.prepared.id,
    expectedRevision: f.prepared.revisionId, sourceKey: 'fixture:monthly:adopt', actor: 'fixture-steward',
    adoptedAt: '2026-10-16T16:07:00+08:00', authored }
  const draft = await continueMonthlyScorecard(adoption, { store: f.store })
  return { ...f, authored, adoption, draft, read: () => readMonthlyScorecard({ id: draft.id }, { store: f.store }) }
}
