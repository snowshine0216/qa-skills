import { test, expect } from 'vitest'
import { installation, sha } from './fixtures/installation.mjs'
import { prepareOriginal, adoptionRequest, adoptPublic, readPublicApi } from './fixtures/adoption.mjs'
import { declaredVariant, sourceVariant } from './fixtures/variants.mjs'
import { retain, retainFailure } from './fixtures/retain.mjs'

test.each(['source version', 'metric review', 'typed counts', 'forged metadata'])('%s is verified against the selected owning source', async mode => {
  const f = installation()
  try {
    const original = await declaredVariant(f, mode), request = adoptionRequest(original.prepared, original.original)
    const adopted = adoptPublic(f, original.skill, request), read = await readPublicApi(f, original.prepared.id)
    retain(mode, f, { ...original, request, adopted, read })
    expect(adopted.commandReceipt.exit).toBe(mode === 'forged metadata' ? 0 : 1)
    expect(read.snapshot.phase).toBe(mode === 'forged metadata' ? 'draft' : 'awaiting-authoring')
    if (mode === 'forged metadata') expect(read.documents.detail.markdown).toContain('customer-resolution proxy): 62 days')
    else expect(read.headRevisionId).toBe(original.prepared.revisionId)
  } catch (error) { retainFailure(mode+'-failure', f, error); throw error }
  finally { f.cleanup() }
}, 185000)

test.each(['baseline', 'one-day', 'empty', 'partial', 'missing'])('%s histories keep the owning population and missingness', async mode => {
  const physical = installation(), f = await sourceVariant(physical, mode)
  try {
    const original = await prepareOriginal(f), q = original.analytic.result.projection.quarters.Q3
    const adopted = adoptPublic(f, original.skill, adoptionRequest(original.prepared, original.original))
    retain('history-'+mode, f, { ...original, adopted })
    expect(adopted.commandReceipt.exit).toBe(0)
    expect(q.eligible).toBe(mode === 'empty' ? 0 : 1)
    expect(q.median).toBe(mode === 'baseline' ? 62 : mode === 'one-day' ? 61 : null)
    expect(q.sample).toBe(['baseline', 'one-day'].includes(mode) ? 1 : 0)
    expect(original.analytic.legacy.summary.medianDays).toBe(mode === 'empty' || mode === 'missing' ? null : mode === 'one-day' ? 30 : 31)
    expect(original.analytic.result.projection.comparison.status).toBe('withheld')
    expect(adopted.snapshot.documents.detail.markdown).toBe(original.original.detail.markdown)
  } catch (error) { retainFailure('history-'+mode+'-failure', f, error); throw error }
  finally { physical.cleanup() }
}, 185000)

test.each(['wrong proxy', 'stale proxy', 'source cutoff'])('%s claims cannot be laundered by retained correct JSON', async mode => {
  const physical = installation(), f = await sourceVariant(physical, mode === 'stale proxy' ? 'one-day' : 'baseline')
  try {
    const original = await prepareOriginal(f)
    const alter = document => {
      const markdown = mode === 'source cutoff' ? document.markdown.replace('Q3 cutoff:2026-10-16', 'Q3 cutoff:2026-10-17') :
        document.markdown.replace(/(customer-resolution proxy\): )\d+ days/, '$1'+(mode === 'wrong proxy' ? 31 : 62)+' days')
      return { ...document, markdown, sha256: sha(markdown) }
    }
    const authored = { ...original.original, detail: alter(original.original.detail) }
    const adopted = adoptPublic(f, original.skill, adoptionRequest(original.prepared, authored))
    const read = await readPublicApi(f, original.prepared.id)
    retain(mode, f, { ...original, authored, adopted, read })
    expect(adopted.commandReceipt.exit).toBe(1)
    expect(read.headRevisionId).toBe(original.prepared.revisionId)
  } catch (error) { retainFailure(mode+'-failure', f, error); throw error }
  finally { physical.cleanup() }
}, 185000)
