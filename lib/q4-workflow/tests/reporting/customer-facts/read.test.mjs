import { test, expect } from 'vitest'
import { installation, sha } from './fixtures/installation.mjs'
import { analyticFactBlock } from './fixtures/analytic-facts.mjs'
import { prepareOriginal, adoptionRequest, adoptPublic, invokePublic, readPublicApi } from './fixtures/adoption.mjs'
import { retain, retainFailure } from './fixtures/retain.mjs'

// Nine public children at 20s each plus installed-package-copy headroom.
test('original public omitted customer facts are rejected without appending a draft', async () => {
  const f = installation()
  try {
    const original = await prepareOriginal(f), block = analyticFactBlock(original.analytic)
    const omit = document => {
      const markdown = document.markdown.replace(block, '')
      return { ...document, markdown, sha256: sha(markdown) }
    }
    const omitted = { ...original.original, weekly: omit(original.original.weekly), detail: omit(original.original.detail),
      origin: { ...original.original.origin,
        provenance: 'Adversarial supplied-prose consumer probe intentionally omits known analytical facts; no model/human proof' } }
    const request = adoptionRequest(original.prepared, omitted), adopted = adoptPublic(f, original.skill, request)
    const pendingCliRead = invokePublic(f, original.skill, ['read', '--id', original.prepared.id], {})
    const read = await readPublicApi(f, original.prepared.id)
    retain('original-omission', f, { ...original, omitted, request, adopted, read, pendingCliRead,
      pendingReadGap: pendingCliRead.exitCode === 0 ? null : 'Unexpected current pending CLI publication failure' })
    expect(adopted.commandReceipt.exit).toBe(1)
    expect(adopted).toMatchObject({ exitCode: 1, status: 'rejected', save: { status: 'not-saved', verified: false } })
    expect(read.headRevisionId).toBe(original.prepared.revisionId)
    expect(read.exitCode).toBe(0)
    expect(read.snapshot.phase).toBe('awaiting-authoring')
    expect(pendingCliRead.commandReceipt.exit).toBe(0)
    expect(pendingCliRead.resultRevisionId).toBe(original.prepared.revisionId)
  } catch (error) { retainFailure('original-omission-failure', f, error); throw error }
  finally { f.cleanup() }
}, 185000)
