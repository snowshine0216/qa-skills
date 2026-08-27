import { describe, expect, it } from 'vitest'
import { join } from 'node:path'
import { dispatchIdentity } from '../../lib/dispatch-control/dispatchAttemptIdentity.mjs'
import {
  runtimeBindingPath, terminationReceiptPath, terminationRequestPath,
} from '../../lib/dispatch-control/runtimeTerminationContract.mjs'
import { REQUEST_A, REQUEST_B } from './runtimeTerminationFixtures.mjs'

describe('dispatchIdentity', () => {
  it('returns the stable immutable identity for one exact attempt', () => {
    const input = Object.freeze({
      kind: 'scenario', unitId: 'scenario-17', generation: 2, requestDigest: REQUEST_A,
    })
    const first = dispatchIdentity(input)
    expect(dispatchIdentity(input)).toEqual(first)
    expect(first).toEqual({
      kind: 'scenario', unit_id: 'scenario-17', generation: 2,
      dispatch_id: 'dispatch-07b41530a378ad10ec608d3b',
      dispatch_digest: 'fcc8c772604beaba655012ad04d4efd3caeb48a8a789ac0af47a8f6787816400',
      request_digest: REQUEST_A,
    })
    expect(Object.isFrozen(first)).toBe(true)
  })

  it.each([
    ['kind', { kind: 'object' }], ['unit', { unitId: 'scenario-18' }],
    ['generation', { generation: 3 }], ['request digest', { requestDigest: REQUEST_B }],
  ])('changes both dispatch coordinates when the %s changes', (_label, change) => {
    const base = { kind: 'scenario', unitId: 'scenario-17', generation: 2, requestDigest: REQUEST_A }
    const before = dispatchIdentity(base)
    const after = dispatchIdentity({ ...base, ...change })
    expect(after.dispatch_id).not.toBe(before.dispatch_id)
    expect(after.dispatch_digest).not.toBe(before.dispatch_digest)
  })

  it.each([
    [{ kind: 'file' }, 'DISPATCH_KIND_INVALID'], [{ unitId: '.' }, 'DISPATCH_UNIT_ID_INVALID'],
    [{ unitId: '../scenario-17' }, 'DISPATCH_UNIT_ID_INVALID'],
    [{ unitId: 'scenario/17' }, 'DISPATCH_UNIT_ID_INVALID'],
    [{ generation: 0 }, 'DISPATCH_GENERATION_INVALID'],
    [{ generation: 1.5 }, 'DISPATCH_GENERATION_INVALID'],
    [{ requestDigest: 'ABC' }, 'DISPATCH_DIGEST_INVALID'],
  ])('rejects an invalid attempt coordinate %#', (change, code) => {
    const input = { kind: 'scenario', unitId: 'scenario-17', generation: 2, requestDigest: REQUEST_A }
    expect(() => dispatchIdentity({ ...input, ...change })).toThrow(new RegExp(code))
  })
})

describe('termination contract paths', () => {
  it.each([
    ['runtime binding', runtimeBindingPath, 'runtime-bindings'],
    ['termination request', terminationRequestPath, 'termination-requests'],
    ['termination receipt', terminationReceiptPath, 'termination-receipts'],
  ])('builds the deterministic canonical %s path', (_label, pathOf, collection) => {
    const input = {
      runDir: '/tmp/qbt-run', kind: 'standalone_file', unitId: 'fixture.csv', generation: 3,
    }
    expect(pathOf(input)).toBe(join(
      input.runDir, 'dispatch', collection, 'standalone_file', 'fixture.csv', 'attempt-3.json',
    ))
  })

  it.each([
    ['runDir', ''], ['runDir', '.'], ['runDir', '/'], ['runDir', '/tmp/run/../escape'],
    ['runDir', '/tmp/qbt-run/'], ['kind', 'standalone'], ['unitId', '.'], ['unitId', '..'],
    ['unitId', '../unit'], ['unitId', 'a/b'], ['generation', 0],
  ])('rejects unsafe %s value %j consistently', (field, value) => {
    const input = { runDir: '/tmp/qbt-run', kind: 'scenario', unitId: 'scenario-17', generation: 2 }
    for (const pathOf of [runtimeBindingPath, terminationRequestPath, terminationReceiptPath]) {
      expect(() => pathOf({ ...input, [field]: value })).toThrow()
    }
  })
})
