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
import { claimsFromProposals, EXECUTABLE_CORE } from '../../lib/clarification/closedClaims.mjs'
import { proposalsWithMissingCores } from '../../lib/clarification/missingCores.mjs'
import { EXTRA_PROPERTIES } from '../../lib/clarification/schema.mjs'
import { COMPOSE, CONSUME, closedCoreProposals, overlaySpine, proposal } from './fixtures.mjs'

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
  const detail = book.getWorksheet('QuestionDetail')
  for (const fill of fills) {
    const last = Number(questions.actualRowCount || questions.rowCount || 2)
    for (let row = 2; row <= last; row += 1) {
      if (questions.getCell(`K${row}`).value === fill.question_id) {
        if (fill.choice != null) questions.getCell(`F${row}`).value = fill.choice
        if (fill.other_payload != null) {
          const cellValue = typeof fill.other_payload === 'object'
            ? JSON.stringify(fill.other_payload)
            : fill.other_payload
          questions.getCell(`O${row}`).value = cellValue
          if (detail) detail.getCell(`K${row}`).value = cellValue
        }
        break
      }
    }
  }
  await book.xlsx.writeFile(path)
}

function composeExtras() {
  return EXTRA_PROPERTIES.map((implicated_property) => proposal({
    implicated_property,
    coverage_coordinates: [{ ...COMPOSE }],
    implication_citation: true,
    proposed_closing_values: [],
    question_text: `Clarify ${implicated_property}?`,
    claim_statement: `${implicated_property} is implicated.`,
  }))
}

function otherAccepted(item, payload) {
  return {
    question_id: item.question_id,
    claim_statement: item.claim_statement,
    evidence_refs: (item.evidence_refs || []).map((ref) => ({ ...ref })),
    implicated_property: item.implicated_property,
    status: 'accepted',
    selected_choice_id: 'other',
    other_payload: payload,
    coverage_coordinates: (item.coverage_coordinates || []).map((entry) => ({ ...entry })),
    choices: item.choices,
  }
}

