// Phase 2a of the BCIN-8194 improvement plan — the recorded gate waiver.
//
// A v3 run whose P0/P1 fixture-block rate is irreducibly > 0 (BCIN-8194: no Android client
// exists on the host, so 4 P1 units can never run) could not complete: runStage threw on
// `!completion.gates.ok` BEFORE finishStageWithEvent, so the execution stage never even
// recorded a terminal `end` event. The waiver is the explicit, on-disk, attributed override
// — never an env var, because an env var leaves no trace in the run artifacts.

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  GATE_WAIVER_FILENAME,
  assertKnownGate,
  addWaiver,
  waivedGateIds,
  readGateWaiver,
  writeGateWaiver,
} from '../../lib/coverage-contract/gateWaiver.mjs'
import { AMPLIFICATION_GATE_IDS } from '../../lib/coverage-contract/amplificationMetrics.mjs'

let runDir
beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'gatewaiver-')) })
afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

const WAIVER = { gate: 'p0p1_fixture_block', reason: 'no Android client on this host', approved_by: 'qa-lead' }

describe('assertKnownGate', () => {
  it('accepts every id in AMPLIFICATION_GATE_IDS', () => {
    for (const id of Object.values(AMPLIFICATION_GATE_IDS)) {
      expect(() => assertKnownGate(id)).not.toThrow()
    }
  })

  it('refuses an unknown gate name and names the valid ones', () => {
    expect(() => assertKnownGate('p0p1_fixture_blocks')).toThrow(/unknown gate/i)
    expect(() => assertKnownGate('p0p1_fixture_blocks')).toThrow(/p0p1_fixture_block/)
  })

  it('refuses an empty or non-string gate name', () => {
    expect(() => assertKnownGate('')).toThrow(/unknown gate/i)
    expect(() => assertKnownGate(undefined)).toThrow(/unknown gate/i)
  })
})

describe('addWaiver (pure)', () => {
  it('appends a waiver carrying gate, reason, approved_by and a timestamp', () => {
    const doc = addWaiver({ waivers: [] }, WAIVER, '2026-07-27T00:00:00.000Z')
    expect(doc.waivers).toHaveLength(1)
    expect(doc.waivers[0]).toMatchObject(WAIVER)
    expect(doc.waivers[0].waived_at).toBe('2026-07-27T00:00:00.000Z')
  })

  it('does not mutate the document passed in', () => {
    const before = { waivers: [] }
    addWaiver(before, WAIVER, '2026-07-27T00:00:00.000Z')
    expect(before).toEqual({ waivers: [] })
  })

  it('replaces an existing waiver for the same gate rather than duplicating it', () => {
    const first = addWaiver({ waivers: [] }, WAIVER, '2026-07-27T00:00:00.000Z')
    const second = addWaiver(first, { ...WAIVER, reason: 'revised', approved_by: 'qa-manager' }, '2026-07-27T01:00:00.000Z')
    expect(second.waivers).toHaveLength(1)
    expect(second.waivers[0].reason).toBe('revised')
    expect(second.waivers[0].approved_by).toBe('qa-manager')
  })

  it('keeps waivers for other gates when adding one', () => {
    const first = addWaiver({ waivers: [] }, WAIVER, '2026-07-27T00:00:00.000Z')
    const second = addWaiver(first, { gate: 'total_fixture_block', reason: 'r', approved_by: 'a' }, '2026-07-27T01:00:00.000Z')
    expect(second.waivers.map((w) => w.gate).sort()).toEqual(['p0p1_fixture_block', 'total_fixture_block'])
  })

  it('requires a non-empty reason and approved_by — an unattributed waiver is refused', () => {
    expect(() => addWaiver({ waivers: [] }, { gate: 'p0p1_fixture_block', reason: '', approved_by: 'a' })).toThrow(/reason/i)
    expect(() => addWaiver({ waivers: [] }, { gate: 'p0p1_fixture_block', reason: 'r', approved_by: '  ' })).toThrow(/approved.by/i)
  })

  it('refuses an unknown gate', () => {
    expect(() => addWaiver({ waivers: [] }, { gate: 'nope', reason: 'r', approved_by: 'a' })).toThrow(/unknown gate/i)
  })
})

describe('waivedGateIds (pure)', () => {
  it('returns the gate ids of a waiver document', () => {
    const doc = addWaiver({ waivers: [] }, WAIVER, '2026-07-27T00:00:00.000Z')
    expect(waivedGateIds(doc)).toEqual(['p0p1_fixture_block'])
  })

  it('returns [] for a missing/empty/garbage document', () => {
    expect(waivedGateIds(null)).toEqual([])
    expect(waivedGateIds({})).toEqual([])
    expect(waivedGateIds({ waivers: 'nope' })).toEqual([])
  })
})

describe('readGateWaiver / writeGateWaiver (I/O boundary)', () => {
  it('reads an absent waiver file as an empty document — no waiver is the default', async () => {
    expect(await readGateWaiver(runDir)).toEqual({ waivers: [] })
  })

  it('round-trips through disk under the contract filename', async () => {
    await writeGateWaiver(runDir, addWaiver({ waivers: [] }, WAIVER, '2026-07-27T00:00:00.000Z'))
    expect(existsSync(join(runDir, GATE_WAIVER_FILENAME))).toBe(true)
    expect(GATE_WAIVER_FILENAME).toBe('coverage_v3_gate_waiver.json')
    const back = await readGateWaiver(runDir)
    expect(waivedGateIds(back)).toEqual(['p0p1_fixture_block'])
    expect(back.waivers[0].reason).toBe('no Android client on this host')
  })

  it('fails loudly on a corrupt waiver file rather than silently waiving nothing', async () => {
    writeFileSync(join(runDir, GATE_WAIVER_FILENAME), '{ not json', 'utf8')
    await expect(readGateWaiver(runDir)).rejects.toThrow(/gate waiver/i)
  })

  it('writes readable, diffable JSON', async () => {
    await writeGateWaiver(runDir, addWaiver({ waivers: [] }, WAIVER, '2026-07-27T00:00:00.000Z'))
    expect(readFileSync(join(runDir, GATE_WAIVER_FILENAME), 'utf8')).toContain('\n')
  })
})
