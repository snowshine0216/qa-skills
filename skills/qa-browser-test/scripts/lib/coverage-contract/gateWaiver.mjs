// Task: BCIN-8194 Phase 2a — the recorded run-accounting gate waiver.
//
// A v3 run can legitimately violate a gate for a reason no code change can fix: BCIN-8194's
// P0/P1 fixture-block rate was irreducibly > 0 because no Android client exists on the test
// host. Before this module, `checkAmplificationGates` had no waiver path and
// `p0p1FixtureBlockMax` is a frozen 0, so runStage threw on `!completion.gates.ok` before
// ever reaching finishStageWithEvent — the run could not complete and the execution stage
// never recorded a terminal `end` event.
//
// The override is deliberately an on-disk, attributed FILE rather than an env var: a waiver
// must leave a trace in the run artifacts, be reviewable in a diff, and name a human. It is
// written by an explicit CLI verb (`waive-gate`), never inferred. Unknown gate names are
// rejected HERE, at the I/O boundary — the pure gate checker stays non-throwing and simply
// never matches an unrecognized id (see amplificationMetrics.mjs's normalizeWaivers).
//
// Pure functions at the core; file I/O only in readGateWaiver/writeGateWaiver.

import { join } from 'node:path'
import { readFile } from 'node:fs/promises'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { AMPLIFICATION_GATE_IDS } from './amplificationMetrics.mjs'

export const GATE_WAIVER_FILENAME = 'coverage_v3_gate_waiver.json'

const KNOWN_GATES = Object.freeze(Object.values(AMPLIFICATION_GATE_IDS))

// Pure: throw unless `gate` names a real run-accounting gate. This is the loud validation
// the pure checker deliberately does not do — a typo'd gate name must never look like a
// successful waiver.
export function assertKnownGate(gate) {
  if (typeof gate !== 'string' || !KNOWN_GATES.includes(gate)) {
    const error = new Error(`unknown gate "${gate ?? ''}" — valid gates: ${KNOWN_GATES.join(', ')}`)
    error.code = 'UNKNOWN_GATE'
    throw error
  }
  return gate
}

function requireText(value, field) {
  if (typeof value !== 'string' || value.trim() === '') {
    const error = new Error(`gate waiver requires a non-empty ${field}`)
    error.code = 'WAIVER_INCOMPLETE'
    throw error
  }
  return value.trim()
}

// Pure: append (or replace) one gate's waiver. Never mutates `document`. A waiver is only
// accepted complete — a gate that is really being overridden must say why and by whom.
export function addWaiver(document, { gate, reason, approved_by: approvedBy }, ts) {
  assertKnownGate(gate)
  const entry = {
    gate,
    reason: requireText(reason, 'reason'),
    approved_by: requireText(approvedBy, 'approved_by'),
    waived_at: ts ?? new Date().toISOString(),
  }
  const existing = Array.isArray(document?.waivers) ? document.waivers : []
  return { ...document, waivers: [...existing.filter((w) => w.gate !== gate), entry] }
}

// Pure: the gate ids a waiver document covers — the exact shape checkAmplificationGates
// accepts as its second argument.
export function waivedGateIds(document) {
  return Array.isArray(document?.waivers)
    ? document.waivers.map((w) => w?.gate).filter((gate) => typeof gate === 'string')
    : []
}

// An absent file means "no waiver", which is the correct default. A PRESENT but corrupt
// file is an error: silently treating it as "no waiver" would turn an intended override
// into an unexplained gate failure, and silently treating it as "waive everything" would
// be far worse.
export async function readGateWaiver(runDir) {
  let raw
  try {
    raw = await readFile(join(runDir, GATE_WAIVER_FILENAME), 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return { waivers: [] }
    throw new Error(`failed to read gate waiver ${join(runDir, GATE_WAIVER_FILENAME)}: ${error.message}`)
  }
  try {
    return JSON.parse(raw)
  } catch {
    throw new Error(`failed to parse gate waiver file ${join(runDir, GATE_WAIVER_FILENAME)}: invalid JSON`)
  }
}

export async function writeGateWaiver(runDir, document) {
  await writeJsonAtomic(join(runDir, GATE_WAIVER_FILENAME), document)
}
