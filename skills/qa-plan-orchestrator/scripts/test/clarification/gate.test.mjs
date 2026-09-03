import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import ExcelJS from 'exceljs'
import { emitClarificationRound } from '../../lib/clarification/emitRound.mjs'
import { runClarificationGate } from '../../lib/clarification/gate.mjs'
import { ingestJsonPath, ingestProvenancePath, outstandingPath } from '../../lib/clarification/roundPaths.mjs'
import { OrchestratorSpawnSignal } from '../../lib/spawnAgents.mjs'
import { buildClarificationPacket } from '../../lib/clarification/packet.mjs'
import { CONSUME, overlaySpine, proposal } from './fixtures.mjs'

const ASKED_AT = '2026-09-02T12:00:00Z'
const NOW = '2026-09-02T15:00:00Z'
const FEATURE = 'WIDGET-1'
const ENV = Object.freeze({
  FQPO_FEATURE_TYPE: 'enhancement',
  FQPO_CLARIFICATION_DECIDED_BY: 'ada@example.com',
  FQPO_CLARIFICATION_ROLE: 'QA',
})
const temps = []

afterEach(() => {
  while (temps.length > 0) rmSync(temps.pop(), { recursive: true, force: true })
})

function runDir() {
  const dir = mkdtempSync(join(tmpdir(), 'qpo-clarification-gate-'))
  temps.push(dir)
  mkdirSync(join(dir, 'context'), { recursive: true })
  mkdirSync(join(dir, 'clarification'), { recursive: true })
  return dir
}

function sha256File(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex')
}

function twoItemProposals() {
  return [proposal({ proposed_closing_values: [] })]
}

function twoItemSpine() {
  return overlaySpine(['compose', 'consume'])
}

function writeSpine(dir, spine = twoItemSpine()) {
  writeFileSync(join(dir, 'coverage_spine.json'), `${JSON.stringify(spine, null, 2)}\n`)
}

function acceptedNotApplicable(coord = CONSUME) {
  return {
    question_id: 'clq_overlay_consume',
    implicated_property: 'applicability',
    status: 'accepted',
    selected_choice_id: 'ch_not_applicable',
    coverage_coordinates: [{ ...coord }],
    closing_value: { decision: 'not_applicable' },
    choices: [{
      choice_id: 'ch_not_applicable',
      closing_value: { decision: 'not_applicable' },
      impact: 'not_applicable',
    }],
  }
}

function twoItemPacket() {
  return buildClarificationPacket({
    featureId: FEATURE,
    askedAt: ASKED_AT,
    proposals: twoItemProposals(),
    spine: twoItemSpine(),
    featureType: 'enhancement',
    legacyReference: null,
  }).packet
}

function itemByProperty(packet, property) {
  return packet.items.find((item) => item.implicated_property === property)
}

function closingChoice(item) {
  return item.choices.find((choice) => choice.closing_value)
}

function acceptedFromItem(item, overrides = {}) {
  const choice = closingChoice(item)
  return {
    question_id: item.question_id,
    claim_statement: item.claim_statement,
    evidence_refs: (item.evidence_refs || []).map((ref) => ({ ...ref })),
    implicated_property: item.implicated_property,
    status: 'accepted',
    selected_choice_id: choice.choice_id,
    coverage_coordinates: (item.coverage_coordinates || []).map((entry) => ({ ...entry })),
    closing_value: choice.closing_value,
    choices: item.choices,
    ...overrides,
  }
}

function writeDecisions(dir, items) {
  const decisions = Object.fromEntries(items.map((item) => [item.question_id, item]))
  writeFileSync(join(dir, 'clarification', 'decisions.json'), `${JSON.stringify(decisions, null, 2)}\n`)
}

function readOutstandingPacket(dir) {
  const outstanding = JSON.parse(readFileSync(outstandingPath(dir), 'utf8'))
  return {
    outstanding,
    packet: JSON.parse(readFileSync(outstanding.packet_path, 'utf8')),
  }
}

function gateInput(dir, extras = {}) {
  return {
    featureId: FEATURE,
    runDir: dir,
    resumeVerb: 'resume',
    recapture: async () => {},
    proposals: twoItemProposals(),
    askedAt: ASKED_AT,
    now: NOW,
    spine: twoItemSpine(),
    env: ENV,
    ...extras,
  }
}

