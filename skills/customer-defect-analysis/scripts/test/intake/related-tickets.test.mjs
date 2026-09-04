import { describe, expect, it } from 'vitest'
import {
  extractNamedIssueKeys,
  validateRelatedSnapshots,
} from '../../lib/intake/related-tickets.mjs'

const RELATED_KEY = 'BCDA-7633'
const CURRENT_KEY = 'BCDA-11474'

function adfParagraph(text) {
  return {
    type: 'doc',
    content: [{
      type: 'paragraph',
      content: [{ type: 'text', text }],
    }],
  }
}

describe('extractNamedIssueKeys', () => {
  it('scans ADF paragraph text for named issue keys', () => {
    const snapshot = {
      key: CURRENT_KEY,
      fields: {
        description: adfParagraph(`Hilton Iconic KPI. See also ${RELATED_KEY}.`),
        comment: { comments: [] },
        attachment: [{ id: '101', filename: `${RELATED_KEY}-screenshot.png` }],
      },
    }

    expect(extractNamedIssueKeys(snapshot, { currentKey: CURRENT_KEY })).toEqual([RELATED_KEY])
  })

  it('reads keys from issuelinks and ignores UTF-8 style false positives', () => {
    const snapshot = {
      key: CURRENT_KEY,
      fields: {
        description: 'Encoding is UTF-8 and ISO-8601. SHA-256 of the log is unused.',
        comment: { comments: [] },
        issuelinks: [{ outwardIssue: { key: RELATED_KEY } }],
      },
    }

    expect(extractNamedIssueKeys(snapshot, { currentKey: CURRENT_KEY })).toEqual([RELATED_KEY])
  })

  it('ignores the current issue key and attachment filenames', () => {
    const snapshot = {
      key: CURRENT_KEY,
      fields: {
        description: `${CURRENT_KEY} customer case`,
        comment: { comments: [{ body: `filename mentioned as ${CURRENT_KEY}` }] },
        attachment: [{ filename: `${RELATED_KEY}.png` }],
      },
    }

    expect(extractNamedIssueKeys(snapshot, { currentKey: CURRENT_KEY })).toEqual([])
  })
})

describe('validateRelatedSnapshots', () => {
  it('fails when a named issue key has no related snapshot file', () => {
    expect(validateRelatedSnapshots({ keys: [RELATED_KEY], snapshotsByKey: {} })).toEqual({
      valid: false,
      errors: [`named issue key ${RELATED_KEY} requires ticket/related/${RELATED_KEY}.json`],
    })
  })

  it('accepts a related snapshot with a matching key and substantive description', () => {
    expect(validateRelatedSnapshots({
      keys: [RELATED_KEY],
      snapshotsByKey: {
        [RELATED_KEY]: {
          key: RELATED_KEY,
          summary: 'Metric-only KPI window never opens',
          descriptionText: 'documentID=29326FC6470B8E46B61F13BAB91D5A07',
        },
      },
    })).toEqual({ valid: true, errors: [] })
  })
})
