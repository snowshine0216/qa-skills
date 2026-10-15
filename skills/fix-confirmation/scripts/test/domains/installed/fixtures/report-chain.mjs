import { readFileSync } from 'node:fs'
import { dispatch } from './processes.mjs'
import { sha } from './installation.mjs'
import { monthlyReviewLedger } from './resources-chain.mjs'
import { asOf } from './analytic-chain.mjs'
import { analyticFactBlock } from './analytic-facts.mjs'

export async function authoredDocuments(f, prepared, analytic, kind) {
  const { censusRows, sourceLinks, sourceRows } = await f.module('lib/q4-workflow/reporting/shared/detail.mjs')
  const projection = prepared.snapshot.projection
  const analytical = analyticFactBlock(analytic)
  const tokens = { ANALYTICS: analytical, CENSUS: censusRows(projection).join('\n'),
    LINKS: sourceLinks(projection).join('\n\n'), SOURCES: sourceRows(projection).join('\n'),
    MONTHLY_FACTS: projection.monthly?.factRows.join('\n') ?? '', BOUND_FACTS: projection.monthly?.boundFacts.join('\n') ?? '' }
  const render = name => Object.entries(tokens).reduce((text, [key, value]) => text.replaceAll('{{'+key+'}}', value),
    readFileSync(new URL('./documents/'+name+'.md', import.meta.url), 'utf8'))
  const detail = render('detail') + (kind === 'monthly' ? '\n\n'+tokens.MONTHLY_FACTS+'\n\n'+tokens.BOUND_FACTS : '')
  const document = markdown => ({ markdown, sha256: sha(markdown) })
  return { binding: prepared.snapshot.authoringBinding, [kind]: document(render(kind)), detail: document(detail),
    selectedResults: [], claims: [], origin: { kind: 'supplied', actor: 'fixture-author',
      actualAt: '2026-10-16T16:06:00+08:00', provenance: 'Controlled supplied Markdown prose plus deterministic verified owning fact/census/source/monthly inserts; no actual model dispatch or human review' } }
}
export async function reportChain(f, inventory, analytic, kind, sourceRefs = []) {
  const skill = kind === 'weekly' ? 'weekly-alignment' : 'monthly-scorecard', id = kind+'-installed'
  const request = { apiVersion: 'q4-workflow/v1', permitted: true, id, expectedRevision: null,
    sourceKey: 'installed:'+kind+':start', actor: 'fixture-steward', preparedAt: '2026-10-16T16:05:00+08:00', asOf,
    [kind === 'weekly' ? 'weekStart' : 'monthStart']: kind === 'weekly' ? '2026-10-12T00:00:00+08:00' : '2026-10-01T00:00:00+08:00',
    inventoryRef: inventory.inventoryRef, sourceRefs: [analytic.producerRef, ...sourceRefs] }
  const prepared = dispatch(f, skill, ['start'], request)
  const authored = await authoredDocuments(f, prepared, analytic, kind)
  const adopted = dispatch(f, skill, ['resume'], { apiVersion: 'q4-workflow/v1', permitted: true,
    id, expectedRevision: prepared.revisionId, sourceKey: 'installed:'+kind+':adopt', actor: 'fixture-author',
    adoptedAt: '2026-10-16T16:07:00+08:00', authored })
  const reviewed = dispatch(f, skill, ['review'], { id, expectedRevision: adopted.headRevisionId,
    revisionId: adopted.resultRevisionId, digest: adopted.digest, sourceKey: 'installed:'+kind+':review',
    reviewer: 'synthetic-reviewer', action: 'accept', reviewedAt: '2026-10-16T16:10:00+08:00', binding: adopted.binding,
    ...(kind === 'monthly' ? { reviewResources: monthlyReviewLedger() } : {}) })
  const read = dispatch(f, skill, ['read', '--id', id])
  return { request, prepared, authored, adopted, reviewed, read }
}