async function fillWorkbook(path, fills) {
  const book = new ExcelJS.Workbook()
  await book.xlsx.readFile(path)
  const questions = book.getWorksheet('Questions')
  for (const fill of fills) {
    const last = Number(questions.actualRowCount || questions.rowCount || 2)
    for (let row = 2; row <= last; row += 1) {
      if (questions.getCell(`K${row}`).value === fill.question_id) {
        if (fill.choice != null) questions.getCell(`F${row}`).value = fill.choice
        break
      }
    }
  }
  await book.xlsx.writeFile(path)
}

async function seedOutstanding(dir) {
  writeSpine(dir)
  return emitClarificationRound({ runDir: dir, packet: twoItemPacket(), featureId: FEATURE })
}

describe('runClarificationGate', () => {
  it('throws exit-code 9 with the halt token and NEXT_ACTION when items remain', async () => {
    const dir = runDir()
    writeSpine(dir)
    try {
      await runClarificationGate({
        featureId: FEATURE,
        runDir: dir,
        resumeVerb: 'resume',
        recapture: async () => {},
        proposals: twoItemProposals(),
        askedAt: ASKED_AT,
        now: NOW,
        spine: twoItemSpine(),
      })
      throw new Error('expected halt')
    } catch (error) {
      expect(error.code).toBe(9)
      expect(error.message).toContain('HALT_CLARIFICATION_UNRESOLVED')
      expect(error.message).toContain('NEXT_ACTION')
      expect(error.message).toMatch(/--resume/)
    }
  })

  it('restores previous context on recapture failure and does not ingest or rewrite originals', async () => {
    const dir = runDir()
    const emitted = await seedOutstanding(dir)
    const marker = join(dir, 'context', 'marker.txt')
    writeFileSync(marker, 'previous')
    const packetHash = sha256File(emitted.packet_path)
    const xlsxHash = sha256File(emitted.workbook_path)
    await expect(runClarificationGate({
      featureId: FEATURE,
      runDir: dir,
      resumeVerb: 'resume',
      recapture: async () => {
        writeFileSync(marker, 'mutated')
        throw new Error('look failed')
      },
      proposals: twoItemProposals(),
      askedAt: ASKED_AT,
      now: NOW,
    })).rejects.toThrow(/look failed/)
    expect(readFileSync(marker, 'utf8')).toBe('previous')
    expect(existsSync(ingestJsonPath(dir, emitted.packet_sha256))).toBe(false)
    expect(existsSync(ingestProvenancePath(dir, emitted.packet_sha256))).toBe(false)
    expect(sha256File(emitted.packet_path)).toBe(packetHash)
    expect(sha256File(emitted.workbook_path)).toBe(xlsxHash)
  })

  it('does not treat a spawn signal as recapture failure', async () => {
    const dir = runDir()
    await seedOutstanding(dir)
    const marker = join(dir, 'context', 'marker.txt')
    writeFileSync(marker, 'previous')
    const signal = new OrchestratorSpawnSignal('/tmp/manifest.json')
    await expect(runClarificationGate({
      featureId: FEATURE,
      runDir: dir,
      recapture: async () => {
        writeFileSync(marker, 'in-flight')
        throw signal
      },
      proposals: twoItemProposals(),
      askedAt: ASKED_AT,
      now: NOW,
    })).rejects.toBe(signal)
    expect(readFileSync(marker, 'utf8')).toBe('in-flight')
    expect(existsSync(ingestJsonPath(dir, readFileSync(join(dir, 'clarification', 'outstanding.json'), 'utf8') && JSON.parse(readFileSync(join(dir, 'clarification', 'outstanding.json'), 'utf8')).packet_sha256))).toBe(false)
  })

  it('overlays accepted in-menu not_applicable onto the live spine', async () => {
    const dir = runDir()
    writeSpine(dir)
    writeFileSync(join(dir, 'clarification', 'decisions.json'), `${JSON.stringify({
      clq_overlay_consume: acceptedNotApplicable(CONSUME),
    }, null, 2)}\n`)
    try {
      await runClarificationGate({
        featureId: FEATURE,
        runDir: dir,
        recapture: async () => {},
        proposals: twoItemProposals(),
        askedAt: ASKED_AT,
        now: NOW,
      })
    } catch (error) {
      expect(error.code).toBe(9)
    }
    const spine = JSON.parse(readFileSync(join(dir, 'coverage_spine.json'), 'utf8'))
    expect(spine['out-of-scope']).toEqual([
      { kind: 'platform', token: CONSUME.token, mode: CONSUME.mode },
    ])
  })

  it('refuses an unknown reask id without exit 9', async () => {
    const dir = runDir()
    writeSpine(dir)
    writeFileSync(join(dir, 'clarification', 'decisions.json'), `${JSON.stringify({
      clq_known: { question_id: 'clq_known', status: 'accepted', selected_choice_id: 'ch_1' },
    }, null, 2)}\n`)
    try {
      await runClarificationGate({
        featureId: FEATURE,
        runDir: dir,
        recapture: async () => {},
        proposals: twoItemProposals(),
        reaskIds: ['clq_missing'],
        askedAt: ASKED_AT,
        now: NOW,
      })
      throw new Error('expected refuse')
    } catch (error) {
      expect(error.code).not.toBe(9)
      expect(error.message).toContain('clq_missing')
    }
  })

  it('propagates OrchestratorSpawnSignal when claims are missing outside materialize', async () => {
    const dir = runDir()
    writeSpine(dir)
    await expect(runClarificationGate({
      featureId: FEATURE,
      runDir: dir,
      recapture: async () => {},
      askedAt: ASKED_AT,
      now: NOW,
      env: {},
    })).rejects.toBeInstanceOf(OrchestratorSpawnSignal)
  })

  it('proceeds when the rebuilt packet has no asked items', async () => {
    const dir = runDir()
    writeSpine(dir, overlaySpine(['compose']))
    const result = await runClarificationGate({
      featureId: FEATURE,
      runDir: dir,
      recapture: async () => {},
      proposals: [],
      askedAt: ASKED_AT,
      now: NOW,
    })
    expect(result.proceed).toBe(true)
    expect(result.packet.items).toEqual([])
  })

  it('proceeds after closed ingest and does not mint a successor original', async () => {
    const dir = runDir()
    const emitted = await seedOutstanding(dir)
    const packet = JSON.parse(readFileSync(emitted.packet_path, 'utf8'))
    await fillWorkbook(emitted.workbook_path, packet.items.map((item) => ({
      question_id: item.question_id,
      choice: closingChoice(item).label,
    })))
    const result = await runClarificationGate(gateInput(dir, { askedAt: NOW }))
    expect(result.proceed).toBe(true)
    expect(result.packet.items).toEqual([])
    expect(JSON.parse(readFileSync(outstandingPath(dir), 'utf8')).packet_sha256).toBe(emitted.packet_sha256)
  })

  it('omits accepted identities from a successor halt packet', async () => {
    const dir = runDir()
    writeSpine(dir)
    const packet = twoItemPacket()
    const transition = itemByProperty(packet, 'expected_transition')
    const applicability = itemByProperty(packet, 'applicability')
    writeDecisions(dir, [acceptedFromItem(transition)])
    try {
      await runClarificationGate(gateInput(dir, { askedAt: NOW }))
      throw new Error('expected halt')
    } catch (error) {
      expect(error.code).toBe(9)
    }
    const next = readOutstandingPacket(dir)
    expect(next.packet.items.map((item) => item.question_id)).not.toContain(transition.question_id)
    expect(next.packet.items.map((item) => item.question_id)).toContain(applicability.question_id)
    expect(next.packet.items.every((item) => item.status === 'open')).toBe(true)
  })

  it('reasks a named accepted id as open and halts', async () => {
    const dir = runDir()
    writeSpine(dir)
    const packet = twoItemPacket()
    const transition = itemByProperty(packet, 'expected_transition')
    writeDecisions(dir, packet.items.map((item) => acceptedFromItem(item)))
    try {
      await runClarificationGate(gateInput(dir, {
        askedAt: NOW,
        reaskIds: [transition.question_id],
      }))
      throw new Error('expected halt')
    } catch (error) {
      expect(error.code).toBe(9)
    }
    const next = readOutstandingPacket(dir)
    expect(next.packet.items.map((item) => item.question_id)).toEqual([transition.question_id])
    expect(next.packet.items[0].status).toBe('open')
  })

  it('re-arms an accepted id whose evidence bindings no longer match', async () => {
    const dir = runDir()
    writeSpine(dir)
    const packet = twoItemPacket()
    const transition = itemByProperty(packet, 'expected_transition')
    writeDecisions(dir, packet.items.map((item) => (
      item.question_id === transition.question_id
        ? acceptedFromItem(item, { claim_statement: 'stale evidence binding' })
        : acceptedFromItem(item)
    )))
    try {
      await runClarificationGate(gateInput(dir, { askedAt: NOW }))
      throw new Error('expected halt')
    } catch (error) {
      expect(error.code).toBe(9)
    }
    const next = readOutstandingPacket(dir)
    expect(next.packet.items.map((item) => item.question_id)).toEqual([transition.question_id])
    expect(next.packet.items[0].status).toBe('open')
  })
})
