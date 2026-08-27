// skills/qa-browser-test/scripts/test/browser-session/ensureLanesAuthed.test.mjs
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, rmSync, readFileSync, writeFileSync, chmodSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { authenticateOneSession, ensureLanesAuthed } from '../../lib/browser-session/ensureLanesAuthed.mjs'
import { classifyLaneOrigin, buildAuthPlan } from '../../lib/browser-session/ensureLanesAuthedPlan.mjs'
import { deriveLaneSessionName, deriveSessionName } from '../../lib/browser-session/sessionName.mjs'
import { recordVerb } from '../../../../strategy-object-inventory/scripts/lib/verbs.mjs'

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

// Mirrors the private DOM-resilience selector constants inside fillCredentials
// (ensureLanesAuthed.mjs) — not exported (I/O-adjacent, not pure), so the exact literal
// strings are duplicated here to drive each fallback branch deliberately.
const USERNAME_SELECTOR = '#loginForm input[name=username]:visible, #loginForm input[name=login]:visible, #username:visible'
const USERNAME_FALLBACK_SELECTOR = 'input[name=username]:visible, input[type=text]:visible'
const PASSWORD_SELECTOR = '#loginForm input[type=password]:visible, #password:visible, input[name=password]:visible'

function isFillCall(args, selector) {
  return args[1] === 'fill' && args[2] === selector
}

