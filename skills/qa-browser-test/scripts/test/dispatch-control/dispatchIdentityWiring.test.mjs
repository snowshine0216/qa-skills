import { describe, expect, it } from 'vitest'
import { buildDispatchRequest } from '../../../../../lib/dispatchEnvelope.mjs'
import {
  dispatchEvidencePaths,
  normalizeDispatchKind,
  stampDispatchAttempt,
  validateStampedDispatchAttempt,
} from '../../lib/dispatch-control/dispatchRequestIdentity.mjs'

const request = (generation = 1) => ({
  ...buildDispatchRequest({
    agentName: 'qa-scenario-executor',
    args: { task: 'execute exactly one scenario', output_file: '/run/result.json' },
  }),
  generation,
})

describe('dispatch request identity wiring', () => {
  it('stamps one stable exact identity before spawn and changes it for a retry', () => {
    const first = stampDispatchAttempt(request(), {
      kind: 'scenario', unitId: 'scenario-01', generation: 1,
    })
    const rebuilt = stampDispatchAttempt(request(), {
      kind: 'scenario', unitId: 'scenario-01', generation: 1,
    })
    const retry = stampDispatchAttempt(request(2), {
      kind: 'scenario', unitId: 'scenario-01', generation: 2,
    })

    expect(rebuilt.dispatch_identity).toEqual(first.dispatch_identity)
    expect(retry.dispatch_identity.dispatch_id).not.toBe(first.dispatch_identity.dispatch_id)
    expect(first.dispatch_identity).toMatchObject({
      kind: 'scenario', unit_id: 'scenario-01', generation: 1,
    })
    expect(first).not.toBe(request())
  })

  it('normalizes legacy standalone at the request boundary and exposes canonical evidence paths', () => {
    expect(normalizeDispatchKind('standalone')).toBe('standalone_file')
    const stamped = stampDispatchAttempt(request(), {
      kind: 'standalone', unitId: 'fixture.csv', generation: 1, runDir: '/run',
    })
    expect(stamped.dispatch_identity.kind).toBe('standalone_file')
    expect(dispatchEvidencePaths('/run', stamped.dispatch_identity)).toEqual({
      runtime_binding_path: '/run/dispatch/runtime-bindings/standalone_file/fixture.csv/attempt-1.json',
      termination_request_path: '/run/dispatch/termination-requests/standalone_file/fixture.csv/attempt-1.json',
      termination_receipt_path: '/run/dispatch/termination-receipts/standalone_file/fixture.csv/attempt-1.json',
    })
    expect(stamped.dispatch_evidence).toEqual(dispatchEvidencePaths('/run', stamped.dispatch_identity))
  })

  it('covers the executor role and rejects an embedded identity after semantic mutation', () => {
    const stamped = stampDispatchAttempt(request(), {
      kind: 'scenario', unitId: 'scenario-01', generation: 1,
    })
    const changedRole = stampDispatchAttempt({
      ...request(), dispatch: { ...request().dispatch, agentName: 'qa-object-creator' },
    }, { kind: 'scenario', unitId: 'scenario-01', generation: 1 })
    expect(changedRole.dispatch_identity.dispatch_id).not.toBe(stamped.dispatch_identity.dispatch_id)
    expect(() => validateStampedDispatchAttempt({
      ...stamped,
      dispatch: { ...stamped.dispatch, args: { ...stamped.dispatch.args, task: 'mutated task' } },
    })).toThrowError(expect.objectContaining({ code: 'DISPATCH_IDENTITY_INVALID' }))
    expect(validateStampedDispatchAttempt({
      ...stamped, scenario_id: 'incidental-index-hint', parallel: true,
    })).toEqual(stamped.dispatch_identity)
    expect(() => validateStampedDispatchAttempt({ ...stamped, generation: 2 }))
      .toThrowError(expect.objectContaining({ code: 'DISPATCH_IDENTITY_INVALID' }))
  })
})
