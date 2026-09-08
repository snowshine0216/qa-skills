import { describe, expect, it } from 'vitest'
import { emptyConfidence } from '../../lib/classification/confidence.mjs'

describe('emptyConfidence', () => {
  it('starts uncalibrated and never treats a missing score as qualification', () => {
    expect(emptyConfidence()).toEqual({
      provisionalScore: null,
      calibratedProbability: null,
      calibrationGroup: null,
      sampleCount: null,
      auditTargetStatus: 'uncalibrated',
    })
    expect(emptyConfidence()).not.toBe(emptyConfidence())
  })
})