function extrasPacket(extras, spine = overlaySpine(['compose'])) {
  return buildClarificationPacket({
    featureId: FEATURE,
    askedAt: ASKED_AT,
    proposals: extras,
    spine,
  }).packet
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

  it('halts with missing-core items after gaps-only ingest', async () => {
    const dir = runDir()
    const emitted = await seedOutstanding(dir)
    const packet = JSON.parse(readFileSync(emitted.packet_path, 'utf8'))
    await fillWorkbook(emitted.workbook_path, packet.items.map((item) => ({
      question_id: item.question_id,
      choice: closingChoice(item).label,
    })))
    try {
      await runClarificationGate(gateInput(dir, { askedAt: NOW }))
      throw new Error('expected halt')
    } catch (error) {
      expect(error.code).toBe(9)
      expect(error.name).toBe('ClarificationUnresolvedHalt')
    }
    const next = readOutstandingPacket(dir)
    expect(next.packet.items.length).toBeGreaterThan(0)
    expect(next.packet.items.every((item) => EXECUTABLE_CORE.includes(item.implicated_property))).toBe(true)
    expect(next.outstanding.packet_sha256).not.toBe(emitted.packet_sha256)
  })

  it('proceeds after closed cores and does not mint a successor original', async () => {
    const dir = runDir()
    writeSpine(dir, overlaySpine(['compose']))
    const result = await runClarificationGate(gateInput(dir, {
      proposals: closedCoreProposals(),
      spine: overlaySpine(['compose']),
      askedAt: NOW,
    }))
    expect(result.proceed).toBe(true)
    expect(result.packet.items).toEqual([])
    expect(existsSync(outstandingPath(dir))).toBe(false)
  })

  it('halts with a non-empty missing-core packet after extras are accepted', async () => {
    const dir = runDir()
    writeSpine(dir, overlaySpine(['compose', 'consume']))
    const extras = [COMPOSE, CONSUME].flatMap((coord) => EXTRA_PROPERTIES.map((property) => proposal({
      implicated_property: property,
      coverage_coordinates: [{ ...coord }],
      implication_citation: true,
      proposed_closing_values: [],
      question_text: `Clarify ${property}?`,
      claim_statement: `${property} is implicated.`,
    })))
    const packet = buildClarificationPacket({
      featureId: FEATURE,
      askedAt: ASKED_AT,
      proposals: extras,
      spine: overlaySpine(['compose', 'consume']),
    }).packet
    expect(packet.items).toHaveLength(16)
    writeDecisions(dir, packet.items.map((item) => ({
      question_id: item.question_id,
      claim_statement: item.claim_statement,
      evidence_refs: (item.evidence_refs || []).map((ref) => ({ ...ref })),
      implicated_property: item.implicated_property,
      status: 'accepted',
      selected_choice_id: 'other',
      other_payload: { statement: 'accepted extra' },
      coverage_coordinates: (item.coverage_coordinates || []).map((entry) => ({ ...entry })),
      choices: item.choices,
    })))
    try {
      await runClarificationGate(gateInput(dir, {
        proposals: extras,
        spine: overlaySpine(['compose', 'consume']),
        askedAt: NOW,
      }))
      throw new Error('expected halt')
    } catch (error) {
      expect(error.code).toBe(9)
      expect(error.name).toBe('ClarificationUnresolvedHalt')
      expect(error.message).toContain('HALT_CLARIFICATION_UNRESOLVED')
    }
    const next = readOutstandingPacket(dir)
    expect(next.packet.items.length).toBeGreaterThan(0)
    expect(next.packet.items.every((item) => EXECUTABLE_CORE.includes(item.implicated_property))).toBe(true)
    expect(new Set(next.packet.items.map((item) => item.implicated_property))).toEqual(new Set(EXECUTABLE_CORE))
  })

  it('does not mint a null-affected sibling or proceed while extras-and-core Other answers stay unresolved', async () => {
    const dir = runDir()
    const spine = overlaySpine(['compose'])
    writeSpine(dir, spine)
    const extras = composeExtras()
    const extraItems = extrasPacket(extras, spine).items
    const extraDecisions = extraItems.map((item) => otherAccepted(item, { statement: 'accepted extra' }))
    const beforeClaims = claimsFromProposals(
      extras,
      Object.fromEntries(extraDecisions.map((row) => [row.question_id, row])),
      FEATURE,
    )
    const beforeKeys = beforeClaims.map((claim) => claim.claim_key)
    expect(beforeKeys).toHaveLength(1)
    expect(beforeClaims[0].affected_property).toBe('clock_label')
    const appended = proposalsWithMissingCores(extras, beforeClaims, FEATURE)
    const coreItems = extrasPacket(appended, spine).items.filter((item) => (
      EXECUTABLE_CORE.includes(item.implicated_property)
    ))
    expect(coreItems.length).toBeGreaterThan(0)
    const coreDecisions = coreItems.map((item) => otherAccepted(item, { statement: 'Clock label' }))
    writeDecisions(dir, [...extraDecisions, ...coreDecisions])
    const decisions = Object.fromEntries(
      [...extraDecisions, ...coreDecisions].map((row) => [row.question_id, row]),
    )
    const afterClaims = claimsFromProposals(appended, decisions, FEATURE)
    expect(afterClaims.map((claim) => claim.claim_key)).toEqual(beforeKeys)
    expect(afterClaims.every((claim) => claim.affected_property === 'clock_label')).toBe(true)
    expect(afterClaims.some((claim) => claim.affected_property == null)).toBe(false)

    let result = null
    try {
      result = await runClarificationGate(gateInput(dir, {
        proposals: extras,
        spine,
        askedAt: NOW,
      }))
    } catch (error) {
      expect(error.code).toBe(9)
      expect(error.name).toBe('ClarificationUnresolvedHalt')
    }
    if (result?.proceed) {
      expect(afterClaims.some((claim) => claim.unresolved)).toBe(false)
    }
  })

  it('does not proceed on a second resume after Other-string answers on missing cores', async () => {
    const dir = runDir()
    const spine = overlaySpine(['compose'])
    writeSpine(dir, spine)
    const extras = composeExtras()
    writeDecisions(dir, extrasPacket(extras, spine).items.map((item) => (
      otherAccepted(item, { statement: 'accepted extra' })
    )))
    try {
      await runClarificationGate(gateInput(dir, { proposals: extras, spine, askedAt: NOW }))
      throw new Error('expected halt')
    } catch (error) {
      expect(error.code).toBe(9)
      expect(error.name).toBe('ClarificationUnresolvedHalt')
    }
    const first = readOutstandingPacket(dir)
    expect(first.packet.items.every((item) => EXECUTABLE_CORE.includes(item.implicated_property))).toBe(true)
    const parentKeys = claimsFromProposals(extras, {}, FEATURE).map((claim) => claim.claim_key)
    await fillWorkbook(first.outstanding.workbook_path, first.packet.items.map((item) => ({
      question_id: item.question_id,
      choice: 'Other',
      other_payload: { statement: 'Clock label' },
    })))

    let result = null
    try {
      result = await runClarificationGate(gateInput(dir, { proposals: extras, spine, askedAt: NOW }))
    } catch (error) {
      expect(error.code).toBe(9)
      expect(error.name).toBe('ClarificationUnresolvedHalt')
    }

    const persisted = JSON.parse(readFileSync(join(dir, 'clarification', 'candidate_claims.json'), 'utf8'))
    const decisions = JSON.parse(readFileSync(join(dir, 'clarification', 'decisions.json'), 'utf8'))
    const afterClaims = claimsFromProposals(persisted, decisions, FEATURE)
    expect(afterClaims.map((claim) => claim.claim_key)).toEqual(parentKeys)
    expect(afterClaims.every((claim) => claim.affected_property === 'clock_label')).toBe(true)
    if (result?.proceed) {
      expect(afterClaims.some((claim) => claim.unresolved)).toBe(false)
    }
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
