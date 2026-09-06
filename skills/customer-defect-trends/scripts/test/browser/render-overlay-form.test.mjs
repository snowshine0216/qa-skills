import { describe, expect, it } from 'vitest'
import { formFromItem } from '../../../static/overlay-state.mjs'
import { renderOverlayForm } from '../../../static/render-overlay-form.mjs'

const unlabeled = {
  key: 'BCFR-Z001',
  deliverySurface: [],
  capability: [],
  rcaClass: null,
  rcaGist: null,
  draft: null,
  source: { summary: 's', description: 'd', comments: [] },
}

const withDraft = {
  ...unlabeled,
  key: 'BCFR-A001',
  draft: {
    deliverySurface: ['Library-Prompt'],
    capability: ['export'],
    rcaClass: 'missed-test',
    rcaGist: 'Coverage missed the export filter.',
  },
}

const htmlFor = (item) => renderOverlayForm({ item, form: formFromItem(item) })

describe('renderOverlayForm draft banner', () => {
  it('shows data-draft-missing when draft is null and overlays are unlabeled', () => {
    const html = htmlFor(unlabeled)
    expect(html).toMatch(/data-draft-missing/)
    expect(html).toMatch(/draft-overlays/)
    expect(html).toMatch(/--resume/)
    expect(html).not.toMatch(/Library-Report/)
    expect(html).toMatch(/name="deliverySurface" value=""/)
    expect(html).toMatch(/name="capability" value=""/)
  })

  it('hides data-draft-missing when a draft is present', () => {
    const html = htmlFor(withDraft)
    expect(html).not.toMatch(/data-draft-missing/)
    expect(html).toMatch(/value="Library-Prompt"/)
  })

  it('labels RCA options with display names while values stay tokens', () => {
    const html = htmlFor(withDraft)
    expect(html).toMatch(/<option value="missed-test" selected>Missed existing test<\/option>/)
    expect(html).toMatch(/<option value="no-test">No coverage<\/option>/)
  })

  it('hides data-draft-missing when overlays are already labeled', () => {
    const html = htmlFor({
      ...unlabeled,
      deliverySurface: ['Library-Prompt'],
      capability: ['export'],
      rcaClass: 'missed-test',
    })
    expect(html).not.toMatch(/data-draft-missing/)
  })
})
