import { describe, expect, it } from 'vitest'
import {
  HYPOTHESIS_IDS,
  HYPOTHESIS_REGISTRY_VERSION,
} from '../../lib/investigation/schema.mjs'
import {
  freezeRegistry,
  gateHypothesis,
  hypothesisRegistry,
} from '../../lib/investigation/hypotheses.mjs'
import {
  COHORT_ID,
  COVARIATES,
  REQUIRED_SOURCES,
  WINDOW,
  freezeSources,
  presentSourceMap,
} from './fixtures/hypotheses.mjs'

const idsOf = (rows) => rows.map((row) => row.id)

describe('hypothesisRegistry', () => {
  it('four frozen ids match HYPOTHESIS_IDS and none is exploratory', () => {
    const registry = hypothesisRegistry()
    expect(idsOf(registry)).toEqual([...HYPOTHESIS_IDS])
    expect(registry).toHaveLength(4)
    expect(Object.isFrozen(registry)).toBe(true)
    expect(registry.every((row) => row.exploratory === false)).toBe(true)
    expect(registry.every((row) => Object.isFrozen(row))).toBe(true)
    for (const row of registry) {
      expect(row).toEqual(expect.objectContaining({
        id: expect.any(String),
        factors: expect.any(Array),
        outcome: expect.any(String),
        requiredSources: [...REQUIRED_SOURCES[row.id]],
        exploratory: false,
      }))
      expect(row.factors.length).toBeGreaterThan(0)
      expect(Object.isFrozen(row.factors)).toBe(true)
      expect(Object.isFrozen(row.requiredSources)).toBe(true)
    }
    expect(() => {
      registry.push({ id: 'outcome-derived' })
    }).toThrow()
  })
})

describe('gateHypothesis', () => {
  it('missing required source stays not-evaluable with missing-source', () => {
    const sources = freezeSources({
      'contract-inventory': { present: true },
      'contract-validation-coverage': { present: false },
      'mature-outcomes': { present: true },
    })
    const before = JSON.stringify(sources)
    const result = gateHypothesis({
      hypothesisId: 'missing-contract-validation',
      sources,
    })
    expect(result).toEqual({
      status: 'not-evaluable',
      reason: 'missing-source',
      missing: ['contract-validation-coverage'],
    })
    expect(JSON.stringify(sources)).toBe(before)
  })

  it('missing-source hypotheses stay not evaluable when a required source id is absent from the map', () => {
    const sources = freezeSources(['contract-inventory', 'mature-outcomes'])
    const before = JSON.stringify(sources)
    const result = gateHypothesis({
      hypothesisId: 'missing-contract-validation',
      sources,
    })
    expect(result.status).toBe('not-evaluable')
    expect(result.reason).toBe('missing-source')
    expect(result.missing).toEqual(['contract-validation-coverage'])
    expect(JSON.stringify(sources)).toBe(before)
  })

  it('all required sources present are evaluable', () => {
    const required = REQUIRED_SOURCES['late-change-without-revalidation']
    const asMap = presentSourceMap(required)
    const asList = freezeSources([...required])
    const mapBefore = JSON.stringify(asMap)
    const listBefore = JSON.stringify(asList)
    expect(gateHypothesis({
      hypothesisId: 'late-change-without-revalidation',
      sources: asMap,
    })).toEqual({ status: 'evaluable' })
    expect(gateHypothesis({
      hypothesisId: 'late-change-without-revalidation',
      sources: asList,
    })).toEqual({ status: 'evaluable' })
    expect(JSON.stringify(asMap)).toBe(mapBefore)
    expect(JSON.stringify(asList)).toBe(listBefore)
  })

  it('unknown hypothesisId is not-evaluable', () => {
    const sources = presentSourceMap(['mature-outcomes'])
    const before = JSON.stringify(sources)
    expect(gateHypothesis({
      hypothesisId: 'outcome-derived-driver',
      sources,
    })).toEqual({
      status: 'not-evaluable',
      reason: 'unknown-hypothesis',
    })
    expect(JSON.stringify(sources)).toBe(before)
  })

  it('does not mutate the sources object', () => {
    const sources = freezeSources({
      'upgrade-inventory': { present: true },
      'upgrade-execution': { present: true },
      'mature-outcomes': { present: true },
    })
    const before = JSON.stringify(sources)
    gateHypothesis({
      hypothesisId: 'insufficient-upgrade-path-validation',
      sources,
    })
    expect(JSON.stringify(sources)).toBe(before)
    expect(sources['upgrade-inventory'].present).toBe(true)
  })
})

describe('freezeRegistry', () => {
  it('freezeRegistry with inspectedOutcomes: true refuses freeze', () => {
    const result = freezeRegistry({
      cohortId: COHORT_ID,
      window: WINDOW,
      covariates: COVARIATES,
      inspectedOutcomes: true,
    })
    expect(result).toEqual({
      frozen: false,
      reason: 'outcomes-already-inspected',
    })
    expect(result.hypotheses).toBeUndefined()
  })

  it('freezeRegistry without inspected outcomes returns frozen registry bound to cohort/window', () => {
    const result = freezeRegistry({
      cohortId: COHORT_ID,
      window: WINDOW,
      covariates: COVARIATES,
    })
    expect(result.frozen).toBe(true)
    expect(result.registryVersion).toBe(HYPOTHESIS_REGISTRY_VERSION)
    expect(result.cohortId).toBe(COHORT_ID)
    expect(result.window).toEqual(WINDOW)
    expect(result.covariates).toEqual([...COVARIATES])
    expect(idsOf(result.hypotheses)).toEqual([...HYPOTHESIS_IDS])
    expect(result.hypotheses.every((row) => row.exploratory === false)).toBe(true)
    expect(Object.isFrozen(result.hypotheses)).toBe(true)
  })
})
