import { describe, expect, it } from 'vitest'
import { erStoryJql, featureJql, RELEASE_FIELD } from '../../lib/delivery/jql.mjs'

const OWNERS = ['557058:f1aadaf6-0464-4c4b-918e-d2527198eb40', '5c6689ca27daf22edc5dc5be']
const IN = '("557058:f1aadaf6-0464-4c4b-918e-d2527198eb40", "5c6689ca27daf22edc5dc5be")'

describe('population JQL (SPEC-feature-delivery §2)', () => {
  it('Features with one of the QA owners in the release', () => {
    expect(featureJql({ release: '26.12', owners: OWNERS }))
      .toBe(`issuetype = Feature AND "qa owner" IN ${IN} AND ${RELEASE_FIELD} = "26.12" ORDER BY key ASC`)
  })

  it('Enhancement Request stories whose assignee or QA owner is one of the owners', () => {
    expect(erStoryJql({ release: '26.12', owners: OWNERS }))
      .toBe(`issuetype = Story AND "Intent" = "Enhancement Request" AND (assignee IN ${IN} OR "qa owner" IN ${IN}) AND ${RELEASE_FIELD} = "26.12" ORDER BY key ASC`)
  })

  it('never puts an unchecked release or owner into JQL', () => {
    expect(() => featureJql({ release: '26.12" OR 1=1', owners: OWNERS })).toThrow('BAD_RELEASE')
    expect(() => featureJql({ release: '26.12', owners: ['x") OR (1=1'] })).toThrow('BAD_OWNER')
    expect(() => erStoryJql({ release: '26.12', owners: [] })).toThrow('NO_OWNERS')
  })
})
