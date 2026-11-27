import { describe, it, expect } from 'vitest'
import { CONSUMPTION_QA_OWNERS } from '../../../../../lib/qa-owners/consumption.mjs'
import { PILOT_JQL, DEFAULT_COUNT, mulberry32, sampleIssues, parseSeed } from '../../lib/pilot/sample.mjs'

const issues = (keys) => keys.map((key) => ({ key, fields: { summary: `${key} s` } }))
const KEYS = ['BCFR-7', 'BCDA-12', 'BCVE-3', 'BCED-8', 'BCDA-2', 'BCFR-1', 'BCVE-11']

describe('PILOT_JQL roster (auto-mode A4)', () => {
  it('lists exactly the shared consumption QA owners, in roster order', () => {
    expect(PILOT_JQL).toContain(`assignee in (${CONSUMPTION_QA_OWNERS.accounts.join(', ')})`)
  })
})

describe('PILOT_JQL', () => {
  it('is the RTT Ready For Validation query of filter 30581', () => {
    expect(PILOT_JQL).toMatch(/^type = Defect AND assignee in \(/)
    expect(PILOT_JQL).toContain('557058:f1aadaf6-0464-4c4b-918e-d2527198eb40')
    expect(PILOT_JQL).toContain('557058:335cdb7e-3bd0-45ab-95e5-0f7d506533ec')
    expect(PILOT_JQL.match(/,/g)).toHaveLength(12)
    expect(PILOT_JQL).toContain('status = "Ready For Validation"')
  })
  it('samples 5 by default', () => {
    expect(DEFAULT_COUNT).toBe(5)
  })
})

describe('mulberry32', () => {
  it('is deterministic per seed and stays in [0, 1)', () => {
    const a = mulberry32(42)
    const b = mulberry32(42)
    const xs = Array.from({ length: 50 }, () => a())
    expect(xs).toEqual(Array.from({ length: 50 }, () => b()))
    expect(xs.every((x) => x >= 0 && x < 1)).toBe(true)
  })
  it('differs between seeds', () => {
    expect(mulberry32(1)()).not.toBe(mulberry32(2)())
  })
})

describe('sampleIssues', () => {
  it('returns count distinct issues from the population', () => {
    const picked = sampleIssues(issues(KEYS), { count: 5, seed: 7 })
    expect(picked).toHaveLength(5)
    expect(new Set(picked.map((i) => i.key)).size).toBe(5)
    expect(picked.every((i) => KEYS.includes(i.key))).toBe(true)
  })
  it('gives the same sample for the same seed whatever order Jira returns', () => {
    const a = sampleIssues(issues(KEYS), { count: 5, seed: 7 }).map((i) => i.key)
    const b = sampleIssues(issues([...KEYS].reverse()), { count: 5, seed: 7 }).map((i) => i.key)
    expect(a).toEqual(b)
  })
  it('varies with the seed', () => {
    const samples = new Set([1, 2, 3, 4, 5, 6].map((seed) => sampleIssues(issues(KEYS), { count: 3, seed }).map((i) => i.key).join()))
    expect(samples.size).toBeGreaterThan(1)
  })
  it('takes the whole population, in key order, when count exceeds it', () => {
    expect(sampleIssues(issues(KEYS), { count: 99, seed: 1 }).map((i) => i.key).sort()).toEqual([...KEYS].sort())
  })
  it('returns [] for an empty population and does not mutate its input', () => {
    expect(sampleIssues([], { count: 5, seed: 1 })).toEqual([])
    const input = issues(KEYS)
    const before = input.map((i) => i.key)
    sampleIssues(input, { count: 3, seed: 1 })
    expect(input.map((i) => i.key)).toEqual(before)
  })
})

describe('parseSeed', () => {
  it('accepts a non-negative integer below 2^32', () => {
    expect(parseSeed('0')).toEqual({ seed: 0 })
    expect(parseSeed('4294967295')).toEqual({ seed: 4294967295 })
  })
  it('rejects anything else', () => {
    for (const bad of ['-1', '1.5', 'abc', '', '4294967296']) expect(parseSeed(bad).error).toMatch(/seed/)
  })
})
