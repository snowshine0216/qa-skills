import { describe, it, expect } from 'vitest'
import { queueUrlFromLocation } from '../../lib/queue-url/queueUrl.mjs'

const BASE = 'http://ci.example.com:8080'

describe('queueUrlFromLocation', () => {
  it('returns an absolute Location unchanged', () => {
    expect(queueUrlFromLocation('http://ci/queue/item/99/', BASE)).toBe('http://ci/queue/item/99/')
  })

  it('resolves a root-relative Location against the CI base URL', () => {
    expect(queueUrlFromLocation('/queue/item/99/', BASE)).toBe('http://ci.example.com:8080/queue/item/99/')
  })

  it('resolves a relative Location against the CI base URL', () => {
    expect(queueUrlFromLocation('queue/item/99/', BASE)).toBe('http://ci.example.com:8080/queue/item/99/')
  })

  it('returns null when Location is missing', () => {
    expect(queueUrlFromLocation(null, BASE)).toBeNull()
    expect(queueUrlFromLocation(undefined, BASE)).toBeNull()
  })

  it('returns null when Location is empty or whitespace', () => {
    expect(queueUrlFromLocation('', BASE)).toBeNull()
    expect(queueUrlFromLocation('   ', BASE)).toBeNull()
  })
})
