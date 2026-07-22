import { describe, expect, it } from 'vitest'
import { canonicalLeanJson, sha256Bytes } from '../canonical-json.mjs'

describe('canonicalLeanJson', () => {
  it('sorts object keys recursively, preserves array order, and writes one LF', () => {
    expect(canonicalLeanJson({ z: 1, a: { y: 2, x: 3 }, rows: [{ b: 2, a: 1 }] }))
      .toBe('{"a":{"x":3,"y":2},"rows":[{"a":1,"b":2}],"z":1}\n')
  })

  it('hashes canonical bytes deterministically', () => {
    expect(sha256Bytes(canonicalLeanJson({ b: 2, a: 1 })))
      .toBe(sha256Bytes(canonicalLeanJson({ a: 1, b: 2 })))
  })
})
