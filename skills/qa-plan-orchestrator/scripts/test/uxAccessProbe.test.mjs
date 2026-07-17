import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readdirSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseProbeResult, probeUxAccess, probeOutputPath, resolveProfileDir } from '../lib/uxAccessProbe.mjs'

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

  it('a reached page stays a probe even when the agent left a tier-1 diagnostic in failure', () => {
    // Otherwise a wall it DID reach is reported as "never reached" — the wrong remediation.
    const { probe, failure } = parseProbeResult(JSON.stringify({ ...WALLED, failure: 'tier 1 had no browser, fell back to tier 2' }))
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
