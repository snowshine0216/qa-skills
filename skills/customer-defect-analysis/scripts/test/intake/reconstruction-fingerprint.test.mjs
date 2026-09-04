import { describe, expect, it } from 'vitest'
import {
  borrowedFrom,
  extractAppObjectIds,
  extractDocumentIds,
  extractNumberedSteps,
} from '../../lib/intake/reconstruction-fingerprint.mjs'

const DOCUMENT_ID = '29326FC6470B8E46B61F13BAB91D5A07'
const RELATED_KEY = 'BCDA-7633'
const APP_OBJECT = `/app/EC706BE04B9FACEC706BE04B9FACEC70/${DOCUMENT_ID}`

const threeSteps = [
  '1. Create a KPI visualization',
  '2. Add Cost and Profit metrics',
  '3. Open the information window',
].join('\n')

describe('reconstruction fingerprint', () => {
  it('extracts uppercase documentID values and 32-hex app object ids', () => {
    expect(extractDocumentIds(`url?documentID=${DOCUMENT_ID.toLowerCase()}`)).toEqual([DOCUMENT_ID])
    expect(extractAppObjectIds(`library${APP_OBJECT}/view`)).toEqual([DOCUMENT_ID])
    expect(extractNumberedSteps('1. Create a KPI visualization')).toEqual(['create a kpi visualization'])
  })

  it('marks a reconstruction that shares documentID=29326FC6470B8E46B61F13BAB91D5A07 as borrowed from BCDA-7633', () => {
    expect(borrowedFrom({
      reconstructionText: `TSE steps using documentID=${DOCUMENT_ID}`,
      relatedSnapshots: {
        [RELATED_KEY]: {
          key: RELATED_KEY,
          descriptionText: `metric-only KPI documentID=${DOCUMENT_ID}`,
        },
      },
    })).toBe(RELATED_KEY)
  })

  it('returns null for unrelated reconstruction text', () => {
    expect(borrowedFrom({
      reconstructionText: '1. Open the Iconic KPI\n2. Set Date as trend',
      relatedSnapshots: {
        [RELATED_KEY]: {
          key: RELATED_KEY,
          descriptionText: `metric-only KPI documentID=${DOCUMENT_ID}`,
        },
      },
    })).toBeNull()
  })

  it('treats three overlapping numbered steps as a hit and two as not', () => {
    const relatedSnapshots = {
      [RELATED_KEY]: { key: RELATED_KEY, descriptionText: threeSteps },
    }

    expect(borrowedFrom({ reconstructionText: threeSteps, relatedSnapshots })).toBe(RELATED_KEY)
    expect(borrowedFrom({
      reconstructionText: '1. Create a KPI visualization\n2. Add Cost and Profit metrics',
      relatedSnapshots,
    })).toBeNull()
  })
})
