import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readdirSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseProbeResult, probeUxAccess, probeOutputPath, resolveProfileDir } from '../../lib/uxEvidence/uxAccessProbe.mjs'

// ADR 0026. Real temp dirs (no fs mocks — JC "minimum mocks"); the ONE injected dep is
// dispatchFn, the true boundary (it spawns a subagent). The probe JSON these tests seed by
// hand is exactly what the probe subagent is contracted to write.

const FID = 'BCIN-1'
const URL = 'https://www.figma.com/design/abc/Design'
const AUTHED = { tier: 'mcp', reached: true, pathname: `/design/abc/Design`, hasEmailInput: false, bodyText: 'Canvas' }
const WALLED = { tier: 'browser', reached: true, pathname: '/email_only', hasEmailInput: true, bodyText: 'Log in to Figma to continue' }

let runDir
beforeEach(() => {
  runDir = mkdtempSync(join(tmpdir(), 'uxprobe-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
})
afterEach(() => rmSync(runDir, { recursive: true, force: true }))

const seedProbe = (obj) => writeFileSync(probeOutputPath(runDir, FID), typeof obj === 'string' ? obj : JSON.stringify(obj), 'utf8')

describe('parseProbeResult (pure)', () => {
  it('maps a reached authenticated probe onto the evaluateAuthMarkers shape', () => {
    expect(parseProbeResult(JSON.stringify(AUTHED))).toEqual({
      probe: { pathname: '/design/abc/Design', hasEmailInput: false, bodyText: 'Canvas' },
      failure: null,
    })
  })

  it('maps a reached login-walled probe to a probe (NOT a failure) so the halt says "login wall"', () => {
    // The reason line distinguishes "reached but walled" from "never reached" — a walled
    // page is a real probe, and decidePreflight is what calls it unauthenticated.
    const { probe, failure } = parseProbeResult(JSON.stringify(WALLED))
    expect(failure).toBeNull()
    expect(probe).toEqual({ pathname: '/email_only', hasEmailInput: true, bodyText: 'Log in to Figma to continue' })
  })

  it('maps reached:false to a null probe + a tier-tagged failure (never reached)', () => {
    const { probe, failure } = parseProbeResult(JSON.stringify({ tier: 'browser', reached: false, failure: 'no window opened' }))
    expect(probe).toBeNull()
    expect(failure).toBe('browser: no window opened')
  })

  it('tolerates a fenced ```json block (agents wrap output)', () => {
    const { probe, failure } = parseProbeResult('```json\n' + JSON.stringify(AUTHED) + '\n```')
    expect(failure).toBeNull()
    expect(probe.pathname).toBe('/design/abc/Design')
  })

  // The orchestrator loop writes the subagent's RESPONSE over output_file, so the artifact
  // can arrive with prose wrapped around the JSON. Recovering it turns a spurious
  // "never reached" halt on a genuinely authenticated session back into a pass.
  it('recovers the probe object from a prose-wrapped response', () => {
    const { probe, failure } = parseProbeResult(`I reached the design.\n${JSON.stringify(AUTHED)}\nDone.`)
    expect(failure).toBeNull()
    expect(probe.pathname).toBe('/design/abc/Design')
  })

  it('recovery still cannot manufacture a pass — a wrapped login wall stays a wall', () => {
    const { probe } = parseProbeResult(`Here you go:\n${JSON.stringify(WALLED)}`)
    expect(probe).toEqual({ pathname: '/email_only', hasEmailInput: true, bodyText: 'Log in to Figma to continue' })
  })

  // THE catastrophic failure mode: anything that lets an unauthenticated (or never-loaded)
  // page score as authenticated silently builds a whole QA plan from a login wall. The
  // prompt contracts failure:null whenever reached is true, so reached:true WITH a failure
  // is a self-contradictory object — trusting its markers passed the gate on a page the
  // agent itself said never rendered.
  it('reached:true carrying a failure is probe-invalid, never an authenticated pass', () => {
    const { probe, failure } = parseProbeResult(JSON.stringify({
      tier: 'mcp', reached: true, pathname: '/design/x/Y', failure: 'javascript_tool eval failed - page never rendered',
    }))
    expect(probe).toBeNull()
    expect(failure).toMatch(/^probe-invalid: /)
    expect(failure).toContain('page never rendered')
  })

  it.each([
    ['markers absent entirely', { tier: 'mcp', reached: true, pathname: '/design/x/Y' }],
    ['hasEmailInput missing', { tier: 'mcp', reached: true, pathname: '/design/x/Y', bodyText: '' }],
    ['bodyText missing', { tier: 'mcp', reached: true, pathname: '/design/x/Y', hasEmailInput: false }],
    ['pathname missing', { tier: 'mcp', reached: true, hasEmailInput: false, bodyText: '' }],
  ])('reached:true with %s is probe-invalid — absent markers must not default to "not a wall"', (_label, obj) => {
    // evaluateAuthMarkers scores three markers; coercing absent ones (|| '' / Boolean(undefined))
    // defaults two of them to "not a wall", so a partial object scored as authenticated.
    const { probe, failure } = parseProbeResult(JSON.stringify(obj))
    expect(probe).toBeNull()
    expect(failure).toMatch(/^probe-invalid: /)
  })

  it('a well-formed reached page is still a probe (the login-wall diagnosis survives)', () => {
    const { probe, failure } = parseProbeResult(JSON.stringify(WALLED))
    expect(failure).toBeNull()
    expect(probe.pathname).toBe('/email_only')
  })

  it('malformed JSON → probe-invalid failure naming the true cause, not a silent null', () => {
    const { probe, failure } = parseProbeResult('{not json')
    expect(probe).toBeNull()
    expect(failure).toMatch(/^probe-invalid: /)
  })

  it('blank output → probe-empty failure', () => {
    expect(parseProbeResult('   ')).toEqual({ probe: null, failure: expect.stringMatching(/^probe-empty/) })
  })
})

describe('probeUxAccess (edge)', () => {
  it('reads an existing probe and ARCHIVES it away (single-use, ADR 0026 §3)', async () => {
    seedProbe(AUTHED)
    const res = await probeUxAccess(URL, runDir, FID, { dispatchFn: async () => { throw new Error('must not dispatch') } })

    expect(res.failure).toBeNull()
    expect(res.probe.pathname).toBe('/design/abc/Design')
    // gone …
    expect(existsSync(probeOutputPath(runDir, FID))).toBe(false)
    // … archived to the run-dir root, where it is neither re-hashed into the evidence
    // manifest nor matched by the /figma/i arrival family.
    expect(readdirSync(runDir).filter((f) => f.startsWith('ux_access_probe_pre-decision_'))).toHaveLength(1)
  })

  it('records the archive as a traced relocation so close-time readers find the real output', async () => {
    seedProbe(AUTHED)
    await probeUxAccess(URL, runDir, FID, { dispatchFn: async () => { throw new Error('must not dispatch') } })

    const rows = readFileSync(join(runDir, 'trace.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
    const relocation = rows.find((row) => row.kind === 'io' && row.path === probeOutputPath(runDir, FID))
    expect(relocation.present).toBe(false)
    expect(relocation.relocated_to).toMatch(/ux_access_probe_pre-decision_/)
    expect(existsSync(relocation.relocated_to)).toBe(true)
  })

  it('a stale unauthenticated probe cannot halt a second --resume forever (the §3 hazard)', async () => {
    seedProbe(WALLED)
    const first = await probeUxAccess(URL, runDir, FID, { dispatchFn: async () => { throw new Error('must not dispatch') } })
    expect(first.probe.pathname).toBe('/email_only')

    // Operator logs in, re-runs --resume: no stale file survives, so a FRESH probe is dispatched.
    let dispatched = 0
    await probeUxAccess(URL, runDir, FID, {
      dispatchFn: async ({ outputPath }) => { dispatched += 1; writeFileSync(outputPath, JSON.stringify(AUTHED), 'utf8') },
    })
    expect(dispatched).toBe(1)
  })

  it('no probe present → dispatches, then reads what the agent wrote', async () => {
    const seen = []
    const res = await probeUxAccess(URL, runDir, FID, {
      dispatchFn: async (args) => { seen.push(args); writeFileSync(args.outputPath, JSON.stringify(AUTHED), 'utf8') },
    })
    expect(seen).toHaveLength(1)
    expect(seen[0].outputPath).toBe(probeOutputPath(runDir, FID))
    expect(seen[0].figmaUrl).toBe(URL)
    expect(seen[0].prompt).toContain(URL)
    expect(res.probe.pathname).toBe('/design/abc/Design')
  })

  it('dispatch that writes nothing → probe-missing failure (never a silent pass)', async () => {
    const { probe, failure } = await probeUxAccess(URL, runDir, FID, { dispatchFn: async () => {} })
    expect(probe).toBeNull()
    expect(failure).toMatch(/^probe-missing: /)
  })

  it('a 0-byte artifact dispatches a fresh probe rather than halting on nothing', async () => {
    // Matches readExistingOutputIfReady, which trims before deciding an output is "ready".
    writeFileSync(probeOutputPath(runDir, FID), '   ', 'utf8')
    let dispatched = 0
    const res = await probeUxAccess(URL, runDir, FID, {
      dispatchFn: async ({ outputPath }) => { dispatched += 1; writeFileSync(outputPath, JSON.stringify(AUTHED), 'utf8') },
    })
    expect(dispatched).toBe(1)
    expect(res.probe.pathname).toBe('/design/abc/Design')
  })

  it('FQPO_UX_TIER=browser is threaded into the prompt (tier 1 disabled)', async () => {
    let prompt
    await probeUxAccess(URL, runDir, FID, {
      env: { FQPO_UX_TIER: 'browser', HOME: '/h' },
      dispatchFn: async (a) => { prompt = a.prompt; writeFileSync(a.outputPath, JSON.stringify(AUTHED), 'utf8') },
    })
    expect(prompt).not.toContain('list_connected_browsers')
    expect(prompt).toContain("--profile='/h/.qa-skills/ux-browser-profile'")
  })

  it('phaseId reaches the dispatch so refine tags its own manifest', async () => {
    let seen
    await probeUxAccess(URL, runDir, FID, {
      phaseId: 'refine',
      dispatchFn: async (a) => { seen = a.phaseId; writeFileSync(a.outputPath, JSON.stringify(AUTHED), 'utf8') },
    })
    expect(seen).toBe('refine')
  })

  // Adversarial review, P0: recovery must never GUESS between objects. The agent correctly
  // reports a login wall, then helpfully illustrates what an authenticated result would look
  // like — anchoring candidates on the text's LAST '}' hard-selected the illustration, so
  // the gate PASSED on a login wall and the whole plan would be built from it.
  it('two probe objects → probe-invalid, never silently picking one', () => {
    const text = `${JSON.stringify(WALLED)}

Note: the page is a login wall. After you sign in, the markers should read:
${JSON.stringify(AUTHED)}`
    const { probe, failure } = parseProbeResult(text)
    expect(probe).toBeNull()
    expect(failure).toMatch(/probe-invalid: the agent emitted 2 probe objects/)
  })

  it('a reached:false result is not overridden by a trailing authed-looking example', () => {
    const text = `{"tier":"browser","reached":false,"failure":"timeout"}\nwhen it works you'd see:\n${JSON.stringify(AUTHED)}`
    const { probe } = parseProbeResult(text)
    expect(probe).toBeNull()
  })

  it('a trailing brace token does not displace the real wall verdict', () => {
    // `{}` carries no `reached`, so it is not a probe object and must not win.
    const { probe, failure } = parseProbeResult(`${JSON.stringify(WALLED)}\nnothing else {}`)
    expect(failure).toBeNull()
    expect(probe.pathname).toBe('/email_only')
  })

  it('braces inside bodyText do not skew the object scan', () => {
    const withBraces = { ...WALLED, bodyText: 'Log in to Figma to continue {not json} }{' }
    const { probe, failure } = parseProbeResult(JSON.stringify(withBraces))
    expect(failure).toBeNull()
    expect(probe.bodyText).toContain('{not json}')
  })

  it('recovers the JSON even when the agent quotes the marker snippet first', async () => {
    // The likeliest prose is the agent echoing `() => { ... }` before its result. Anchoring
    // on the FIRST '{' lands inside that arrow function → spurious probe-invalid halt on a
    // genuinely authenticated session.
    const noisy = `I ran () => { const q = (s) => !!document.querySelector(s); return { x: 1 } } and got:\n${JSON.stringify(AUTHED)}`
    const { probe, failure } = parseProbeResult(noisy)
    expect(failure).toBeNull()
    expect(probe.pathname).toBe('/design/abc/Design')
  })

  it('surfaces the bridge\'s real error rather than a generic "wrote nothing"', async () => {
    // Non-orchestrator bridges never throw — they return { status: 'failed', error }. Losing
    // that turns a bridge timeout / missing CLI into the wrong cause.
    const { probe, failure } = await probeUxAccess(URL, runDir, FID, {
      dispatchFn: async () => 'probe agent failed: spawn playwright-cli ENOENT',
    })
    expect(probe).toBeNull()
    expect(failure).toMatch(/spawn playwright-cli ENOENT/)
  })

  it('an unreadable artifact halts at exit 3 with the true cause, not a generic crash', async () => {
    // A directory at the artifact path makes readFile fail EISDIR — a real, portable
    // non-ENOENT read error. The gate's contract is that every browser-side failure
    // resolves to { probe: null, failure } (→ HALT_UX_PREFLIGHT, exit 3); a throw here
    // would instead crash the phase with a generic exit 1 and no remediation.
    mkdirSync(probeOutputPath(runDir, FID), { recursive: true })
    const { probe, failure } = await probeUxAccess(URL, runDir, FID, {
      dispatchFn: async () => { throw new Error('must not dispatch') },
    })
    expect(probe).toBeNull()
    expect(failure).toMatch(/unreadable/)
  })

  // Adversarial review, P1: the artifact is CLAIMED by rename before it is read, so a crash
  // in the read/decide window cannot strand a stale probe for the next --resume to re-read
  // (a stale "authenticated" would pass the gate with no live session at all).
  it('claims the artifact by rename BEFORE reading it — nothing survives at the probe path', async () => {
    seedProbe(AUTHED)
    let pathDuringRead = null
    await probeUxAccess(URL, runDir, FID, {
      dispatchFn: async () => { throw new Error('must not dispatch') },
    })
    pathDuringRead = existsSync(probeOutputPath(runDir, FID))
    expect(pathDuringRead).toBe(false)
    expect(readdirSync(runDir).filter((f) => f.startsWith('ux_access_probe_pre-decision_'))).toHaveLength(1)
  })

  it('two concurrent consumers cannot both read one artifact (rename is the claim)', async () => {
    seedProbe(AUTHED)
    let dispatches = 0
    const run = () => probeUxAccess(URL, runDir, FID, {
      dispatchFn: async ({ outputPath }) => { dispatches += 1; writeFileSync(outputPath, JSON.stringify(WALLED), 'utf8') },
    })
    const [a, b] = await Promise.all([run(), run()])
    // Exactly one wins the rename and consumes the seeded probe; the loser sees ENOENT and
    // dispatches its own rather than double-reading the same result.
    const consumedSeeded = [a, b].filter((r) => r.probe?.pathname === '/design/abc/Design')
    expect(consumedSeeded).toHaveLength(1)
    expect(dispatches).toBe(1)
  })

  it('archive names do not collide within the same second', async () => {
    for (const _ of [0, 1, 2]) {
      seedProbe(WALLED)
      await probeUxAccess(URL, runDir, FID, { dispatchFn: async () => { throw new Error('must not dispatch') } })
    }
    expect(readdirSync(runDir).filter((f) => f.startsWith('ux_access_probe_pre-decision_'))).toHaveLength(3)
  })

  it('propagates OrchestratorSpawnSignal so runPhase.mjs can relay SPAWN_MANIFEST', async () => {
    const boom = new Error('spawn')
    boom.name = 'OrchestratorSpawnSignal'
    await expect(probeUxAccess(URL, runDir, FID, { dispatchFn: async () => { throw boom } })).rejects.toThrow('spawn')
  })
})

describe('probe artifact location (ADR 0026 §3)', () => {
  it('lives at the run-dir root, never under context/', () => {
    // context/ is the EVIDENCE scope — buildRefineEvidenceManifest hashes every file in
    // it. A probe there would register as changed evidence, so a genuinely no-op --refine
    // would stop reporting REFINE_NOOP. It is also where the /figma/i arrival family is
    // matched, so a probe there could be mistaken for an arrived capture.
    expect(probeOutputPath('/run', FID)).toBe(`/run/ux_access_probe_${FID}.json`)
    expect(probeOutputPath('/run', FID)).not.toContain('/context/')
  })

  it('neither the probe nor its archive ever appears in context/', async () => {
    seedProbe(AUTHED)
    await probeUxAccess(URL, runDir, FID, { dispatchFn: async () => { throw new Error('must not dispatch') } })
    expect(readdirSync(join(runDir, 'context'))).toEqual([])
  })
})

describe('resolveProfileDir', () => {
  it('honours QA_SKILLS_HOME, defaulting to ~/.qa-skills — never inside the repo (auth cookies)', () => {
    expect(resolveProfileDir({ QA_SKILLS_HOME: '/opt/qa' })).toBe('/opt/qa/ux-browser-profile')
    expect(resolveProfileDir({ HOME: '/Users/x' })).toBe('/Users/x/.qa-skills/ux-browser-profile')
  })
})
