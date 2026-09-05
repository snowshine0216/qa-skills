import { describe, expect, it } from 'vitest'
import { buildQueue } from '../../lib/overlay/queue.mjs'
import { trendsRecord } from '../projection/fixtures/record.mjs'

describe('buildQueue', () => {
  it('sorts Attention set unlabeled keys before non-attention unlabeled', () => {
    const records = [
      trendsRecord({ key: 'BCFR-Z001', escalated: false, regression: false }),
      trendsRecord({ key: 'BCFR-A001', escalated: true, regression: false }),
      trendsRecord({ key: 'BCFR-B001', escalated: false, regression: true }),
    ]
    const queue = buildQueue(records)
    expect(queue.attention).toEqual(['BCFR-A001', 'BCFR-B001'])
    expect(queue.rest).toEqual(['BCFR-Z001'])
    expect(queue.attention.concat(queue.rest)[0]).toBe('BCFR-A001')
    expect(queue.attention.concat(queue.rest).indexOf('BCFR-A001'))
      .toBeLessThan(queue.attention.concat(queue.rest).indexOf('BCFR-Z001'))
  })

  it('places labeled keys after non-attention unlabeled in rest', () => {
    const records = [
      trendsRecord({
        key: 'BCFR-L001',
        escalated: true,
        deliverySurface: ['Library-Report'],
        capability: ['export'],
        rcaClass: 'missed-test',
        rcaGist: 'Coverage missed the export filter.',
      }),
      trendsRecord({ key: 'BCFR-U001', escalated: false }),
      trendsRecord({ key: 'BCFR-A001', regression: true }),
    ]
    const queue = buildQueue(records)
    expect(queue.attention).toEqual(['BCFR-A001'])
    expect(queue.rest).toEqual(['BCFR-U001', 'BCFR-L001'])
  })
})
