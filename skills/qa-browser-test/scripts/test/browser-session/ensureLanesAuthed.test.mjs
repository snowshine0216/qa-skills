// skills/qa-browser-test/scripts/test/browser-session/ensureLanesAuthed.test.mjs
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ensureLanesAuthed } from '../../lib/browser-session/ensureLanesAuthed.mjs'
import { classifyLaneOrigin, buildAuthPlan } from '../../lib/browser-session/ensureLanesAuthedPlan.mjs'
import { deriveLaneSessionName } from '../../lib/browser-session/sessionName.mjs'

const APP_URL = 'https://tec.labs/MicroStrategyLibrary'
const DASHBOARD_HREF = `${APP_URL}/#/dashboards`
const LOGIN_HREF = `${APP_URL}/auth/ui/loginPage`

function baseEnv(overrides = {}) {
  return {
    QA_APP_URL: APP_URL,
    QA_LIBRARY_DEFAULT_USER: 'mstr1',
    QA_LIBRARY_DEFAULT_PASS: 'default-pw',
    ...overrides,
  }
}

function parallelEnv(overrides = {}) {
  return baseEnv({
    QA_LANE_1_USER: 'alice', QA_LANE_1_PASS: 'alice-pw',
    QA_LANE_2_USER: 'bob', QA_LANE_2_PASS: 'bob-pw',
    ...overrides,
  })
}

// Extracts the -s=<session> flag from a runCli argv, or null (e.g. the global `list` call).
function sessionOf(args) {
  const flag = args.find((a) => a.startsWith('-s='))
  return flag ? flag.slice(3) : null
}

function isHrefEval(args) {
  return args.includes('eval') && String(args[args.length - 1]).includes('location.href')
}
function isLoginDetectEval(args) {
  return args.includes('eval') && String(args[args.length - 1]).includes('querySelector')
}

// A minimal stub: every lane's login form is "detected" (so the fill sequence always
// runs), every fill/key/goto/open succeeds, and the final href per session comes from
// `hrefBySession` (defaulting to the dashboard href — i.e. authed).
function makeStubRunCli({ hrefBySession = {}, onCall } = {}) {
  return async (args) => {
    onCall?.(args)
    if (args[0] === 'list') return { code: 0, stdout: '', stderr: '' }
    if (isLoginDetectEval(args)) return { code: 0, stdout: 'true\n', stderr: '' }
    if (isHrefEval(args)) {
      const session = sessionOf(args)
      const href = hrefBySession[session] ?? DASHBOARD_HREF
      return { code: 0, stdout: `${href}\n`, stderr: '' }
    }
    return { code: 0, stdout: '', stderr: '' }
  }
}

describe('classifyLaneOrigin (pure)', () => {
  it('authed: final href on the app origin, not a login page', () => {
    expect(classifyLaneOrigin(DASHBOARD_HREF, APP_URL)).toEqual({ status: 'authed', final_origin: 'https://tec.labs' })
  })

  it('failed: final href matches a login-page marker even when same-origin', () => {
    const result = classifyLaneOrigin(LOGIN_HREF, APP_URL)
    expect(result.status).toBe('failed')
    expect(result.error).toMatch(/login page/i)
  })

  it('failed: final href on a different origin entirely', () => {
    const result = classifyLaneOrigin('https://evil.example/#/x', APP_URL)
    expect(result.status).toBe('failed')
    expect(result.error).toMatch(/does not match app origin/i)
  })

  it('failed: no href observed', () => {
    expect(classifyLaneOrigin('', APP_URL)).toEqual({ status: 'failed', final_origin: null, error: 'no href observed after the login attempt' })
  })

  it('failed: href is not a valid URL', () => {
    const result = classifyLaneOrigin('not-a-url', APP_URL)
    expect(result.status).toBe('failed')
    expect(result.final_origin).toBeNull()
  })
})

