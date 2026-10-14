import { test, expect } from 'vitest'
import { installation, sha } from './fixtures/installation.mjs'
import { prepareOriginal, adoptionRequest, adoptPublic, invokePublic } from './fixtures/adoption.mjs'
import { legacyInlinePair } from './fixtures/complete.mjs'
import { retain, retainFailure } from './fixtures/retain.mjs'

test.each(['decimal count', 'decimal pair', 'repeated count', 'repeated pair', 'inline decimal pair'])('%s rejects false scalar continuations before append', async mode => {
  const f = installation()
  try {
    const original = await prepareOriginal(f), supplied = mode === 'inline decimal pair' ? legacyInlinePair(original) : original.original
    const change = text => mode === 'decimal count' ? text.replace('Q3 known eligible:1', 'Q3 known eligible:1.5') :
      mode === 'decimal pair' ? text.replace('Q3 median/p75:62/62', 'Q3 median/p75:62/62.5') :
        mode === 'repeated count' ? text.replace('Q3 known eligible:1', 'Q3 known eligible:1; Q3 known eligible:2') :
          mode === 'repeated pair' ? text.replace('Q3 median/p75:62/62', 'Q3 median/p75:62/62; Q3 median/p75:31/31') :
            text.replace('median/p75=62/62;', 'median/p75=62/62.5;')
    const markdown = change(supplied.detail.markdown)
    const authored = { ...supplied, detail: { ...supplied.detail, markdown, sha256: sha(markdown) } }
    const adopted = adoptPublic(f, original.skill, adoptionRequest(original.prepared, authored))
    const read = invokePublic(f, original.skill, ['read', '--id', original.prepared.id], {})
    retain('scalar-'+mode, f, { ...original, supplied, authored, adopted, read })
    expect(original.analytic.result.projection.quarters.Q3).toMatchObject({ eligible: 1, median: 62, p75: 62 })
    expect(adopted.commandReceipt.exit).toBe(1)
    expect(adopted.save).toMatchObject({ status: 'not-saved', verified: false })
    expect(read.commandReceipt.exit).toBe(0)
    expect(read.resultRevisionId).toBe(original.prepared.revisionId)
    expect(read.snapshot.phase).toBe('awaiting-authoring')
  } catch (error) { retainFailure('scalar-'+mode+'-failure', f, error); throw error }
  finally { f.cleanup() }
}, 185000)
