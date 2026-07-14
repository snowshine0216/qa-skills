import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const MAP = JSON.parse(readFileSync(resolve(SKILL_ROOT, 'references', 'parity-map.json'), 'utf8'))

describe('parity-map.json BCIN-8337 entry (criterion 6)', () => {
  const entry = MAP.features['BCIN-8337']
  it('exists and is a parity-port with a non-null legacy_reference', () => {
    expect(entry).toBeTruthy()
    expect(entry.feature_type).toBe('parity-port')
    expect(entry.legacy_reference).toBeTruthy()
  })
  it('points at the capability-matrix-advanced-sort article', () => {
    expect(entry.capability_matrix).toBe('capability-matrix-advanced-sort')
  })
  it('lists legacy citation sources', () => {
    expect(Array.isArray(entry.sources)).toBe(true)
    expect(entry.sources.length).toBeGreaterThan(0)
  })
})
