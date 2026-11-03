import { expect, test } from 'vitest'
import { candidateMeasure } from '../../../lib/dashboard/quality/measure.mjs'
test('candidate denominator, awaiting, invalid adjudication and shared Wilson use candidate units', () => {
  const rows = ['real','real','duplicate','false-alarm','','needs-info'].map(verdict => ({ value: { verdict, reason: verdict === 'false-alarm' ? 'env: unavailable' : '' } }))
  expect(candidateMeasure(rows)).toMatchObject({ k: 3, n: 4, awaiting: 2, display: '75.0%', interval: { display: '30.1–95.4%' }, unit: 'candidate decisions' })
  expect(candidateMeasure([{ value: { verdict: 'false-alarm', reason: '' } }, { value: { verdict: 'unsupported' } }])).toMatchObject({ n: 0, display: 'Unavailable', invalid: 2 })
  expect(candidateMeasure([])).toMatchObject({ n: 0, rate: null, interval: null })
})
