import { expect, it } from 'vitest'
import { candidateQuality } from '../../../lib/dashboard/feature-execution/candidate-quality.mjs'

const execution = (id, candidates) => ({ id, views: [{ recordId: id, candidateEvidence: candidates, summary: { trueFails: candidates.filter(c => ['real', 'duplicate'].includes(c.humanVerdict)), falseFails: candidates.filter(c => c.humanVerdict === 'false-alarm'), awaiting: candidates.filter(c => ['', 'needs-info'].includes(c.humanVerdict)) } }] })

it('counts real and duplicate as true, false alarms as false, and awaiting separately', () => {
  const result = candidateQuality([execution('run-1', [
    { id: 'A', humanVerdict: 'real', jira: 'BCIN-1' }, { id: 'B', humanVerdict: 'duplicate', jira: 'BCIN-1' },
    { id: 'C', humanVerdict: 'false-alarm', reason: 'env' }, { id: 'D', humanVerdict: 'needs-info' },
  ]), execution('run-2', [{ id: 'E', humanVerdict: '' }])])
  expect(result).toMatchObject({ true: 2, false: 1, awaiting: 2, numerator: 2, denominator: 3, value: 2 / 3, unit: 'candidate decisions' })
  expect(result.interval).toMatchObject({ k: 2, n: 3 })
})

it('does not manufacture a quality rate for a zero adjudicated denominator and preserves shared issue attribution', () => {
  const result = candidateQuality([execution('run-1', [{ id: 'A', humanVerdict: 'needs-info', jira: 'BCIN-1', linkageConfidence: 'unresolved' },
    { id: 'B', humanVerdict: 'false-alarm', jira: 'BCIN-1' }])])
  expect(result).toMatchObject({ true: 0, false: 1, awaiting: 1, numerator: 0, denominator: 1, value: 0 })
  expect(result.attribution).toEqual([{ issue: 'BCIN-1', candidateIds: ['A', 'B'] }])
  expect(candidateQuality([])).toMatchObject({ numerator: 0, denominator: 0, value: null, qualification: 'ZERO_ADJUDICATED_DENOMINATOR' })
})