describe('buildAuthPlan (pure)', () => {
  it('parallel mode: one target per resolved lane account', () => {
    const decision = { mode: 'parallel', lanes: [{ lane: 1, user: 'alice', passVar: 'QA_LANE_1_PASS' }, { lane: 2, user: 'bob', passVar: 'QA_LANE_2_PASS' }] }
    const plan = buildAuthPlan('/tmp/run-123', decision, {})
    expect(plan).toEqual([
      { lane: 1, session: deriveLaneSessionName('/tmp/run-123', 1), user: 'alice', passVar: 'QA_LANE_1_PASS' },
      { lane: 2, session: deriveLaneSessionName('/tmp/run-123', 2), user: 'bob', passVar: 'QA_LANE_2_PASS' },
    ])
  })

  it('serial / serial-fallback mode: exactly one target, the default account on lane 1', () => {
    const env = { QA_LIBRARY_DEFAULT_USER: 'mstr1' }
    expect(buildAuthPlan('/tmp/run-123', { mode: 'serial' }, env)).toEqual([
      { lane: 1, session: deriveLaneSessionName('/tmp/run-123', 1), user: 'mstr1', passVar: 'QA_LIBRARY_DEFAULT_PASS' },
    ])
    expect(buildAuthPlan('/tmp/run-123', { mode: 'serial-fallback', reason: {} }, env)).toEqual([
      { lane: 1, session: deriveLaneSessionName('/tmp/run-123', 1), user: 'mstr1', passVar: 'QA_LIBRARY_DEFAULT_PASS' },
    ])
  })
})

