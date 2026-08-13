import { describe, expect, it } from 'vitest'
import {
  buildDispatchRequest,
  dispatchOf,
  withCanonicalDispatch,
} from '../dispatchEnvelope.mjs'

describe('dispatchOf', () => {
  it('returns request.dispatch when present', () => {
    const envelope = { agentName: 'qa-reviewer', args: { task: 'review' } }
    expect(dispatchOf({ dispatch: envelope })).toBe(envelope)
  })

  it('falls back to request.openclaw when dispatch is absent', () => {
    const envelope = { agentName: 'qa-reviewer', args: { task: 'review' } }
    expect(dispatchOf({ openclaw: envelope })).toBe(envelope)
  })

  it('returns {} when neither envelope is present, so .args is safe with ??', () => {
    expect(dispatchOf({})).toEqual({})
    expect(dispatchOf(undefined)).toEqual({})
    expect(dispatchOf(null)).toEqual({})
    expect(dispatchOf({}).args).toBeUndefined()
    expect(dispatchOf({}).args ?? {}).toEqual({})
  })

  it('lets dispatch win when both envelopes are present', () => {
    const dispatch = { args: { task: 'canonical' } }
    const openclaw = { args: { task: 'alias' } }
    expect(dispatchOf({ dispatch, openclaw })).toBe(dispatch)
  })
})

describe('buildDispatchRequest', () => {
  it('emits a dispatch envelope with args and no openclaw key', () => {
    const request = buildDispatchRequest({ args: { task: 'review', output_file: 'out.md' } })
    expect(request).toEqual({
      dispatch: { args: { task: 'review', output_file: 'out.md' } },
    })
    expect(request).not.toHaveProperty('openclaw')
  })

  it('includes agentName, env, and requires_env only when provided', () => {
    expect(buildDispatchRequest({
      agentName: 'qa-reviewer',
      args: { task: 'review' },
      env: { FOO: '1' },
      requires_env: ['FOO'],
    })).toEqual({
      dispatch: {
        agentName: 'qa-reviewer',
        args: { task: 'review' },
        env: { FOO: '1' },
        requires_env: ['FOO'],
      },
    })
  })

  it('defaults args to {} so writers can omit it', () => {
    expect(buildDispatchRequest({ agentName: 'qa-reviewer' })).toEqual({
      dispatch: { agentName: 'qa-reviewer', args: {} },
    })
  })
})

describe('withCanonicalDispatch', () => {
  it('copies openclaw onto dispatch without mutating the input', () => {
    const request = { scenario_id: 'u1', openclaw: { args: { task: 'run' } } }
    const snapshot = structuredClone(request)

    const canonical = withCanonicalDispatch(request)

    expect(canonical.dispatch).toEqual({ args: { task: 'run' } })
    expect(canonical.scenario_id).toBe('u1')
    expect(dispatchOf(canonical)).toEqual({ args: { task: 'run' } })
    expect(request).toEqual(snapshot)
    expect(request).not.toHaveProperty('dispatch')
  })

  it('keeps an existing dispatch envelope instead of overwriting it from openclaw', () => {
    const request = {
      dispatch: { args: { task: 'canonical' } },
      openclaw: { args: { task: 'alias' } },
    }
    expect(withCanonicalDispatch(request).dispatch).toEqual({ args: { task: 'canonical' } })
  })

  it('gives an empty request a dispatch envelope of {}', () => {
    expect(withCanonicalDispatch({})).toEqual({ dispatch: {} })
  })
})
