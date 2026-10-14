import { test, expect } from 'vitest'
import { installation } from './fixtures/installation.mjs'
import { adoptionRequest, adoptPublic } from './fixtures/adoption.mjs'
import { declarationControl } from './fixtures/declarations.mjs'
import { dispatch } from './fixtures/processes.mjs'
import { retain, retainFailure } from './fixtures/retain.mjs'

test.each(['equivalent instants', 'review disclosure', 'independent review'])('%s respects the published declaration contract', async mode => {
  const f = installation()
  try {
    const control = await declarationControl(f, mode), next = control.next
    const adopted = adoptPublic(f, next.skill, adoptionRequest(next.prepared, next.original))
    retain(mode, f, { control, adopted })
    expect(adopted.commandReceipt.exit).toBe(0)
    const read = dispatch(f, next.skill, ['read', '--id', next.prepared.id])
    const metric = read.snapshot.projection.goals.find(goal => goal.id === 'customer').metrics[0]
    expect(metric.review).toEqual(control.expectedMetric.review)
    expect(metric.cutoff).toBe(control.expectedMetric.cutoff)
    expect(read.snapshot.projection.sources).toEqual(control.expectedSources)
    expect(read.snapshot.documents.detail.markdown).toBe(next.original.detail.markdown)
    expect(metric.supportStatus).toBe('source-declared')
    expect(read.snapshot.projection.records.find(record => record.kind === 'customer-cohorts').binding.review.digest)
      .toBe(control.original.analytic.result.digest)
    retain(mode, f, { control, adopted, read })
  } catch (error) { retainFailure(mode+'-failure', f, error); throw error }
  finally { f.cleanup() }
}, 245000)
