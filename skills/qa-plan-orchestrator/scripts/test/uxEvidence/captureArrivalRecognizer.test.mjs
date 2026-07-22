import { describe, it, expect } from 'vitest'
import {
  recognizeCaptureArrival,
  shouldClearFigmaPending,
  hasFigmaPendingMarker,
  contentHasDeferredSentinel,
} from '../../lib/uxEvidence/captureArrivalRecognizer.mjs'

const FID = 'BCIN-1'
const M = (pairs) => ({ hashes: pairs })

describe('recognizeCaptureArrival — truth table (AC-4)', () => {
  it('new figma_capture_late_<KEY>.md → arrival', () => {
    expect(recognizeCaptureArrival({
      prevManifest: M({}),
      currManifest: M({ [`context/figma_capture_late_${FID}.md`]: 'h1' }),
      featureId: FID,
      metadataStillProvisional: true,
    })).toBe(true)
  })

  it('figma_metadata_<KEY>.md changed AND sentinel removed → arrival', () => {
    expect(recognizeCaptureArrival({
      prevManifest: M({ [`context/figma_metadata_${FID}.md`]: 'old' }),
      currManifest: M({ [`context/figma_metadata_${FID}.md`]: 'new' }),
      featureId: FID,
      metadataStillProvisional: false,
    })).toBe(true)
  })

  it('figma_metadata_<KEY>.md changed but sentinel STILL present → NOT arrival', () => {
    expect(recognizeCaptureArrival({
      prevManifest: M({ [`context/figma_metadata_${FID}.md`]: 'old' }),
      currManifest: M({ [`context/figma_metadata_${FID}.md`]: 'new' }),
      featureId: FID,
      metadataStillProvisional: true,
    })).toBe(false)
  })

  it('figma_metadata_<KEY>.md newly created carrying the sentinel → NOT arrival', () => {
    expect(recognizeCaptureArrival({
      prevManifest: M({}),
      currManifest: M({ [`context/figma_metadata_${FID}.md`]: 'new' }),
      featureId: FID,
      metadataStillProvisional: true,
    })).toBe(false)
  })

  it('changed/new non-/figma/i context file → NOT arrival', () => {
    expect(recognizeCaptureArrival({
      prevManifest: M({}),
      currManifest: M({ [`context/jira_issue_${FID}.md`]: 'h' }),
      featureId: FID,
      metadataStillProvisional: true,
    })).toBe(false)
  })

  it('no context change at all → NOT arrival', () => {
    expect(recognizeCaptureArrival({
      prevManifest: M({ [`context/jira_issue_${FID}.md`]: 'h' }),
      currManifest: M({ [`context/jira_issue_${FID}.md`]: 'h' }),
      featureId: FID,
      metadataStillProvisional: true,
    })).toBe(false)
  })

  it('ignores non-context/ diffs (e.g. coverage_spine.json)', () => {
    expect(recognizeCaptureArrival({
      prevManifest: M({}),
      currManifest: M({ 'coverage_spine.json': 'h' }),
      featureId: FID,
      metadataStillProvisional: true,
    })).toBe(false)
  })
})

describe('shouldClearFigmaPending — truth table (AC-8)', () => {
  it('both true → clear', () => {
    expect(shouldClearFigmaPending({ markerPresent: true, captureArrived: true })).toBe(true)
  })
  it('marker present, no arrival → keep', () => {
    expect(shouldClearFigmaPending({ markerPresent: true, captureArrived: false })).toBe(false)
  })
  it('no marker, arrival → keep', () => {
    expect(shouldClearFigmaPending({ markerPresent: false, captureArrived: true })).toBe(false)
  })
  it('neither → keep', () => {
    expect(shouldClearFigmaPending({ markerPresent: false, captureArrived: false })).toBe(false)
  })
})

describe('hasFigmaPendingMarker', () => {
  it('true only for a figma-pending kind', () => {
    expect(hasFigmaPendingMarker({ provisional: [{ kind: 'figma-pending' }] })).toBe(true)
    expect(hasFigmaPendingMarker({ provisional: [{ kind: 'other' }] })).toBe(false)
    expect(hasFigmaPendingMarker({})).toBe(false)
  })
})

describe('contentHasDeferredSentinel (case-insensitive)', () => {
  it('detects the sentinel token regardless of case', () => {
    expect(contentHasDeferredSentinel('… DEFERRED EVIDENCE pending …')).toBe(true)
    expect(contentHasDeferredSentinel('deferred evidence')).toBe(true)
    expect(contentHasDeferredSentinel('no token here')).toBe(false)
    expect(contentHasDeferredSentinel('')).toBe(false)
  })
})
