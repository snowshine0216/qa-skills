// Thin I/O edge for the phase-0.5 UX preflight (spec §1). Tier 1 (claude-in-chrome
// MCP, reuse an already-authenticated Chrome) is an agent-side tool, not reachable
// from this script — so this edge drives Tier 2 (CDP attach via playwright-cli),
// per references/ux-evidence-preflight.md. Best-effort: any tool failure resolves
// to a null probe, which the caller (runPhase0_5.mjs) treats as "no authenticated
// page". Not unit-tested (I/O boundary, JC-3) — exercised only by the live path.
//
// P0 pre-landing fix: a caught failure here used to resolve to a bare `null`,
// indistinguishable from a genuine (probe-reached) login wall — runPhase0_5's halt
// block then printed "a login wall was detected" for EVERY failure mode (CDP
// unreachable, playwright-cli missing, probe JSON parse error, ...), sending the
// operator toward the wrong remediation forever. Every catch site now (a) logs the
// real error via console.warn and (b) returns a `failure` reason string alongside
// the null probe so the caller can print the TRUE cause.
import { execFileSync } from 'node:child_process'

const CDP_URL = process.env.FQPO_CDP_URL || 'http://127.0.0.1:9222'
const PROBE_FN = "() => { const q = (s) => !!document.querySelector(s); const p = location.pathname; return { pathname: p, hasEmailInput: q('input[type=email]'), bodyText: document.body?.innerText || '' } }"

export async function captureFigmaProbe(figmaUrl, runDir) {
  void runDir // reserved for future capture-artifact logging; unused today
  try {
    const check = await fetch(`${CDP_URL}/json/version`, { signal: AbortSignal.timeout(2000) })
    if (!check.ok) {
      const failure = `cdp-unreachable: ${CDP_URL}/json/version responded HTTP ${check.status}`
      console.warn(`[figmaCapture] ${failure}`)
      return { probe: null, failure }
    }
  } catch (err) {
    const failure = `cdp-unreachable: ${err?.message || String(err)}`
    console.warn(`[figmaCapture] ${failure}`)
    return { probe: null, failure }
  }
  try {
    execFileSync('playwright-cli', ['attach', `--cdp=${CDP_URL}`], { timeout: 10_000, stdio: 'ignore' })
    execFileSync('playwright-cli', ['goto', figmaUrl], { timeout: 15_000, stdio: 'ignore' })
    const raw = execFileSync('playwright-cli', ['--raw', 'eval', PROBE_FN], { timeout: 10_000, encoding: 'utf8' })
    const probe = JSON.parse(raw)
    return {
      probe: {
        pathname: String(probe.pathname || ''),
        hasEmailInput: Boolean(probe.hasEmailInput),
        bodyText: String(probe.bodyText || ''),
      },
      failure: null,
    }
  } catch (err) {
    const failure = `capture-failed: ${err?.message || String(err)}`
    console.warn(`[figmaCapture] ${failure}`)
    return { probe: null, failure }
  }
}
