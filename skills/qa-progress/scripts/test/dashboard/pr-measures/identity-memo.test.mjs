import { expect, it } from 'vitest'
import { digest } from '../../../lib/dashboard/sync/contract.mjs'
import { memoByIdentity, memoDigest } from '../../../lib/dashboard/pr-measures/identity-memo.mjs'

const envelope = () => ({ acquisition: { id: 'github-automation-prs', reader: 'r' }, items: [{ id: 'pr:1', pr: { number: 1 } }] })

it('memoDigest returns exactly the canonical digest for any parsed value', () => {
  const value = envelope()
  expect(memoDigest(value)).toBe(digest(value))
  expect(memoDigest(value)).toBe(memoDigest(value))
  expect(memoDigest(envelope())).toBe(memoDigest(envelope()))
  expect(memoDigest({ ...envelope(), items: [] })).not.toBe(memoDigest(envelope()))
  for (const primitive of [null, 'text', 3]) expect(memoDigest(primitive)).toBe(digest(primitive))
})

it('memoByIdentity computes once per object and never per equal copy', () => {
  const calls = []
  const project = memoByIdentity(value => { calls.push(value); return { size: value.items.length } })
  const value = envelope()
  expect(project(value)).toEqual({ size: 1 })
  expect(project(value)).toBe(project(value))
  expect(calls).toHaveLength(1)
  project(envelope())
  expect(calls).toHaveLength(2)
})

it('memoByIdentity never caches a failure, so invalid input fails every time', () => {
  let attempts = 0
  const strict = memoByIdentity(() => { attempts += 1; throw new Error('INVALID') })
  const value = envelope()
  expect(() => strict(value)).toThrow('INVALID')
  expect(() => strict(value)).toThrow('INVALID')
  expect(attempts).toBe(2)
})
