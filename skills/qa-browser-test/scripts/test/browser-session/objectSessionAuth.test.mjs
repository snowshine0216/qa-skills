import { describe, expect, it } from 'vitest'
import { authenticateObjectSessions, buildObjectAuthPlan, closeObjectSessions, closeObjectSessionBeforeRetry } from '../../lib/browser-session/objectSessionAuth.mjs'

describe('buildObjectAuthPlan', () => {
  it('keeps byte-compatible shared-base authentication in serial mode', () => {
    expect(buildObjectAuthPlan('/runs/R', 1, { QA_LIBRARY_DEFAULT_USER: 'default-user' })).toEqual([
      { lane: 1, session: 'qa-R', user: 'default-user', passVar: 'QA_LIBRARY_DEFAULT_PASS' },
    ])
  })

  it('uses oN sessions and QA_LIBRARY_DEFAULT_USER for every Stage 5 lane', () => {
    expect(buildObjectAuthPlan('/runs/R', 2, { QA_LIBRARY_DEFAULT_USER: 'default-user' })).toEqual([
      { lane: 1, session: 'qa-R-o1', user: 'default-user', passVar: 'QA_LIBRARY_DEFAULT_PASS' },
      { lane: 2, session: 'qa-R-o2', user: 'default-user', passVar: 'QA_LIBRARY_DEFAULT_PASS' },
    ])
  })

  it('can authenticate only the newly-free object lane', () => {
    expect(buildObjectAuthPlan('/runs/R', 2, { QA_LIBRARY_DEFAULT_USER: 'default-user' }, [1])).toEqual([
      { lane: 1, session: 'qa-R-o1', user: 'default-user', passVar: 'QA_LIBRARY_DEFAULT_PASS' },
    ])
  })
})

describe('authenticateObjectSessions', () => {
  it('threads the owner to the default authentication runner', async () => {
    const seen = []
    const runCli = async (args, options) => {
      seen.push(options)
      if (args.some((arg) => arg.includes('querySelector'))) return { code: 0, stdout: 'false\n', stderr: '' }
      if (args.some((arg) => arg.includes('location.href'))) return { code: 0, stdout: '"https://example.test/app"\n', stderr: '' }
      return { code: 0, stdout: '', stderr: '' }
    }
    await authenticateObjectSessions({
      runDir: '/runs/R', laneCount: 1, sessionOwnerDir: '/checkout', runCli,
      envInfo: {
        QA_APP_URL: 'https://example.test/app', QA_LIBRARY_DEFAULT_USER: 'default-user',
        QA_LIBRARY_DEFAULT_PASS: 'sentinel',
      },
    })
    expect(seen.length).toBeGreaterThan(0)
    expect(seen.every((options) => options?.cwd === '/checkout')).toBe(true)
  })
  it('serially opens/authenticates oN sessions before creation work overlaps', async () => {
    let inFlight = 0
    let maximum = 0
    const order = []
    const authenticateSession = async (target) => {
      inFlight += 1
      maximum = Math.max(maximum, inFlight)
      order.push(`start:${target.session}`)
      await Promise.resolve()
      order.push(`end:${target.session}`)
      inFlight -= 1
      return { ...target, status: 'authed' }
    }

    const result = await authenticateObjectSessions({
      runDir: '/runs/R', laneCount: 2,
      envInfo: { QA_LIBRARY_DEFAULT_USER: 'default-user', QA_LIBRARY_DEFAULT_PASS: 'sentinel' },
      authenticateSession,
    })

    expect(maximum).toBe(1)
    expect(order).toEqual(['start:qa-R-o1', 'end:qa-R-o1', 'start:qa-R-o2', 'end:qa-R-o2'])
    expect(result.every((entry) => entry.user === 'default-user')).toBe(true)
  })

  it('fails closed when an object session is not authenticated', async () => {
    await expect(authenticateObjectSessions({
      runDir: '/runs/R', laneCount: 1,
      envInfo: { QA_LIBRARY_DEFAULT_USER: 'default-user' },
      authenticateSession: async (target) => ({ ...target, status: 'failed' }),
    })).rejects.toMatchObject({ code: 'OBJECT_SESSION_AUTH_FAILED' })
  })
})

describe('object session closure', () => {
  it('threads the exact owner through completion and retry closure', async () => {
    const seen = []
    const close = async (input) => { seen.push(input); return { ok: true, gone: true } }
    await closeObjectSessions({ runDir: '/runs/R', laneCount: 1, sessionOwnerDir: '/checkout', close })
    await closeObjectSessionBeforeRetry({ runDir: '/runs/R', laneNumber: 1, sessionOwnerDir: '/checkout', close })
    expect(seen).toEqual([
      { session: 'qa-R', sessionOwnerDir: '/checkout' },
      { session: 'qa-R', sessionOwnerDir: '/checkout' },
    ])
  })

  it('closes the shared base session in serial mode', async () => {
    const seen = []
    await closeObjectSessions({
      runDir: '/runs/R', laneCount: 1,
      close: async ({ session }) => { seen.push(session); return { ok: true, gone: true } },
    })
    expect(seen).toEqual(['qa-R'])
  })

  it('closes and verifies every oN session at Stage 5 completion', async () => {
    const seen = []
    const close = async ({ session }) => { seen.push(session); return { ok: true, gone: true } }
    const result = await closeObjectSessions({ runDir: '/runs/R', laneCount: 2, close })
    expect(seen).toEqual(['qa-R-o1', 'qa-R-o2'])
    expect(result.every((entry) => entry.ok && entry.gone)).toBe(true)
  })

  it('fails closed when any completion session is not verified gone', async () => {
    const close = async ({ session }) => session.endsWith('o2')
      ? { ok: false, gone: false }
      : { ok: true, gone: true }
    await expect(closeObjectSessions({
      runDir: '/runs/R', sessions: ['qa-R-o1', 'qa-R-o2'], close,
    })).rejects.toMatchObject({ code: 'SESSION_NOT_GONE', session: 'qa-R-o2' })
  })

  it('refuses canonical-path retry until the prior oN session is verified gone', async () => {
    const close = async () => ({ ok: false, gone: false, reason: 'session_still_listed' })
    await expect(closeObjectSessionBeforeRetry({ runDir: '/runs/R', laneNumber: 1, close }))
      .rejects.toMatchObject({ code: 'SESSION_NOT_GONE' })
  })
})
