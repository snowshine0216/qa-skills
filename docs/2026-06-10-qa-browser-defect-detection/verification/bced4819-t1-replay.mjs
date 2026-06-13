// BCED-4819 T1 defect-driven replay (manual; to be formalized into Plan D's eval harness).
//
// Proves the LANDED C3 detection pipeline (Plan A + C adapter) surfaces the real defect
// SIGNATURES from output/defects-analysis/BCED-4819/BCED-4819_REPORT_FINAL.md, with
// negative controls that must stay clean. This validates detection LOGIC given the
// captures — it does NOT prove the live run produces these captures (that is T2, live).
//
// Run: node docs/2026-06-10-qa-browser-defect-detection/verification/bced4819-t1-replay.mjs

import { parseStructuredCapture, normalizeCapture } from '../../../skills/qa-browser-test/scripts/lib/captureAdapter.mjs'
import { dedupeSignals, applyAllowlist, classifyIntermittency, serializeDedupedSignal } from '../../../skills/qa-browser-test/scripts/lib/errorChannel.mjs'
import { computeFingerprint } from '../../../skills/qa-browser-test/scripts/lib/defectFingerprint.mjs'
import { validateProductDefect } from '../../../skills/qa-browser-test/scripts/lib/productDefect.mjs'

const HOST = 'https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary'

// Conservative allowlist — only known telemetry noise. Everything else is kept.
const ALLOWLIST = [{ id: 'telemetry', urlPattern: '/telemetry/', reason: 'known analytics beacon' }]

// The C3 pipeline exactly as the executor preamble (renderC3ReadLoopBlock) drives it.
function detect(capture) {
  const signals = normalizeCapture(parseStructuredCapture(capture))
  const deduped = dedupeSignals(signals)
  const { kept, suppressed } = applyAllowlist(deduped, ALLOWLIST)
  return { signals, deduped, kept, suppressed }
}

const cases = [
  {
    key: 'BCED-5979',
    label: 'Copy group with filter → JS crash (console pageerror)',
    operation: 'Copy Group',
    capture: {
      consoleEvents: [
        { kind: 'console', type: 'log', text: 'duplicate group: building member set', url: HOST }, // benign info → dropped
        { kind: 'pageerror', text: 'TypeError: AG.getFilterType is not a function' },               // THE crash → survives
      ],
      networkEvents: [
        { kind: 'requestfinished', url: `${HOST}/api/documents/F94830/instances`, status: 200, statusText: 'OK' }, // benign → dropped
      ],
    },
    expect: (r) => r.kept.length === 1
      && r.kept[0].channel === 'console'
      && /AG\.getFilterType is not a function/.test(r.kept[0].message),
  },
  {
    key: 'BCED-5986',
    label: 'Copy group to existing chapter → "invalid argument" server error (network)',
    operation: 'Copy To',
    capture: {
      consoleEvents: [
        // resource-load echo of the failed request → dropped (Amendment A: trust network)
        { kind: 'console', type: 'error', text: 'Failed to load resource: the server responded with a status of 400 (Bad Request)' },
      ],
      networkEvents: [
        { kind: 'requestfinished', url: `${HOST}/api/documents/F94830/chapters/copy`, status: 400, statusText: 'You have included an invalid argument' },
      ],
    },
    // One surviving signal (the network 400), NOT two — the console echo is collapsed/dropped.
    expect: (r) => r.kept.length === 1
      && r.kept[0].channel === 'network'
      && r.kept[0].status === 400
      && /invalid argument/i.test(r.kept[0].message),
  },
  {
    key: 'NEG-clean-copy',
    label: 'Negative control: clean copy (info logs + 200 + telemetry 503)',
    operation: 'Copy To',
    capture: {
      consoleEvents: [
        { kind: 'console', type: 'log', text: 'group copied', url: HOST },
        { kind: 'console', type: 'info', text: 'render complete', url: HOST },
      ],
      networkEvents: [
        { kind: 'requestfinished', url: `${HOST}/api/documents/F94830/instances`, status: 200, statusText: 'OK' },
        { kind: 'requestfinished', url: `${HOST}/telemetry/collect`, status: 503, statusText: 'Service Unavailable' }, // suppressed by allowlist
      ],
    },
    expect: (r) => r.kept.length === 0 && r.suppressed.length === 1,
  },
]

let allPass = true
console.log('\n=== BCED-4819 T1 defect-driven replay (landed C3 pipeline) ===\n')
for (const c of cases) {
  const r = detect(c.capture)
  const pass = c.expect(r)
  allPass = allPass && pass
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${c.key}  ${c.label}`)
  console.log(`      signals=${r.signals.length} deduped=${r.deduped.length} kept=${r.kept.length} suppressed=${r.suppressed.length}`)
  for (const s of r.kept) {
    const fp = computeFingerprint({ source: s.channel, signal: s, operation: c.operation })
    // Build the product-defect record the executor would emit from a surviving signal.
    const defect = validateProductDefect({
      detected_at: '2026-06-10T00:00:00.000Z',
      scenario_id: `repro-${c.key}`,
      severity: 'high',
      title: `${c.key}: ${c.label}`,
      fingerprint: fp,
      source: s.channel,
      observed: s.message,
      expected: 'no console/network error during the operation',
      evidence: { screenshots: [], console: s.channel === 'console' ? [s.message] : [], network: s.channel === 'network' ? [serializeDedupedSignal(s)] : [] },
    })
    console.log(`      → candidate fingerprint=${fp.slice(0, 12)} severity=${defect.severity} triage=${defect.triage_state}`)
  }
  for (const sup of r.suppressed) console.log(`      ⊘ suppressed by rule '${sup.rule.id}': ${sup.signal.url}`)
}

// Intermittency: 5979 is occasionally intermittent (report: "dismiss-OK + retry").
// Prove a transient is RETAINED as a candidate, not dropped.
console.log('\n--- intermittency (5979 seen in 2 of 3 retries) ---')
const crash = { channel: 'console', level: 'error', url: '', status: null, message: 'TypeError: AG.getFilterType is not a function', ts: 0 }
const perAttempt = [[crash], [], [crash]]
const intermittent = classifyIntermittency(perAttempt)
const im = intermittent[0]
const imPass = im && im.stable === false && im.reproductions === 2 && im.attempts === 3 && Math.abs(im.confidence - 2 / 3) < 1e-9
allPass = allPass && imPass
console.log(`${imPass ? 'PASS' : 'FAIL'}  intermittent candidate retained: reproductions=${im?.reproductions}/${im?.attempts} confidence=${im?.confidence?.toFixed(2)} stable=${im?.stable}`)

console.log(`\n=== VERDICT: ${allPass ? 'GO — C3 detection catches 5979 + 5986 signatures; controls clean; transient retained' : 'FAIL'} ===\n`)
process.exit(allPass ? 0 : 1)
