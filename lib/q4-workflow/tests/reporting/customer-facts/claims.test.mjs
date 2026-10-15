import { test, expect } from 'vitest'
import { installation, sha } from './fixtures/installation.mjs'
import { prepareOriginal, adoptionRequest, adoptPublic, readPublicApi } from './fixtures/adoption.mjs'
import { compactPair } from './fixtures/complete.mjs'
import { retain, retainFailure } from './fixtures/retain.mjs'

test('a wrong proxy on the compact main link line is rejected', async () => {
  const f = installation()
  try {
    const original = await prepareOriginal(f), compact = compactPair(original)
    const markdown = compact.weekly.markdown.replace('customer-resolution proxy): see', 'customer-resolution proxy): 31 days; see')
    const authored = { ...compact, weekly: { ...compact.weekly, markdown, sha256: sha(markdown) } }
    const adopted = adoptPublic(f, original.skill, adoptionRequest(original.prepared, authored))
    const read = await readPublicApi(f, original.prepared.id)
    retain('wrong-proxy-main-link', f, { ...original, authored, adopted, read })
    expect(adopted.commandReceipt.exit).toBe(1)
    expect(read.headRevisionId).toBe(original.prepared.revisionId)
  } catch (error) { retainFailure('wrong-proxy-main-link-failure', f, error); throw error }
  finally { f.cleanup() }
}, 185000)
