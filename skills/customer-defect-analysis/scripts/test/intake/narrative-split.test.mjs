import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { detectNarrativeSplit } from '../../lib/intake/narrative-split.mjs'

const FIXTURE = readFileSync(new URL('./fixtures/bcda-11479-narrative-split.md', import.meta.url), 'utf8')
const FLATTENED_11479 = readFileSync(
  new URL('./fixtures/bcda-11479-flattened-description.txt', import.meta.url),
  'utf8',
)
const TSE_DOCUMENT_ID = '2B9B600F5D486487DD4E50A46B5C63B6'
const HILTON_DOCUMENT_ID = '29326FC6470B8E46B61F13BAB91D5A07'

function section(markdown, name) {
  const match = markdown.match(new RegExp(`^## ${name}\\s*\\n([\\s\\S]*?)(?=\\n## |$)`, 'im'))
  return match?.[1].trim() ?? ''
}

function fixtureNarrative() {
  return {
    summary: section(FIXTURE, 'Summary'),
    expected: section(FIXTURE, 'Expected'),
    description: section(FIXTURE, 'Description'),
    stepsToReproduce: section(FIXTURE, 'Steps to Reproduce'),
    attachmentReviewSummaries: [section(FIXTURE, 'Attachment review')],
  }
}

describe('detectNarrativeSplit', () => {
  it('detects the BCDA-11479 editor-vs-consumption split and names the TSE document', () => {
    const result = detectNarrativeSplit(fixtureNarrative())

    expect(result.split).toBe(true)
    expect(result.objectIds).toContain(TSE_DOCUMENT_ID)
    expect(result.surfaces).toEqual({ authoring: true, consumption: true })
    expect(result.reasons).toEqual([...result.reasons].sort())
  })

  it('does not split Hilton sibling-key text without a same-ticket steps clash', () => {
    const result = detectNarrativeSplit({
      summary: 'Iconic KPI with Date trend opens an empty information window',
      expected: 'Information window shows the KPI data',
      description: `See BCDA-7633 documentID=${HILTON_DOCUMENT_ID}`,
      stepsToReproduce: '',
    })

    expect(result.split).toBe(false)
    expect(result.reasons).toEqual([])
    expect(result.surfaces).toEqual({ authoring: false, consumption: false })
    expect(result.objectIds).toEqual([HILTON_DOCUMENT_ID])
  })

  it('does not treat a lone grid visualization statement plus Replay steps as a split', () => {
    const result = detectNarrativeSplit({
      summary: 'Grid visualization with metrics',
      description: 'Customer reported an empty information window',
      stepsToReproduce: 'Replay the action',
    })

    expect(result.split).toBe(false)
    expect(result.reasons).toEqual([])
    expect(result.objectKinds).toEqual({ grid: true, fieldGroup: false })
  })

  it('splits when primary names a grid and steps name a field group', () => {
    const result = detectNarrativeSplit({
      description: 'The customer uses a transactional grid',
      stepsToReproduce: 'Open the repeating field group and submit',
    })

    expect(result.split).toBe(true)
    expect(result.objectKinds).toEqual({ grid: true, fieldGroup: true })
    expect(result.reasons).toContain('grid-vs-field-group')
  })

  it('derives steps from a description heading when stepsToReproduce is empty', () => {
    const result = detectNarrativeSplit({
      description: [
        'Transactional grid in the configuration editor.',
        '## Steps to Reproduce',
        `Presentation mode. documentID=${TSE_DOCUMENT_ID}. Submit. highlight the column.`,
      ].join('\n'),
    })

    expect(result.split).toBe(true)
    expect(result.objectIds).toContain(TSE_DOCUMENT_ID)
    expect(result.surfaces).toEqual({ authoring: true, consumption: true })
  })

  it('splits a live flattened Steps to Reproduce heading with same-line text', () => {
    const result = detectNarrativeSplit({
      description: FLATTENED_11479,
      stepsToReproduce: '',
    })

    expect(result.split).toBe(true)
    expect(result.surfaces.authoring).toBe(true)
    expect(result.surfaces.consumption).toBe(true)
    expect(result.objectIds).toContain(TSE_DOCUMENT_ID)
  })
})
