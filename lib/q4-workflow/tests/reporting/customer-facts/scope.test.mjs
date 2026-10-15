import { test, expect } from 'vitest'
import { installation, sha } from './fixtures/installation.mjs'
import { adoptionRequest, adoptPublic } from './fixtures/adoption.mjs'
import { declarationControl } from './fixtures/declarations.mjs'
import { dispatch } from './fixtures/processes.mjs'
import { retain, retainFailure } from './fixtures/retain.mjs'

test.each(['missing quarter link', 'different declared scope'])('%s preserves source-declared values separately from owning quarter facts', async mode => {
  const f = installation()
  try {
    const control = await declarationControl(f, mode), next = control.next
    const adopted = adoptPublic(f, next.skill, adoptionRequest(next.prepared, next.original))
    const read = dispatch(f, next.skill, ['read', '--id', next.prepared.id])
    const goal = read.snapshot.projection.goals.find(goal => goal.id === 'customer'), metric = goal.metrics[0]
    retain(mode, f, { control, adopted, read })
    expect(adopted.commandReceipt.exit).toBe(0)
    expect(goal.population).toEqual(control.expectedPopulation)
    expect(metric.populationId).toBe(control.expectedPopulation.id)
    expect(metric.numerator).toEqual(control.expectedMetric.numerator)
    expect(metric.denominator).toEqual(control.expectedMetric.denominator)
    expect(metric.sample).toEqual(control.expectedMetric.sample)
    expect(metric.supportStatus).toBe('source-declared')
    expect(metric.ratio.state).toBe('withheld')
    expect(read.snapshot.documents.detail.markdown).toBe(next.original.detail.markdown)
    expect(read.snapshot.documents.detail.markdown).toContain('customer-resolution proxy): 62 days')
    expect(control.original.analytic.result.projection.quarters.Q3.eligible).toBe(1)
    expect(control.original.analytic.result.projection.quarters.Q4.eligible).toBe(0)
    expect(read.snapshot.projection.census.filter(row => row.unitId.startsWith('eligible-'))).toHaveLength(9)
  } catch (error) { retainFailure(mode+'-failure', f, error); throw error }
  finally { f.cleanup() }
}, 245000)

test.each(['missing quarter link', 'different declared scope'])('%s matching numbers do not establish independently verified metric population', async mode => {
  const f = installation()
  try {
    const control = await declarationControl(f, mode), next = control.next
    const claim = `Independently verified customer metric population ${control.expectedPopulation.id} equals the Q4 creation cohort.`
    const markdown = next.original.detail.markdown+'\n\n'+claim
    const authored = { ...next.original, detail: { ...next.original.detail, markdown, sha256: sha(markdown) } }
    const adopted = adoptPublic(f, next.skill, adoptionRequest(next.prepared, authored))
    retain('false-scope-'+mode, f, { control, authored, adopted })
    expect(adopted.commandReceipt.exit).toBe(1)
    expect(adopted.error).toBe('INVALID_CUSTOMER_SCOPE_CLAIM')
  } catch (error) { retainFailure('false-scope-'+mode+'-failure', f, error); throw error }
  finally { f.cleanup() }
}, 245000)
