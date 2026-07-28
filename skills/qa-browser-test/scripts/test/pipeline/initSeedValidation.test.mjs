// skills/qa-browser-test/scripts/test/pipeline/initSeedValidation.test.mjs
import { describe, it, expect } from 'vitest'
import { RECOGNIZED_SEED_KEYS, isMatrixSeed, assertSeedShape } from '../../lib/pipeline/initSeedValidation.mjs'

describe('RECOGNIZED_SEED_KEYS', () => {
  it('lists exactly the seven top-level arrays Stage 1 accepts, in order', () => {
    expect(RECOGNIZED_SEED_KEYS).toEqual([
      'dashboards', 'personal_views', 'documents', 'users',
      'standalone_files', 'strategy_objects', 'objects',
    ])
  })
})

describe('isMatrixSeed', () => {
  it('is true only when the version AND the objects array are both present', () => {
    expect(isMatrixSeed({ schema_version: 'sub-object-v1', objects: [] })).toBe(true)
    // A manifest claiming the version without objects[] is NOT a matrix — it falls
    // through to the legacy recognized-key rule like any other object.
    expect(isMatrixSeed({ schema_version: 'sub-object-v1' })).toBe(false)
    expect(isMatrixSeed({ objects: [] })).toBe(false)
    expect(isMatrixSeed({ schema_version: 'sub-object-v2', objects: [] })).toBe(false)
  })

  it('is false rather than throwing for non-object input', () => {
    for (const raw of [null, undefined, 'x', 7, []]) expect(isMatrixSeed(raw)).toBe(false)
  })
})

describe('assertSeedShape', () => {
  it('accepts a legacy seed with one non-empty recognized array', () => {
    expect(() => assertSeedShape({ dashboards: [{ name: 'DSH_A' }] })).not.toThrow()
  })

  it('accepts a sub-object-v1 matrix even with an EMPTY objects array', () => {
    // The matrix branch short-circuits the "non-empty array" rule; parseMatrix is
    // what judges matrix contents, not this function.
    expect(() => assertSeedShape({ schema_version: 'sub-object-v1', objects: [] })).not.toThrow()
  })

  it.each([
    ['null', null, 'null'],
    ['an array', [], 'array'],
    ['a string', 'seed', 'string'],
    ['a number', 7, 'number'],
  ])('rejects %s and names the type it got', (_label, raw, typeWord) => {
    expect(() => assertSeedShape(raw)).toThrow(/Stage 1: --objects-to-create must be a JSON object/)
    expect(() => assertSeedShape(raw)).toThrow(new RegExp(`got: ${typeWord}$`))
  })

  it('rejects an object with no recognized array and lists the keys it did find', () => {
    expect(() => assertSeedShape({ foo: 'bar', baz: 1 }))
      .toThrow(/no recognized top-level array.*Found keys: foo, baz/s)
  })

  it('reports "(none)" for an empty object rather than a trailing empty list', () => {
    expect(() => assertSeedShape({})).toThrow(/Found keys: \(none\)/)
  })

  it('rejects recognized keys that are present but EMPTY', () => {
    // An empty dashboards[] is a seed that provisions nothing; treating it as valid
    // would send an empty manifest all the way into Stage 2.
    expect(() => assertSeedShape({ dashboards: [], users: [] })).toThrow(/no recognized top-level array/)
  })

  it('rejects a recognized key holding a non-array', () => {
    expect(() => assertSeedShape({ dashboards: { name: 'DSH_A' } })).toThrow(/no recognized top-level array/)
  })

  it('names every recognized key in the rejection message, so the fix is readable', () => {
    let message = ''
    try { assertSeedShape({ foo: 1 }) } catch (err) { message = err.message }
    for (const key of RECOGNIZED_SEED_KEYS) expect(message).toContain(key)
    expect(message).toContain('schema_version "sub-object-v1"')
  })
})
