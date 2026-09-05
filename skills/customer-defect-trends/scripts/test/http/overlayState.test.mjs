import { describe, expect, it } from 'vitest'
import { formFromItem } from '../../../static/overlay-state.mjs'

describe('formFromItem', () => {
  it('prefills deliverySurface from a draft when the record overlay is unlabeled', () => {
    const form = formFromItem({
      deliverySurface: [],
      draft: { deliverySurface: ['Library-Report'] },
    })
    expect(form.deliverySurface).toBe('Library-Report')
  })

  it('keeps an accepted deliverySurface over a leftover draft', () => {
    const form = formFromItem({
      deliverySurface: ['Library-Prompt'],
      draft: { deliverySurface: ['Library-Report'] },
    })
    expect(form.deliverySurface).toBe('Library-Prompt')
  })

  it('keeps accepted capability and rca over a leftover draft', () => {
    const form = formFromItem({
      capability: ['export'],
      rcaClass: 'missed-test',
      rcaGist: 'Coverage missed the export filter.',
      draft: {
        capability: ['search'],
        rcaClass: 'spec-gap',
        rcaGist: 'draft gist',
      },
    })
    expect(form.capability).toBe('export')
    expect(form.rcaClass).toBe('missed-test')
    expect(form.rcaGist).toBe('Coverage missed the export filter.')
  })
})
