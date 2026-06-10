// Mini T1 trace-replay (HANDOFF-verification.md item #4).
// Feeds REAL captured playwright signals through the actual Plan-A modules and
// demonstrates the cross-channel signalKey collapse — both a NAIVE adapter mapping
// (status from a field only) and a CORRECTED mapping (status also parsed from console
// "Failed to load resource ... status of NNN" prose). No mocks of the modules under test.
import { readFileSync } from 'node:fs'
import { signalKey } from '../../../skills/qa-browser-test/scripts/lib/errorSignal.mjs'
import { dedupeSignals, classifyIntermittency } from '../../../skills/qa-browser-test/scripts/lib/errorChannel.mjs'
import { computeFingerprint, redactEvidence } from '../../../skills/qa-browser-test/scripts/lib/defectFingerprint.mjs'
import { appendDefect, readDefects } from '../../../skills/qa-browser-test/scripts/lib/productDefectStore.mjs'

const cap = JSON.parse(JSON.parse(readFileSync(new URL('./fixtures/structured-capture.json', import.meta.url), 'utf8')))

const LEVEL = { error: 'error', warning: 'warning', info: 'info', log: 'info' }
const STATUS_IN_PROSE = /status of (\d{3})\b/i

// --- adapter: structured capture -> ErrorSignal[] -------------------------------
// `ts` is stamped from capture order (the structured page.on events have no ts;
// playwright-cli's console .log carries only a relative-ms prefix).
function toSignals(capture, { parseConsoleStatus }) {
  const signals = []
  let ts = 0
  for (const c of capture.consoleEvents) {
    const proseStatus = parseConsoleStatus ? Number(STATUS_IN_PROSE.exec(c.text)?.[1]) || null : null
    signals.push({
      channel: 'console',
      level: LEVEL[c.type] ?? 'info',
      url: c.url ?? '',
      status: proseStatus,          // console events expose NO status field
      message: c.text ?? '',
      ts: ts++,
    })
  }
  for (const n of capture.networkEvents) {
    // only surface failures as error signals (>=400 or requestfailed); 2xx ignored
    const isFailure = n.kind === 'requestfailed' || (typeof n.status === 'number' && n.status >= 400)
    if (!isFailure) continue
    signals.push({
      channel: 'network',
      level: 'error',
      url: n.url ?? '',
      status: n.kind === 'requestfailed' ? null : n.status,  // refused -> null (NOT 0)
      message: n.kind === 'requestfailed' ? (n.failure ?? 'request failed') : `${n.status} ${n.statusText}`,
      ts: ts++,
    })
  }
  return signals
}

function showKeys(label, signals) {
  console.log(`\n=== ${label} : ${signals.length} raw signals ===`)
  const deduped = dedupeSignals(signals)
  for (const d of deduped) {
    console.log(`  [${[...d.channels].join('+').padEnd(15)}] x${d.occurrences}  ${signalKey(d)}`)
  }
  return deduped
}

const naive = toSignals(cap, { parseConsoleStatus: false })
const corrected = toSignals(cap, { parseConsoleStatus: true })

console.log('################ NAIVE adapter (console status = null) ################')
const dedupNaive = showKeys('naive', naive)
console.log('################ CORRECTED adapter (console status parsed from prose) ################')
const dedupCorrected = showKeys('corrected', corrected)

// collapse metric: how many keys have BOTH channels
const both = (deduped) => deduped.filter((d) => d.channels.size > 1)
console.log(`\nCross-channel collapsed keys (console+network in one): naive=${both(dedupNaive).length}  corrected=${both(dedupCorrected).length}`)

// --- intermittency over 3 identical attempts (stable-failure check) -------------
const attempts = [corrected, corrected, corrected]
const intermittency = classifyIntermittency(attempts)
console.log(`\n=== intermittency (3 identical attempts) ===`)
for (const i of intermittency) {
  console.log(`  conf=${i.confidence.toFixed(2)} stable=${i.stable} ${signalKey(i.signal)}`)
}

// --- fingerprint + redaction + store round-trip on a realistic MSTR-style signal -
const mstrSignal = {
  channel: 'network',
  level: 'error',
  url: 'https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary/api/documents/ABC?authToken=secret123&pwd=hunter2',
  status: 500,
  message: 'host 10.0.0.5 unreachable; request failed: GET /api/documents/ABC returned 500; Authorization: Bearer eyJ.abc.def',
  ts: 99,
}
const fp = computeFingerprint({ source: 'Library', signal: mstrSignal, operation: 'open-dossier', invId: 'inv-1' })
const redacted = redactEvidence(mstrSignal.message)
console.log(`\n=== fingerprint + redaction (realistic MSTR signal) ===`)
console.log(`  fingerprint: ${fp}`)
console.log(`  redacted msg: ${redacted}`)
console.log(`  redacted url: ${redactEvidence(mstrSignal.url)}`)

// --- product-defect store round-trip --------------------------------------------
const outFile = new URL('./fixtures/defects-replay.jsonl', import.meta.url).pathname
const defect = {
  detected_at: '2026-06-10T06:03:17Z',
  scenario_id: 'probe-001',
  severity: 'high',
  title: '500 on documents API',
  fingerprint: fp,
  source: 'Library',
  observed: redacted,
  expected: '200 OK with document model',
  evidence: { channel: 'network', url: redactEvidence(mstrSignal.url), status: 500, message: redacted },
}
const written = await appendDefect(outFile, defect)
const readBack = await readDefects(outFile)
console.log(`\n=== store round-trip ===`)
console.log(`  appended triage_state=${written.triage_state}  read-back count=${readBack.length}`)
console.log(`  evidence persisted as object with nested fields: ${JSON.stringify(readBack[readBack.length - 1].evidence)}`)
