// skills/qa-browser-test/scripts/test/defect-detection/captureProbe.test.mjs
import { describe, it, expect } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import {
  parseCliVersion, detectCaptureChannels, ensureRunCapture, C2_PROBE_DECISION,
} from '../../lib/defect-detection/captureProbe.mjs'

// The real `playwright-cli --help` DevTools section, verbatim from 0.1.8. `network-state-set`
// and `route-list` sit in the Network section and must NOT be mistaken for the `network` verb.
const HELP_0_1_8 = `playwright-cli - run playwright mcp commands from terminal

Network:
  route <pattern>             mock network requests matching a url pattern
  route-list                  list all active network routes
  unroute [pattern]           remove routes matching a pattern (or all routes)
  network-state-set <state>   set the browser network state to online or offline

DevTools:
  console [min-level]         list console messages
  run-code [code]             run playwright code snippet
  network                     list all network requests since loading the page
  tracing-start               start trace recording
`

// The same help with the DevTools capture verbs absent — an older CLI.
const HELP_NO_CAPTURE = `playwright-cli - run playwright mcp commands from terminal

Network:
  route <pattern>             mock network requests matching a url pattern
  network-state-set <state>   set the browser network state to online or offline

DevTools:
  run-code [code]             run playwright code snippet
  tracing-start               start trace recording
`

describe('parseCliVersion', () => {
  it('reads the bare version playwright-cli 0.1.8 prints', () => {
    expect(parseCliVersion('0.1.8\n')).toBe('0.1.8')
  })

  it('is null for output carrying no version — never a truthy sentinel', () => {
    // decideCaptureCapability tests `!cliVersion`, so anything truthy enables C3. A banner
    // with no number must therefore parse to null, not to the banner text.
    expect(parseCliVersion('playwright-cli: command not found')).toBe(null)
    expect(parseCliVersion('')).toBe(null)
    expect(parseCliVersion(null)).toBe(null)
  })
})

describe('detectCaptureChannels', () => {
  it('finds both capture verbs in the real 0.1.8 help', () => {
    expect(detectCaptureChannels(HELP_0_1_8)).toEqual({ console: true, network: true })
  })

  it('does NOT count network-state-set or route-list as the network verb', () => {
    expect(detectCaptureChannels(HELP_NO_CAPTURE)).toEqual({ console: false, network: false })
  })

  it('is total on absent/empty help rather than throwing', () => {
    expect(detectCaptureChannels(null)).toEqual({ console: false, network: false })
  })
})

describe('ensureRunCapture', () => {
  const withRunDir = async (fn) => {
    const dir = mkdtempSync(join(tmpdir(), 'qbtcp-'))
    try {
      return await fn(dir)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }

  const probeOk = async () => ({ cliVersion: '0.1.8', channels: { console: true, network: true } })

  it('probes, enables C3, and PERSISTS the decision to run.json', async () => {
    await withRunDir(async (dir) => {
      const runPath = join(dir, 'run.json')
      const next = await ensureRunCapture({ runPath, run: { run_id: 'r1' }, probe: probeOk })

      expect(next.capture.c3Enabled).toBe(true)
      expect(next.capture.cliVersion).toBe('0.1.8')
      expect(next.capture.reason).toBe(null)
      expect(typeof next.capture.probed_at).toBe('string')
      // Persisted, not just returned — prep-batch reads run.json back through loadState.
      expect((await readJson(runPath)).capture.c3Enabled).toBe(true)
    })
  })

  it('records C2 as an EXPLICIT off decision with a reason, never as an absent key', async () => {
    // The whole point of the split: C2 must have a writer of its own so it is not the
    // "wired, never fed" defect this channel just came out of.
    await withRunDir(async (dir) => {
      const runPath = join(dir, 'run.json')
      const next = await ensureRunCapture({ runPath, run: {}, probe: probeOk })
      expect(next.probes.c2Enabled).toBe(false)
      expect(next.probes.reason).toEqual(expect.stringMatching(/\S/))
      expect((await readJson(runPath)).probes).toEqual(C2_PROBE_DECISION)
    })
  })

  it('never overrides an operator who already set probes.c2Enabled by hand', async () => {
    await withRunDir(async (dir) => {
      const runPath = join(dir, 'run.json')
      const run = { probes: { c2Enabled: true, reason: 'operator opt-in' } }
      const next = await ensureRunCapture({ runPath, run, probe: probeOk })
      expect(next.probes).toEqual({ c2Enabled: true, reason: 'operator opt-in' })
    })
  })

  it('is idempotent: an already-probed run is returned untouched and NOT re-probed', async () => {
    await withRunDir(async (dir) => {
      const runPath = join(dir, 'run.json')
      const run = { capture: { c3Enabled: true, cliVersion: '0.1.8' }, probes: C2_PROBE_DECISION }
      let probed = 0
      const next = await ensureRunCapture({
        runPath, run, probe: async () => { probed += 1; return probeOk() },
      })
      expect(probed).toBe(0)
      expect(next).toBe(run)
    })
  })

  it('disables C3 with a stated reason when a capture verb is missing', async () => {
    await withRunDir(async (dir) => {
      const runPath = join(dir, 'run.json')
      const next = await ensureRunCapture({
        runPath,
        run: {},
        probe: async () => ({ cliVersion: '0.1.7', channels: { console: true, network: false } }),
      })
      expect(next.capture.c3Enabled).toBe(false)
      expect(next.capture.reason).toMatch(/network/)
    })
  })

  it('a probe that THROWS disables C3 loudly in the record — it does not kill the stage', async () => {
    // A missing binary must not abort execution: the run degrades to today's behaviour
    // (C3 off) and says why, rather than taking the stage down.
    await withRunDir(async (dir) => {
      const runPath = join(dir, 'run.json')
      const next = await ensureRunCapture({
        runPath, run: {}, probe: async () => { throw new Error('spawn ENOENT') },
      })
      expect(next.capture.c3Enabled).toBe(false)
      expect(next.capture.reason).toMatch(/spawn ENOENT/)
      expect((await readJson(runPath)).capture.c3Enabled).toBe(false)
    })
  })
})
