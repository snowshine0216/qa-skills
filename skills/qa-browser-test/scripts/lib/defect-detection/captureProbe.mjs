// skills/qa-browser-test/scripts/lib/defect-detection/captureProbe.mjs
// The WRITER for `run.capture` — the half that was missing while `decideCaptureCapability`
// (captureAdapter.mjs) sat there deciding nothing. Consumers have read `capture?.c3Enabled`
// since Plan-D; nothing assigned it, so C3 reached zero prompts in every run on record.
//
// Why this channel was fed rather than retired alongside `run.preflight`: nothing else in the
// pipeline reads the runtime console/network channels at all (measured across the dispatched
// scenario prompts on this host — the only hits are a QA plan's own "with network inspection
// enabled" step text, which names no way to read anything and no way to report it). Deleting
// it would delete the skill's only runtime error-channel capture. The preflight's inputs were
// hand-counted live observations; these are machine-derivable from the CLI itself.
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { writeJson, nowIso } from '../../../../../lib/json-io.mjs'
import { decideCaptureCapability } from './captureAdapter.mjs'

const execFileAsync = promisify(execFile)

// Pure: the bare semver `playwright-cli --version` prints ("0.1.8\n").
//
// MUST return null rather than the raw text when there is no version in it.
// `decideCaptureCapability` tests `!cliVersion` — a truthiness test, not a minimum — so any
// truthy string enables C3. A shell's "command not found" banner is truthy, and returning it
// would turn a MISSING binary into a capable one.
export function parseCliVersion(stdout) {
  const match = String(stdout ?? '').match(/\b(\d+\.\d+\.\d+(?:[-+][\w.]+)?)\b/)
  return match ? match[1] : null
}

// Pure: does this `--help` text offer the two DevTools capture verbs?
//
// Anchored on the verb being a WHOLE word at the start of an indented help line, because the
// Network section lists `network-state-set` and `route-list` — a bare substring test reports
// the `network` capture verb present on a CLI that only offers request mocking.
export function detectCaptureChannels(helpText) {
  const text = String(helpText ?? '')
  const hasVerb = (verb) => new RegExp(`^\\s+${verb}(?=\\s|$)`, 'm').test(text)
  return { console: hasVerb('console'), network: hasVerb('network') }
}

// I/O: ask the installed playwright-cli what it is and what it can do. Two short spawns,
// once per run. Errors are the CALLER's to record — see ensureRunCapture — because a missing
// or broken CLI is a reportable capability outcome, not a stage-ending fault.
export async function probePlaywrightCli() {
  const run = async (args) => (await execFileAsync('playwright-cli', args, { timeout: 20_000 })).stdout
  const [version, help] = await Promise.all([run(['--version']), run(['--help'])])
  return { cliVersion: parseCliVersion(version), channels: detectCaptureChannels(help) }
}

// The C2 decision, recorded per run so it is an EXPLICIT off rather than an absent key.
//
// C2 is deliberately NOT enabled by this change, and deliberately no longer gated on the
// capture capability either — see derivePhase2PromptOpts (../scenario-execution/phase2Wiring.mjs).
// C3 is read-only and report-only, so turning it on across every scenario is additive. C2 DRIVES
// THE BROWSER — undo/redo, a residual sweep of the source, opening and SAVING a config dialog —
// inside the scenario's own budget, and can itself change product state. That is a separate
// behaviour change needing its own live verification. The generic prompt no longer carries
// feature-specific defect numbers, and the dispatch path selects P1/P2/P3 independently from
// the current scenario; this recorded switch still keeps all three off by default. An operator
// can opt a run in by setting `probes.c2Enabled` in its run.json; this writer never overrides it.
export const C2_PROBE_DECISION = Object.freeze({
  c2Enabled: false,
  reason: 'C2 adversarial probes drive the browser and mutate product state — off until they have their own live verification; set probes.c2Enabled in run.json to opt a run in',
})

// I/O: probe once per run and persist the result to run.json. Idempotent by the presence of
// `run.capture`, so the two entry points that call it (the execution stage and prep-batch,
// which selects its own batch and never passes through the stage) probe at most once between
// them, and a resumed run reuses the decision its prompts were already built against.
//
// `probe` is injected for tests only; production takes the default.
export async function ensureRunCapture({ runPath, run, probe = probePlaywrightCli }) {
  if (run?.capture) return run

  // A probe failure is RECORDED, never thrown. The run degrades to exactly today's behaviour
  // (C3 off) and states the cause in the one place a later reader will look, instead of taking
  // down a stage over a capability question.
  let decision
  try {
    const { cliVersion, channels } = await probe()
    decision = decideCaptureCapability({ cliVersion, channels })
  } catch (err) {
    decision = decideCaptureCapability({ cliVersion: null, channels: {} })
    decision = { ...decision, reason: `playwright-cli capability probe failed — C3 disabled: ${err.message}` }
  }

  const next = {
    ...run,
    capture: { ...decision, probed_at: nowIso() },
    probes: run?.probes ?? C2_PROBE_DECISION,
  }
  await writeJson(runPath, next)
  return next
}
