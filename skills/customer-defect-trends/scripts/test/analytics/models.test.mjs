import { describe, expect, it } from 'vitest'
import { fitDriverModel } from '../../lib/analytics/models.mjs'
import { goldenTwoByTwoRows } from './fixtures/contrasts.mjs'

describe('fitDriverModel fitted models disabled', () => {
  it('fitDriverModel with a rich input still returns deferred / fitted-models-disabled / model null', () => {
    const input = Object.freeze({
      rows: goldenTwoByTwoRows(),
      factors: Object.freeze(['contractBoundaryChanged', 'contractValidationCovered']),
      covariates: Object.freeze(['churn', 'surface']),
      coefficients: Object.freeze({ intercept: -1.2, contractBoundaryChanged: 0.8 }),
      riskScores: Object.freeze([0.91, 0.12, 0.44]),
    })
    const before = JSON.stringify(input)
    const result = fitDriverModel(input)
    expect(result.status).toBe('deferred')
    expect(result.reason).toBe('fitted-models-disabled')
    expect(result.model).toBeNull()
    expect(result).not.toHaveProperty('coefficients')
    expect(result).not.toHaveProperty('riskScores')
    expect(JSON.stringify(input)).toBe(before)
  })
})
