import { describe, expect, it } from 'vitest'
import {
  extractNamedObjectIds,
  validateRelatedObjectSnapshots,
} from '../../lib/intake/related-objects.mjs'

const DOCUMENT_ID = '2B9B600F5D486487DD4E50A46B5C63B6'
const APP_OBJECT_ID = '035E4F6AFD4945D7D65E81A8B1DE3875'
const PROJECT_ID = 'EC706BE04B9FACEC706BE04B9FACEC70'

describe('extractNamedObjectIds', () => {
  it('extracts both documentID= and Library /app/<project>/<32-hex> values', () => {
    const text = [
      `Open documentID=${DOCUMENT_ID.toLowerCase()}`,
      `library /app/${PROJECT_ID}/${APP_OBJECT_ID}`,
    ].join('\n')

    expect(extractNamedObjectIds(text)).toEqual([APP_OBJECT_ID, DOCUMENT_ID])
  })
})

describe('validateRelatedObjectSnapshots', () => {
  it('accepts an empty id list', () => {
    expect(validateRelatedObjectSnapshots({ ids: [], snapshotsById: {} }))
      .toEqual({ valid: true, errors: [] })
  })

  it('rejects a named id with no snapshot', () => {
    expect(validateRelatedObjectSnapshots({ ids: [DOCUMENT_ID], snapshotsById: {} })).toEqual({
      valid: false,
      errors: [`named object id ${DOCUMENT_ID} requires ticket/related-objects/${DOCUMENT_ID}.json`],
    })
  })

  it('accepts a single id with a matching snapshot body', () => {
    expect(validateRelatedObjectSnapshots({
      ids: [DOCUMENT_ID],
      snapshotsById: {
        [DOCUMENT_ID]: {
          id: DOCUMENT_ID.toLowerCase(),
          source: 'TSE Steps to Reproduce',
          summary: '03. Approval Screen V1',
        },
      },
    })).toEqual({ valid: true, errors: [] })
  })

  it('rejects a snapshot whose id does not match', () => {
    expect(validateRelatedObjectSnapshots({
      ids: [DOCUMENT_ID],
      snapshotsById: {
        [DOCUMENT_ID]: { id: APP_OBJECT_ID, descriptionText: 'wrong object' },
      },
    }).valid).toBe(false)
  })
})