// Regression (BCIN-8194 pilot): the Library login page carries THREE forms — #loginForm
// (visible) plus the hidden #miscLoginForm and #changePwdForm — so a BARE
// `input[name=username]` matches 3 nodes and `input[type=password]` matches 5, and the
// fill lands on a hidden form. Every lane then reported "still on a login page after the
// auth attempt", including a `mstr1` account that authenticates fine through the
// documented flow. skills/strategy-test/interaction-skills/login.md already documents
// this trap and the fix: scope every login fill to #loginForm.
describe('login selectors target only visible controls across Library layouts', () => {
  it('scopes old-form selectors and requires :visible on every global fallback', () => {
    const source = readFileSync(
      new URL('../../lib/browser-session/ensureLanesAuthed.mjs', import.meta.url), 'utf8',
    )
    const constants = source.split('\n').filter((l) => /^const (USERNAME|PASSWORD)\w*_SELECTOR/.test(l))
    expect(constants.length).toBeGreaterThan(0)
    for (const line of constants) {
      const value = line.slice(line.indexOf('=') + 1)
      for (const selector of value.split(',')) {
        if (!/input/.test(selector)) continue
        const normalized = selector.trim().replace(/^['"]/, '')
        expect(normalized.startsWith('#loginForm ') || normalized.includes(':visible')).toBe(true)
      }
    }
  })
})
// Membership, not last-position: every password fill now also carries `--raw` (without it
// the CLI echoes `fill('<the real password>')` into stdout), so `--submit` is no longer the
// final argument.
function isSubmitPasswordFill(args) {
  return isFillCall(args, PASSWORD_SELECTOR) && args.includes('--submit')
}
function isPlainPasswordFill(args) {
  return isFillCall(args, PASSWORD_SELECTOR) && !args.includes('--submit')
}
// The keypress command is `press`. It was `key`, which is not a command at all —
// playwright-cli exits 1 with "Unknown command: key" — so this fallback never submitted.
function isPressEnter(args) {
  return args[1] === 'press' && args[2] === 'Enter'
}

// A minimal stub: every lane's login form is "detected" (so the fill sequence always
// runs), every fill/key/goto/open succeeds, and the final href per session comes from
// `hrefBySession` (defaulting to the dashboard href — i.e. authed).
function makeStubRunCli({ hrefBySession = {}, onCall } = {}) {
  return async (args, options) => {
    onCall?.(args, options)
    if (args[0] === 'list') return { code: 0, stdout: '', stderr: '' }
    if (isLoginDetectEval(args)) return { code: 0, stdout: 'true\n', stderr: '' }
    if (isHrefEval(args)) {
      const session = sessionOf(args)
      const href = hrefBySession[session] ?? DASHBOARD_HREF
      // FIDELITY: `playwright-cli --raw eval` serializes the return value as JSON, so a
      // string href comes back WITH surrounding double quotes (verified against the real
      // binary: `"https://host/app"\n`). This stub previously emitted a BARE href, which is
      // why every lane passed here while EVERY real lane failed `final href is not a valid
      // URL` — `new URL('"https://…"')` throws. Do not "simplify" this back to a bare href.
      return { code: 0, stdout: `${JSON.stringify(href)}\n`, stderr: '' }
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

  it('pins every playwright-cli call to the explicit session owner cwd', async () => {
    const options = []
    await authenticateOneSession({
      target: { lane: 1, session: 'qa-owner', user: 'mstr1', passVar: 'QA_LIBRARY_DEFAULT_PASS' },
      appUrl: APP_URL, envInfo: baseEnv(), headless: true, configPath: '/run/config.json',
      sessionOwnerDir: '/checkout', runCli: makeStubRunCli({ onCall: (_args, opts) => options.push(opts) }),
    })
    expect(options.length).toBeGreaterThan(0)
    expect(options.every((entry) => entry?.cwd === '/checkout')).toBe(true)
  })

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

  it('authenticates a sparse lane from the caller lane-aligned inventory units', async () => {
    const repoRoot = mkdtempSync(join(tmpdir(), 'ela-inventory-'))
    const appUrl = 'https://v3-exact-lane.example/MicroStrategyLibrary'
    const lane1 = deriveLaneSessionName(runDir, 1)
    mkdirSync(join(runDir, 'context'), { recursive: true })
    try {
      for (const [name, capability] of [
        ['active-user', 'active-only'], ['replacement-user', 'replacement-only'],
      ]) {
        await recordVerb({
          repoRoot, envId: 'v3-exact-lane', scannedAt: '2026-08-25T00:00:00Z',
          object: {
            name, username: name, object_type: 'user', object_id: `${name}-id`,
            capabilities: ['login', capability, ...(name === 'active-user' ? ['replacement-only'] : [])],
            source: 'scanned', password: `${name}-password`,
          },
        })
      }
      const result = await ensureLanesAuthed({
        runDir,
        repoRoot,
        runnableUnits: [
          { id: 'replacement', required_user_capabilities: ['replacement-only'] },
          { id: 'active', required_user_capabilities: ['active-only'] },
        ],
        reservations: [{ lane: 2, unit_id: 'active', username: 'active-user' }],
        envInfo: {
          QA_APP_URL: appUrl,
          QA_LANE_1_USER: 'active-user', QA_LANE_1_PASS: 'lane-1-pass',
          QA_LANE_2_USER: 'replacement-user', QA_LANE_2_PASS: 'lane-2-pass',
        },
        lanes: 2,
        onlyLanes: [1],
        runCli: makeStubRunCli({ hrefBySession: { [lane1]: `${appUrl}/#/dashboards` } }),
      })

      expect(result.lanes).toEqual([
        expect.objectContaining({ lane: 1, user: 'replacement-user', status: 'authed' }),
      ])
    } finally {
      rmSync(repoRoot, { recursive: true, force: true })
    }
  })

  it('authenticates free w1 while preserving an active w5 reservation and empty middle lanes', async () => {
    const repoRoot = mkdtempSync(join(tmpdir(), 'ela-lane-five-'))
    const appUrl = 'https://v3-lane-five.example/MicroStrategyLibrary'
    const lane1 = deriveLaneSessionName(runDir, 1)
    mkdirSync(join(runDir, 'context'), { recursive: true })
    try {
      for (const name of ['replacement-user', 'active-user']) {
        await recordVerb({
          repoRoot, envId: 'v3-lane-five', scannedAt: '2026-08-25T00:00:00Z',
          object: {
            name, username: name, object_type: 'user', object_id: `${name}-id`,
            capabilities: ['login'], source: 'scanned',
          },
        })
      }
      const result = await ensureLanesAuthed({
        runDir,
        repoRoot,
        runnableUnits: [{ id: 'replacement' }, null, null, null, { id: 'active' }],
        reservations: [{ lane: 5, unit_id: 'active', username: 'active-user' }],
        envInfo: {
          QA_APP_URL: appUrl,
          QA_LANE_1_USER: 'replacement-user', QA_LANE_1_PASS: 'replacement-password',
          QA_LANE_5_USER: 'active-user', QA_LANE_5_PASS: 'active-password',
        },
        lanes: 5,
        onlyLanes: [1],
        runCli: makeStubRunCli({ hrefBySession: { [lane1]: `${appUrl}/#/dashboards` } }),
      })

      expect(result).toMatchObject({ mode: 'parallel' })
      expect(result.lanes).toEqual([
        expect.objectContaining({ lane: 1, user: 'replacement-user', status: 'authed' }),
      ])
    } finally {
      rmSync(repoRoot, { recursive: true, force: true })
    }
  })

  it('rejects a sparse selected username with no credential before any password browser call', async () => {
    const repoRoot = mkdtempSync(join(tmpdir(), 'ela-missing-credential-'))
    const appUrl = 'https://v3-missing-credential.example/MicroStrategyLibrary'
    const calls = []
    mkdirSync(join(runDir, 'context'), { recursive: true })
    try {
      await recordVerb({
        repoRoot, envId: 'v3-missing-credential', scannedAt: '2026-08-25T00:00:00Z',
        object: {
          name: 'u2', username: 'u2', object_type: 'user', object_id: 'u2-id',
          capabilities: ['login', 'active-only'], source: 'scanned',
        },
      })
      await recordVerb({
        repoRoot, envId: 'v3-missing-credential', scannedAt: '2026-08-25T00:00:00Z',
        object: {
          name: 'u3', username: 'u3', object_type: 'user', object_id: 'u3-id',
          capabilities: ['login', 'replacement-only'], source: 'scanned',
        },
      })

      await expect(ensureLanesAuthed({
        runDir,
        repoRoot,
        runnableUnits: [
          { id: 'replacement', required_user_capabilities: ['replacement-only'] },
          { id: 'active', required_user_capabilities: ['active-only'] },
        ],
        reservations: [{ lane: 2, unit_id: 'active', username: 'u2' }],
        envInfo: {
          QA_APP_URL: appUrl,
          QA_LIBRARY_DEFAULT_USER: 'default-user', QA_LIBRARY_DEFAULT_PASS: 'default-password',
          QA_LANE_1_USER: 'u1', QA_LANE_1_PASS: 'old-u1-password',
          QA_LANE_2_USER: 'u2', QA_LANE_2_PASS: 'u2-password',
        },
        lanes: 2,
        onlyLanes: [1],
        runCli: makeStubRunCli({ onCall: (args) => calls.push(args) }),
      })).rejects.toThrow(/sparse lane credentials.*QA_LANE_1_PASS/i)

      expect(calls.some((args) => isFillCall(args, PASSWORD_SELECTOR))).toBe(false)
    } finally {
      rmSync(repoRoot, { recursive: true, force: true })
    }
  })

  it('rejects before browser I/O when a free lane reuses an active reserved account', async () => {
    const calls = []
    const runCli = async (args) => {
      calls.push(args)
      return { code: 0, stdout: '', stderr: '' }
    }

    await expect(ensureLanesAuthed({
      runDir,
      envInfo: parallelEnv({ QA_LANE_1_USER: 'active-user', QA_LANE_2_USER: 'other-user' }),
      lanes: 2,
      onlyLanes: [1],
      runnableUnits: [{ id: 'replacement' }, { id: 'active' }],
      reservations: [{ lane: 2, unit_id: 'active', username: 'active-user' }],
      runCli,
    })).rejects.toThrow(/reserved active account/i)
    expect(calls).toEqual([])
  })

  it.each([
    ['out-of-range lane', [{ lane: 3, unit_id: 'ghost', username: 'ghost' }]],
    ['wrong unit binding', [{ lane: 2, unit_id: 'wrong', username: 'bob' }]],
    ['blank username', [{ lane: 2, unit_id: 'active', username: '  ' }]],
    ['duplicate lane', [
      { lane: 2, unit_id: 'active', username: 'bob' },
      { lane: 2, unit_id: 'other', username: 'carol' },
    ]],
    ['duplicate unit', [
      { lane: 1, unit_id: 'active', username: 'alice' },
      { lane: 2, unit_id: 'active', username: 'bob' },
    ]],
    ['normalized duplicate username', [
      { lane: 1, unit_id: 'replacement', username: ' Alice ' },
      { lane: 2, unit_id: 'active', username: 'alice' },
    ]],
  ])('rejects a malformed no-inventory reservation before browser I/O: %s', async (_label, reservations) => {
    const calls = []
    const runCli = async (args) => {
      calls.push(args)
      return { code: 0, stdout: '', stderr: '' }
    }

    await expect(ensureLanesAuthed({
      runDir,
      envInfo: parallelEnv(),
      lanes: 2,
      runnableUnits: [{ id: 'replacement' }, { id: 'active' }],
      reservations,
      runCli,
    })).rejects.toThrow(/reservation/i)
    expect(calls).toEqual([])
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

// Minor review finding (commit ccfca489): fillCredentials has two DOM-resilience
// fallback branches (primary username selector -> fallback selector; --submit ->
// plain fill + key Enter) that the stubs above never drive down a failure path (they
// always return code 0). Each test below forces exactly one of those branches to fire
// and asserts: (1) the specific fallback command shape is actually invoked — proving
// the test would fail RED if the branch were deleted, not just pass vacuously — (2)
// the lane still reaches origin verification (fillCredentials never checks the
// fallback's own result, so a DOM hiccup on the fallback mechanism itself must not
// abort the attempt), and (3) the planted sentinel password never leaks into the
// returned result, the persisted lane_auth.json, or anywhere down these branches.
describe('fillCredentials DOM-resilience fallbacks (I/O, stubbed runCli)', () => {
  let runDir

  // `elf-` + mkdtemp's 6 random chars = 10, so `qa-<dir>-w1` is 16 and fits the session-name
  // budget buildAuthPlan now enforces (a prefix over 5 chars does NOT — mkdtemp's suffix eats
  // 6 of the 11 available). Not a test-harness detail: a longer prefix names a run dir whose
  // every lane session would half-fail against a real playwright-cli.
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'elf-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('stops before password fill or submit when both username selectors fail', async () => {
    const calls = []
    const runCli = async (args) => {
      calls.push(args)
      if (args[0] === 'list') return { code: 0, stdout: '', stderr: '' }
      if (isLoginDetectEval(args)) return { code: 0, stdout: 'true\n', stderr: '' }
      if (isFillCall(args, USERNAME_SELECTOR) || isFillCall(args, USERNAME_FALLBACK_SELECTOR)) {
        return { code: 1, stdout: '', stderr: 'username control unavailable' }
      }
      return { code: 0, stdout: '', stderr: '' }
    }

    const result = await authenticateOneSession({
      target: { lane: 1, session: 'qa-username-w1', user: 'alice', passVar: 'QA_LANE_1_PASS' },
      appUrl: APP_URL,
      envInfo: { QA_LANE_1_PASS: 'alice-password' },
      headless: true,
      configPath: join(runDir, 'playwright.config.json'),
      runCli,
      requireCredentialLogin: true,
    })

    expect(result).toMatchObject({ lane: 1, user: null, status: 'failed' })
    expect(result.error).toMatch(/credential fill or submit failed/i)
    expect(calls.filter((args) => isFillCall(args, USERNAME_SELECTOR))).toHaveLength(1)
    expect(calls.filter((args) => isFillCall(args, USERNAME_FALLBACK_SELECTOR))).toHaveLength(1)
    expect(calls.some((args) => isFillCall(args, PASSWORD_SELECTOR))).toBe(false)
    expect(calls.some((args) => args.includes('alice-password'))).toBe(false)
    expect(calls.some((args) => args[1] === 'press')).toBe(false)
  })

  it('username selector fallback: primary selector fails -> fallback fill(input[type=text]) is invoked, lane still reaches origin verification, sentinel never leaks', async () => {
    const SENTINEL = 'S3ntinel-UsernameFallback!!'
    const env = baseEnv({ QA_LIBRARY_DEFAULT_PASS: SENTINEL })
    const seenArgs = []
    let fallbackInvoked = false
    const runCli = async (args) => {
      seenArgs.push(args)
      if (args[0] === 'list') return { code: 0, stdout: '', stderr: '' }
      if (isLoginDetectEval(args)) return { code: 0, stdout: 'true\n', stderr: '' }
      if (isHrefEval(args)) return { code: 0, stdout: `${DASHBOARD_HREF}\n`, stderr: '' }
      if (isFillCall(args, USERNAME_SELECTOR)) return { code: 1, stdout: '', stderr: 'no element matches selector' }
      if (isFillCall(args, USERNAME_FALLBACK_SELECTOR)) {
        fallbackInvoked = true
        return { code: 0, stdout: '', stderr: '' }
      }
      return { code: 0, stdout: '', stderr: '' }
    }

    const result = await ensureLanesAuthed({ runDir, envInfo: env, lanes: 1, runCli })

    // (1) the specific fallback command shape was actually invoked.
    expect(fallbackInvoked).toBe(true)
    // (2) the lane still reaches origin verification and is classified authed.
    expect(result.lanes[0].status).toBe('authed')
    expect(result.lanes[0].final_origin).toBe('https://tec.labs')
    // (3) the sentinel password never leaks into the result or the persisted file.
    expect(JSON.stringify(result)).not.toContain(SENTINEL)
    const onDisk = readFileSync(join(runDir, 'lane_auth.json'), 'utf8')
    expect(onDisk).not.toContain(SENTINEL)
    // Sanity: the stub really did receive the real password as a fill argument
    // (otherwise the leak assertions above would be vacuously true).
    expect(seenArgs.some((args) => args.includes(SENTINEL))).toBe(true)
  })

  it('password submit fallback: --submit fill fails -> plain fill + key Enter is invoked, lane still reaches origin verification, sentinel never leaks', async () => {
    const SENTINEL = 'S3ntinel-SubmitFallback!!'
    const env = baseEnv({ QA_LIBRARY_DEFAULT_PASS: SENTINEL })
    const seenArgs = []
    let plainFillInvoked = false
    let pressEnterInvoked = false
    const runCli = async (args) => {
      seenArgs.push(args)
      if (args[0] === 'list') return { code: 0, stdout: '', stderr: '' }
      if (isLoginDetectEval(args)) return { code: 0, stdout: 'true\n', stderr: '' }
      if (isHrefEval(args)) return { code: 0, stdout: `${DASHBOARD_HREF}\n`, stderr: '' }
      if (isSubmitPasswordFill(args)) return { code: 1, stdout: '', stderr: 'submit not supported' }
      if (isPlainPasswordFill(args)) {
        plainFillInvoked = true
        return { code: 0, stdout: '', stderr: '' }
      }
      if (isPressEnter(args)) {
        pressEnterInvoked = true
        return { code: 0, stdout: '', stderr: '' }
      }
      return { code: 0, stdout: '', stderr: '' }
    }

    const result = await ensureLanesAuthed({ runDir, envInfo: env, lanes: 1, runCli })

    // (1) the specific fallback command shape was actually invoked (both halves of it).
    expect(plainFillInvoked).toBe(true)
    expect(pressEnterInvoked).toBe(true)
    // Pin the COMMAND that is passed, not the absence of a word anywhere in the file:
    // `key` must never reach the CLI, and every password fill must carry --raw.
    expect(seenArgs.some((a) => a[1] === 'key')).toBe(false)
    for (const a of seenArgs.filter((a) => isFillCall(a, PASSWORD_SELECTOR))) {
      expect(a).toContain('--raw')
    }
    // (2) the lane still reaches origin verification and is classified authed.
    expect(result.lanes[0].status).toBe('authed')
    expect(result.lanes[0].final_origin).toBe('https://tec.labs')
    // (3) the sentinel password never leaks into the result or the persisted file.
    expect(JSON.stringify(result)).not.toContain(SENTINEL)
    const onDisk = readFileSync(join(runDir, 'lane_auth.json'), 'utf8')
    expect(onDisk).not.toContain(SENTINEL)
    // Sanity: the stub really did receive the real password as a fill argument
    // (otherwise the leak assertions above would be vacuously true).
    expect(seenArgs.some((args) => args.includes(SENTINEL))).toBe(true)
  })
})

// MINOR 5 (execution-verified review finding): defaultRunCli's contract is "never echoes
// argv on spawn failure — only the error CODE — so a password argument can never leak
// here". spawnSync RETURNS `.error` for ENOENT but THROWS ERR_INVALID_ARG_VALUE for an
// argument containing a NUL byte, and that throw was uncaught: it propagated to
// runDispatchBatchCli's `console.error(err.message)`, whose message quotes the offending
// argument — i.e. the password value. Reachable from a .env carrying a raw NUL byte.
// Exercises the REAL defaultRunCli (no injected runCli) through
// QA_BROWSER_PLAYWRIGHT_CLI_BIN, the documented fake-executable seam.
describe('defaultRunCli — a NUL-bearing password never reaches an error message', () => {
  let runDir
  let binDir
  let savedBin

  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'elr-'))  // short: see the elf- note above
    binDir = mkdtempSync(join(tmpdir(), 'ela-nul-bin-'))
    // A fake playwright-cli that always reports a login page, so fillCredentials actually
    // runs and the password value reaches argv.
    const fakeBin = join(binDir, 'fake-playwright-cli')
    writeFileSync(fakeBin, '#!/bin/sh\necho true\n')
    chmodSync(fakeBin, 0o755)
    savedBin = process.env.QA_BROWSER_PLAYWRIGHT_CLI_BIN
    process.env.QA_BROWSER_PLAYWRIGHT_CLI_BIN = fakeBin
  })

  afterEach(() => {
    if (savedBin === undefined) delete process.env.QA_BROWSER_PLAYWRIGHT_CLI_BIN
    else process.env.QA_BROWSER_PLAYWRIGHT_CLI_BIN = savedBin
    rmSync(runDir, { recursive: true, force: true })
    rmSync(binDir, { recursive: true, force: true })
  })

  it('returns a code-only failure instead of throwing an argv-quoting ERR_INVALID_ARG_VALUE', async () => {
    const SENTINEL = 'S3ntinel-NulByte'
    const env = baseEnv({ QA_LIBRARY_DEFAULT_PASS: `${SENTINEL}\u0000tail` })

    let thrown = null
    let result = null
    try {
      result = await ensureLanesAuthed({ runDir, envInfo: env, lanes: 1 })
    } catch (err) {
      thrown = err
    }

    expect(thrown?.message ?? '').not.toContain(SENTINEL)
    expect(thrown).toBeNull()
    expect(JSON.stringify(result)).not.toContain(SENTINEL)
    expect(readFileSync(join(runDir, 'lane_auth.json'), 'utf8')).not.toContain(SENTINEL)
  })
})

// The second place a session is actually OPENED (authenticateLane's `open`), and the only one
// that spends a real login attempt against the ~5-failure lockout. The guard sits in the PURE
// planner rather than in authenticateLane so the WHOLE plan is refused before the first CLI
// call — a 4-lane run must not open lane 1 and then discover lane 2's name is too long,
// leaving one orphan browser that `list` keeps reporting as healthy.
describe('over-budget lane session names are refused before any browser is opened', () => {
  const LONG_RUN_DIR = '/output/qa-browser-test/lane-probe-run'

  it('buildAuthPlan refuses a parallel plan whose lane names blow the budget', () => {
    const decision = { mode: 'parallel', lanes: [{ lane: 1, user: 'alice', passVar: 'QA_LANE_1_PASS' }] }
    expect(() => buildAuthPlan(LONG_RUN_DIR, decision, {}))
      .toThrow(/buildAuthPlan.*qa-lane-probe-run-w1.*20 chars.*17-char/s)
  })

  it('buildAuthPlan refuses the serial single-lane plan too', () => {
    expect(() => buildAuthPlan(LONG_RUN_DIR, { mode: 'serial' }, { QA_LIBRARY_DEFAULT_USER: 'mstr1' }))
      .toThrow(/17-char/)
  })

  it('a base name that fits is still refused once the lane suffix is added', () => {
    // The exact shape that made this silent: deriveSessionName('/x/lane-probe-run') is 17 and
    // passes, and every lane built on it is 20. Enforcing on the BASE alone would miss it.
    expect(deriveSessionName(LONG_RUN_DIR)).toHaveLength(17)
    expect(() => buildAuthPlan(LONG_RUN_DIR, { mode: 'serial' }, {})).toThrow(/20 chars/)
  })

  it('ensureLanesAuthed makes ZERO playwright-cli calls when a lane name is over budget', async () => {
    const calls = []
    const runCli = async (args) => { calls.push(args); return { code: 0, stdout: '', stderr: '' } }
    await expect(ensureLanesAuthed({ runDir: LONG_RUN_DIR, envInfo: parallelEnv(), lanes: 2, runCli }))
      .rejects.toThrow(/17-char/)
    expect(calls).toEqual([])
  })

  it('a conforming run dir is unaffected', () => {
    const decision = { mode: 'parallel', lanes: [{ lane: 1, user: 'alice', passVar: 'QA_LANE_1_PASS' }] }
    expect(buildAuthPlan('/output/qa-browser-test/BCIN-8194', decision, {})[0].session).toBe('qa-BCIN-8194-w1')
  })
})
