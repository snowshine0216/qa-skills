import { test, expect } from 'vitest'
import { installation, sha } from './fixtures/installation.mjs'
import { prepareOriginal, adoptionRequest, adoptPublic, readPublicApi } from './fixtures/adoption.mjs'
import { sourceVariant } from './fixtures/variants.mjs'
import { retain, retainFailure } from './fixtures/retain.mjs'

test('known unresolved aging cannot disappear from an otherwise complete original summary', async () => {
  const physical = installation(), f = await sourceVariant(physical, 'unresolved')
  try {
    const original = await prepareOriginal(f), q = original.analytic.result.projection.quarters.Q3
    const markdown = original.original.detail.markdown.split('\n').map(line => {
      if (!line.startsWith('{')) return line
      const value = JSON.parse(line)
      if (value.analyticSeries) value.analyticSeries.quarters.Q3.issues[0].agingDays = null
      return JSON.stringify(value)
    }).join('\n')
    const authored = { ...original.original, detail: { ...original.original.detail, markdown, sha256: sha(markdown) } }
    const adopted = adoptPublic(f, original.skill, adoptionRequest(original.prepared, authored))
    const read = await readPublicApi(f, original.prepared.id)
    retain('unresolved-aging', f, { ...original, authored, adopted, read })
    expect(q.unresolved).toBe(1)
    expect(q.issues[0].agingDays).toBe(107 + 16 / 24)
    expect(adopted.commandReceipt.exit).toBe(1)
    expect(read.headRevisionId).toBe(original.prepared.revisionId)
  } catch (error) { retainFailure('unresolved-aging-failure', f, error); throw error }
  finally { physical.cleanup() }
}, 185000)