describe('ensureLanesAuthed (I/O, stubbed runCli)', () => {
  let runDir

  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'ela-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('success path: all lanes authed, with final origins on the app origin', async () => {
    const runCli = makeStubRunCli({})
    const result = await ensureLanesAuthed({ runDir, envInfo: parallelEnv(), lanes: 2, runCli })
    expect(result.mode).toBe('parallel')
    expect(result.lanes).toHaveLength(2)
    for (const lane of result.lanes) {
      expect(lane.status).toBe('authed')
      expect(lane.final_origin).toBe('https://tec.labs')
      expect(lane.error).toBeUndefined()
    }
    expect(typeof result.checked_at).toBe('number')
  })

  it('a lane landing on /auth/ui/login is reported failed with a machine-readable error', async () => {
    const s2 = deriveLaneSessionName(runDir, 2)
    const runCli = makeStubRunCli({ hrefBySession: { [s2]: LOGIN_HREF } })
    const result = await ensureLanesAuthed({ runDir, envInfo: parallelEnv(), lanes: 2, runCli })
    const lane1 = result.lanes.find((l) => l.lane === 1)
    const lane2 = result.lanes.find((l) => l.lane === 2)
    expect(lane1.status).toBe('authed')
    expect(lane2.status).toBe('failed')
    expect(lane2.error).toMatch(/login page/i)
    expect(lane2.session).toBe(s2)
  })

  it('serial-fallback mode (from resolveLaneAccounts) authenticates a single default-account lane and warns loudly', async () => {
    const env = baseEnv({ QA_LANE_1_USER: 'alice', QA_LANE_1_PASS: 'alice-pw' }) // QA_LANE_2_* missing -> fallback
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const runCli = makeStubRunCli({})
    const result = await ensureLanesAuthed({ runDir, envInfo: env, lanes: 2, runCli })
    expect(result.mode).toBe('serial-fallback')
    expect(result.lanes).toHaveLength(1)
    expect(result.lanes[0]).toMatchObject({ lane: 1, user: 'mstr1', status: 'authed' })
    expect(warnSpy).toHaveBeenCalledTimes(1)
    expect(warnSpy.mock.calls[0][0]).toMatch(/serial/i)
    warnSpy.mockRestore()
  })

  it('writes <runDir>/lane_auth.json atomically with content identical to the return value', async () => {
    const runCli = makeStubRunCli({})
    const result = await ensureLanesAuthed({ runDir, envInfo: parallelEnv(), lanes: 2, runCli })
    const onDisk = JSON.parse(readFileSync(join(runDir, 'lane_auth.json'), 'utf8'))
    expect(onDisk).toEqual(result)
  })

  it('never leaks a planted sentinel password into the result, the file, or a runCli diagnostic capture', async () => {
    const SENTINEL = 'S3ntinel-Sup3r-Secret!!'
    const env = parallelEnv({ QA_LANE_2_PASS: SENTINEL })
    const s2 = deriveLaneSessionName(runDir, 2)
    const seenArgs = []
    const runCli = makeStubRunCli({
      hrefBySession: { [s2]: LOGIN_HREF }, // lane 2 fails — the diagnostic-capture path
      onCall: (args) => seenArgs.push(args),
    })

    const result = await ensureLanesAuthed({ runDir, envInfo: env, lanes: 2, runCli })
    const lane2 = result.lanes.find((l) => l.lane === 2)
    expect(lane2.status).toBe('failed')

    expect(JSON.stringify(result)).not.toContain(SENTINEL)
    const onDisk = readFileSync(join(runDir, 'lane_auth.json'), 'utf8')
    expect(onDisk).not.toContain(SENTINEL)

    // Sanity: the stub really did receive the real password as a fill argument (otherwise
    // the assertions above would be vacuously true) — it just must never be echoed back
    // into anything ensureLanesAuthed returns or persists.
    expect(seenArgs.some((args) => args.includes(SENTINEL))).toBe(true)
  })

  it('attempts the login sequence exactly once per lane, even for a lane that ends up failed', async () => {
    const s1 = deriveLaneSessionName(runDir, 1)
    const s2 = deriveLaneSessionName(runDir, 2)
    const loginDetectCallsBySession = { [s1]: 0, [s2]: 0 }
    const runCli = makeStubRunCli({
      hrefBySession: { [s2]: LOGIN_HREF },
      onCall: (args) => {
        if (isLoginDetectEval(args)) loginDetectCallsBySession[sessionOf(args)] += 1
      },
    })
    await ensureLanesAuthed({ runDir, envInfo: parallelEnv(), lanes: 2, runCli })
    expect(loginDetectCallsBySession[s1]).toBe(1)
    expect(loginDetectCallsBySession[s2]).toBe(1)
  })

  it('serializes lane auth — never runs two lanes concurrently (call order proves it)', async () => {
    const s1 = deriveLaneSessionName(runDir, 1)
    const s2 = deriveLaneSessionName(runDir, 2)
    const order = []
    let inFlight = 0
    let maxInFlight = 0
    const runCli = async (args) => {
      if (args[0] === 'list') {
        inFlight += 1
        maxInFlight = Math.max(maxInFlight, inFlight)
        order.push('start')
      }
      // Force a real async yield window — if the implementation ever kicked off lane k+1
      // (e.g. via Promise.all) before awaiting lane k, its `list` call would land here
      // while lane k's own promise chain is still pending, bumping inFlight above 1.
      await new Promise((resolve) => setTimeout(resolve, 2))
      if (isLoginDetectEval(args)) return { code: 0, stdout: 'true\n', stderr: '' }
      if (isHrefEval(args)) {
        inFlight -= 1
        order.push(`end:${sessionOf(args)}`)
        return { code: 0, stdout: `${DASHBOARD_HREF}\n`, stderr: '' }
      }
      return { code: 0, stdout: '', stderr: '' }
    }
    await ensureLanesAuthed({ runDir, envInfo: parallelEnv(), lanes: 2, runCli })
    expect(maxInFlight).toBe(1)
    expect(order).toEqual(['start', `end:${s1}`, 'start', `end:${s2}`])
  })

  it('throws when envInfo is missing (explicit dependency, not a silent default)', async () => {
    await expect(ensureLanesAuthed({ runDir, lanes: 1, runCli: makeStubRunCli({}) })).rejects.toThrow(/envInfo is required/)
  })

  it('throws when lanes is not an integer (explicit dependency, not a silent default)', async () => {
    await expect(ensureLanesAuthed({ runDir, envInfo: baseEnv(), runCli: makeStubRunCli({}) })).rejects.toThrow(/lanes must be an integer/)
  })

  it('throws when QA_APP_URL is missing from envInfo', async () => {
    const { QA_APP_URL, ...envWithoutUrl } = baseEnv()
    await expect(ensureLanesAuthed({ runDir, envInfo: envWithoutUrl, lanes: 1, runCli: makeStubRunCli({}) })).rejects.toThrow(/QA_APP_URL/)
  })

  it('a lane with blank default credentials fails structurally without calling runCli', async () => {
    const env = { QA_APP_URL: APP_URL, QA_LIBRARY_DEFAULT_USER: '', QA_LIBRARY_DEFAULT_PASS: '' }
    const calls = []
    const runCli = async (args) => { calls.push(args); return { code: 0, stdout: '', stderr: '' } }
    const result = await ensureLanesAuthed({ runDir, envInfo: env, lanes: 1, runCli })
    expect(result.lanes[0].status).toBe('failed')
    expect(result.lanes[0].error).toMatch(/missing credentials/i)
    expect(calls).toHaveLength(0)
  })
})
