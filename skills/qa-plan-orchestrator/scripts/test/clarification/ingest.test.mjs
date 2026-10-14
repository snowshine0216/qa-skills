import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { decisionsPath } from '../../lib/clarification/roundPaths.mjs'
import { afterEach, describe, expect, it } from 'vitest'
import ExcelJS from 'exceljs'
import { buildClarificationPacket } from '../../lib/clarification/packet.mjs'
import { emitClarificationRound } from '../../lib/clarification/emitRound.mjs'
import { ingestClarificationRound } from '../../lib/clarification/ingest.mjs'
import { INGEST_CODES } from '../../lib/clarification/errors.mjs'
import { reopenClarificationQuestions } from '../../lib/clarification/reask.mjs'
import { HASH, overlaySpine, proposal } from './fixtures.mjs'

const ASKED_AT = '2026-09-02T12:00:00Z'
const NOW = '2026-09-02T15:00:00Z'
const ENV = Object.freeze({
  FQPO_CLARIFICATION_DECIDED_BY: 'ada@example.com',
  FQPO_CLARIFICATION_ROLE: 'QA',
})
const EXECUTABLE = [
  'qa_plan_final.md',
  'qa_automation_requirements.json',
  'qa_execution_contract.json',
]

const temps = []

function runDir() {
  const dir = mkdtempSync(join(tmpdir(), 'qpo-clarification-ingest-'))
  temps.push(dir)
  return dir
}

afterEach(() => {
  while (temps.length > 0) rmSync(temps.pop(), { recursive: true, force: true })
})

function sha256File(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex')
}

function packetFor(proposals, extras = {}) {
  return buildClarificationPacket({
    featureId: 'WIDGET-1',
    askedAt: ASKED_AT,
    proposals,
    spine: overlaySpine(['compose']),
    featureType: 'enhancement',
    legacyReference: null,
    ...extras,
  }).packet
}

function oneItemPacket() {
  return packetFor([proposal({ proposed_closing_values: [] })])
}

function twoItemPacket() {
  return packetFor(
    [proposal({ proposed_closing_values: [] })],
    { spine: overlaySpine(['compose', 'consume']) },
  )
}

function siblingPacket() {
  return packetFor([
    proposal({
      implicated_property: 'applicability',
      claim_statement: 'The claim applies on Overlay-Canvas compose.',
      question_text: 'Is Overlay-Canvas compose in scope?',
      proposed_closing_values: [],
    }),
    proposal({ proposed_closing_values: [] }),
  ])
}

function itemByProperty(packet, property) {
  return packet.items.find((item) => item.implicated_property === property)
}

function publicationAbsent(dir) {
  for (const name of EXECUTABLE) expect(existsSync(join(dir, name))).toBe(false)
}

function relationChoice(item, relation) {
  return item.choices.find((choice) => choice.closing_value?.relation === relation)
}

function decisionChoice(item, decision) {
  return item.choices.find((choice) => choice.closing_value?.decision === decision)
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
        if (fill.question_text != null) questions.getCell(`D${row}`).value = fill.question_text
        if (fill.other_payload != null) {
          const cellValue = typeof fill.other_payload === 'object'
            ? JSON.stringify(fill.other_payload)
            : fill.other_payload
          questions.getCell(`O${row}`).value = cellValue
          detail.getCell(`K${row}`).value = cellValue
        }
        if (fill.reject_reason_kind != null) detail.getCell(`L${row}`).value = fill.reject_reason_kind
        if (fill.split_coordinates != null) detail.getCell(`M${row}`).value = fill.split_coordinates
        if (fill.correction_hint != null) detail.getCell(`N${row}`).value = fill.correction_hint
        break
      }
    }
  }
  await book.xlsx.writeFile(path)
}

async function patchMachine(path, mutator) {
  const book = new ExcelJS.Workbook()
  await book.xlsx.readFile(path)
  mutator(book.getWorksheet('_Machine'), book.getWorksheet('Questions'))
  await book.xlsx.writeFile(path)
}

describe('ingestClarificationRound inline', () => {
  it('stamps the audit envelope and accepts a closing choice by question_id', async () => {
    const dir = runDir()
    const packet = oneItemPacket()
    await emitClarificationRound({ runDir: dir, packet })
    const item = packet.items[0]
    const appear = item.choices.find((choice) => choice.closing_value?.relation === 'appear')
    const result = await ingestClarificationRound({
      runDir: dir,
      answers: [{ question_id: item.question_id, selected_choice_id: appear.choice_id }],
      env: ENV,
      now: NOW,
    })
    expect(result.items).toHaveLength(1)
    expect(result.items[0].status).toBe('accepted')
    expect(result.items[0].responder).toBe('ada@example.com')
    expect(result.items[0].role).toBe('QA')
    expect(result.items[0].answered_at).toBe(NOW)
    expect(result.items[0].decision_basis).toBe(`inline-ingest: selected ${appear.choice_id}`)
    expect(result.closed).toBe(true)
    publicationAbsent(dir)
  })

  it('leaves a blank asked item open and does not close the packet', async () => {
    const dir = runDir()
    const packet = oneItemPacket()
    await emitClarificationRound({ runDir: dir, packet })
    const result = await ingestClarificationRound({
      runDir: dir,
      answers: [],
      env: ENV,
      now: NOW,
    })
    expect(result.items[0].status).toBe('open')
    expect(result.closed).toBe(false)
    publicationAbsent(dir)
  })
})

describe('ingestClarificationRound workbook', () => {
  it('maps Choice labels and QuestionDetail extras by question_id, ignoring Status formulas', async () => {
    const dir = runDir()
    const packet = twoItemPacket()
    const emitted = await emitClarificationRound({ runDir: dir, packet })
    const transition = itemByProperty(packet, 'expected_transition')
    const appear = relationChoice(transition, 'appear')
    await fillWorkbook(emitted.workbook_path, [
      { question_id: transition.question_id, choice: appear.label },
    ])
    const result = await ingestClarificationRound({ runDir: dir, env: ENV, now: NOW })
    const transitionResult = result.items.find((item) => item.question_id === transition.question_id)
    expect(transitionResult.selected_choice_id).toBe(appear.choice_id)
    expect(transitionResult.status).toBe('accepted')
    expect(transitionResult.decision_basis).toBe(`workbook-ingest: selected ${appear.choice_id}`)
    expect(result.items.some((item) => item.status === 'open')).toBe(true)
    expect(result.closed).toBe(false)
    publicationAbsent(dir)
  })

  it('accepts Other when Questions Other feedback has operator prose', async () => {
    const dir = runDir()
    const packet = twoItemPacket()
    const emitted = await emitClarificationRound({ runDir: dir, packet })
    const transition = itemByProperty(packet, 'expected_transition')
    const prose = 'the supplied choices miss the save-folder default'
    await fillWorkbook(emitted.workbook_path, [
      { question_id: transition.question_id, choice: 'Other', other_payload: prose },
    ])
    const result = await ingestClarificationRound({ runDir: dir, env: ENV, now: NOW })
    const transitionResult = result.items.find((item) => item.question_id === transition.question_id)
    expect(transitionResult.selected_choice_id).toBe('other')
    expect(transitionResult.status).toBe('accepted')
    expect(transitionResult.other_payload).toBe(prose)
    expect(result.closed).toBe(false)
    publicationAbsent(dir)
  })

  it('accepts Other from QuestionDetail K when Questions Other feedback is blank', async () => {
    const dir = runDir()
    const packet = twoItemPacket()
    const emitted = await emitClarificationRound({ runDir: dir, packet })
    const transition = itemByProperty(packet, 'expected_transition')
    const prose = 'the supplied choices miss the save-folder default'
    await fillWorkbook(emitted.workbook_path, [
      { question_id: transition.question_id, choice: 'Other', other_payload: prose },
    ])
    const book = new ExcelJS.Workbook()
    await book.xlsx.readFile(emitted.workbook_path)
    const questions = book.getWorksheet('Questions')
    const last = Number(questions.actualRowCount || questions.rowCount || 2)
    for (let row = 2; row <= last; row += 1) {
      if (questions.getCell(`K${row}`).value === transition.question_id) {
        questions.getCell(`O${row}`).value = null
        break
      }
    }
    await book.xlsx.writeFile(emitted.workbook_path)
    const result = await ingestClarificationRound({ runDir: dir, env: ENV, now: NOW })
    const transitionResult = result.items.find((item) => item.question_id === transition.question_id)
    expect(transitionResult.status).toBe('accepted')
    expect(transitionResult.other_payload).toBe(prose)
  })

  it('ignores whitespace-only Other feedback and uses QuestionDetail K', async () => {
    const dir = runDir()
    const packet = twoItemPacket()
    const emitted = await emitClarificationRound({ runDir: dir, packet })
    const transition = itemByProperty(packet, 'expected_transition')
    const prose = 'the supplied choices miss the save-folder default'
    await fillWorkbook(emitted.workbook_path, [
      { question_id: transition.question_id, choice: 'Other', other_payload: prose },
    ])
    const book = new ExcelJS.Workbook()
    await book.xlsx.readFile(emitted.workbook_path)
    const questions = book.getWorksheet('Questions')
    const last = Number(questions.actualRowCount || questions.rowCount || 2)
    for (let row = 2; row <= last; row += 1) {
      if (questions.getCell(`K${row}`).value === transition.question_id) {
        questions.getCell(`O${row}`).value = '   '
        break
      }
    }
    await book.xlsx.writeFile(emitted.workbook_path)
    const result = await ingestClarificationRound({ runDir: dir, env: ENV, now: NOW })
    const transitionResult = result.items.find((item) => item.question_id === transition.question_id)
    expect(transitionResult.status).toBe('accepted')
    expect(transitionResult.other_payload).toBe(prose)
  })
})

describe('unknown, reject, and invalid do not close', () => {
  it('persists unknown, rejected_question, and invalid without closing', async () => {
    const dir = runDir()
    const packet = oneItemPacket()
    await emitClarificationRound({ runDir: dir, packet })
    const unknown = await ingestClarificationRound({
      runDir: dir,
      answers: [{ question_id: packet.items[0].question_id, selected_choice_id: 'unknown' }],
      env: ENV,
      now: NOW,
    })
    expect(unknown.items[0].status).toBe('unknown')
    expect(unknown.closed).toBe(false)

    const dir2 = runDir()
    await emitClarificationRound({ runDir: dir2, packet })
    const rejected = await ingestClarificationRound({
      runDir: dir2,
      answers: [{
        question_id: packet.items[0].question_id,
        selected_choice_id: 'reject_question',
        reject_reason_kind: 'wrong_property',
      }],
      env: ENV,
      now: NOW,
    })
    expect(rejected.items[0].status).toBe('rejected_question')
    expect(rejected.closed).toBe(false)

    const dir3 = runDir()
    await emitClarificationRound({ runDir: dir3, packet })
    const invalidOther = await ingestClarificationRound({
      runDir: dir3,
      answers: [{ question_id: packet.items[0].question_id, selected_choice_id: 'other' }],
      env: ENV,
      now: NOW,
    })
    expect(invalidOther.items[0].status).toBe('invalid')
    expect(invalidOther.closed).toBe(false)

    const dirReject = runDir()
    await emitClarificationRound({ runDir: dirReject, packet })
    const invalidReject = await ingestClarificationRound({
      runDir: dirReject,
      answers: [{ question_id: packet.items[0].question_id, selected_choice_id: 'reject_question' }],
      env: ENV,
      now: NOW,
    })
    expect(invalidReject.items[0].status).toBe('invalid')
    expect(invalidReject.closed).toBe(false)

    const dir4 = runDir()
    const many = twoItemPacket()
    const emitted = await emitClarificationRound({ runDir: dir4, packet: many })
    await fillWorkbook(emitted.workbook_path, [
      { question_id: many.items[0].question_id, choice: 'not-a-real-label' },
    ])
    const invalidLabel = await ingestClarificationRound({ runDir: dir4, env: ENV, now: NOW })
    expect(invalidLabel.items.some((item) => item.status === 'invalid')).toBe(true)
    expect(invalidLabel.closed).toBe(false)
    publicationAbsent(dir4)
  })
})

describe('vacated siblings', () => {
  it('vacates same-claim_key siblings when applicability is accepted not_applicable', async () => {
    const dir = runDir()
    const packet = siblingPacket()
    const emitted = await emitClarificationRound({ runDir: dir, packet })
    const applicability = itemByProperty(packet, 'applicability')
    const transition = itemByProperty(packet, 'expected_transition')
    expect(applicability.claim_key).toBe(transition.claim_key)
    await fillWorkbook(emitted.workbook_path, [
      { question_id: applicability.question_id, choice: decisionChoice(applicability, 'not_applicable').label },
    ])
    const result = await ingestClarificationRound({ runDir: dir, env: ENV, now: NOW })
    const byId = Object.fromEntries(result.items.map((item) => [item.question_id, item]))
    expect(byId[applicability.question_id].status).toBe('accepted')
    expect(byId[transition.question_id].status).toBe('vacated')
    expect(result.closed).toBe(true)
    publicationAbsent(dir)
  })
})

describe('stale re-arm', () => {
  it('marks a previously accepted item stale on the same question_id when bindings change', async () => {
    const dir = runDir()
    const packet = oneItemPacket()
    await emitClarificationRound({ runDir: dir, packet })
    const appear = relationChoice(packet.items[0], 'appear')
    const currentPacket = {
      ...packet,
      items: packet.items.map((item) => ({
        ...item,
        evidence_refs: item.evidence_refs.map((ref) => ({ ...ref, sha256: HASH.confluence })),
      })),
    }
    const result = await ingestClarificationRound({
      runDir: dir,
      answers: [{ question_id: packet.items[0].question_id, selected_choice_id: appear.choice_id }],
      env: ENV,
      now: NOW,
      currentPacket,
    })
    expect(result.items[0].question_id).toBe(packet.items[0].question_id)
    expect(result.items[0].status).toBe('stale')
    expect(result.closed).toBe(false)
  })
})

describe('tamper, wrong-round, and schema refuse', () => {
  it('refuses grey-cell tamper without rewriting original bytes', async () => {
    const dir = runDir()
    const packet = twoItemPacket()
    const emitted = await emitClarificationRound({ runDir: dir, packet })
    await fillWorkbook(emitted.workbook_path, [
      { question_id: packet.items[0].question_id, question_text: 'tampered question text' },
    ])
    const packetHash = sha256File(emitted.packet_path)
    const xlsxHash = sha256File(emitted.workbook_path)
    await expect(ingestClarificationRound({ runDir: dir, env: ENV, now: NOW }))
      .rejects.toMatchObject({ name: 'ClarificationIngestError', code: INGEST_CODES.TAMPERED })
    expect(sha256File(emitted.packet_path)).toBe(packetHash)
    expect(sha256File(emitted.workbook_path)).toBe(xlsxHash)
    expect(existsSync(join(dir, 'clarification', 'rounds', emitted.packet_sha256, 'ingest.json'))).toBe(false)
    publicationAbsent(dir)
  })

  it('refuses a wrong-round digest and an unknown schema without rewriting originals', async () => {
    const dir = runDir()
    const packet = twoItemPacket()
    const emitted = await emitClarificationRound({ runDir: dir, packet })
    const packetHash = sha256File(emitted.packet_path)
    await patchMachine(emitted.workbook_path, (machine) => {
      machine.getCell('B5').value = '0'.repeat(64)
    })
    const wrongHash = sha256File(emitted.workbook_path)
    await expect(ingestClarificationRound({ runDir: dir, env: ENV, now: NOW }))
      .rejects.toMatchObject({ name: 'ClarificationIngestError', code: INGEST_CODES.WRONG_ROUND })
    expect(sha256File(emitted.packet_path)).toBe(packetHash)
    expect(sha256File(emitted.workbook_path)).toBe(wrongHash)

    const dir2 = runDir()
    const emitted2 = await emitClarificationRound({ runDir: dir2, packet })
    const packetHash2 = sha256File(emitted2.packet_path)
    await patchMachine(emitted2.workbook_path, (machine) => {
      machine.getCell('B2').value = 'qa-clarification/v0'
    })
    const schemaHash = sha256File(emitted2.workbook_path)
    await expect(ingestClarificationRound({ runDir: dir2, env: ENV, now: NOW }))
      .rejects.toMatchObject({ name: 'ClarificationIngestError', code: INGEST_CODES.SCHEMA_MISMATCH })
    expect(sha256File(emitted2.packet_path)).toBe(packetHash2)
    expect(sha256File(emitted2.workbook_path)).toBe(schemaHash)
  })

  it('refuses an extra row that carries a Choice', async () => {
    const dir = runDir()
    const packet = twoItemPacket()
    const emitted = await emitClarificationRound({ runDir: dir, packet })
    await patchMachine(emitted.workbook_path, (_machine, questions) => {
      const row = packet.items.length + 2
      questions.getCell(`K${row}`).value = 'clq_extra01'
      questions.getCell(`F${row}`).value = 'appear'
    })
    const xlsxHash = sha256File(emitted.workbook_path)
    await expect(ingestClarificationRound({ runDir: dir, env: ENV, now: NOW }))
      .rejects.toMatchObject({ name: 'ClarificationIngestError', code: INGEST_CODES.EXTRA_ROW_WITH_CHOICE })
    expect(sha256File(emitted.workbook_path)).toBe(xlsxHash)
  })

  it('refuses a duplicate known question_id that carries a Choice', async () => {
    const dir = runDir()
    const packet = twoItemPacket()
    const emitted = await emitClarificationRound({ runDir: dir, packet })
    await patchMachine(emitted.workbook_path, (_machine, questions) => {
      const dest = packet.items.length + 2
      for (const col of ['B', 'C', 'D', 'K', 'N']) {
        questions.getCell(`${col}${dest}`).value = questions.getCell(`${col}2`).value
      }
      questions.getCell(`F${dest}`).value = 'appear'
    })
    const xlsxHash = sha256File(emitted.workbook_path)
    await expect(ingestClarificationRound({ runDir: dir, env: ENV, now: NOW }))
      .rejects.toMatchObject({ name: 'ClarificationIngestError', code: INGEST_CODES.EXTRA_ROW_WITH_CHOICE })
    expect(sha256File(emitted.workbook_path)).toBe(xlsxHash)
    expect(existsSync(join(dir, 'clarification', 'rounds', emitted.packet_sha256, 'ingest.json'))).toBe(false)
  })

  it('ignores a duplicate known question_id when Choice is empty', async () => {
    const dir = runDir()
    const packet = twoItemPacket()
    const emitted = await emitClarificationRound({ runDir: dir, packet })
    await patchMachine(emitted.workbook_path, (_machine, questions) => {
      const dest = packet.items.length + 2
      for (const col of ['B', 'C', 'D', 'K', 'N']) {
        questions.getCell(`${col}${dest}`).value = questions.getCell(`${col}2`).value
      }
    })
    const result = await ingestClarificationRound({ runDir: dir, env: ENV, now: NOW })
    expect(result.items).toHaveLength(packet.items.length)
    expect(result.items.every((item) => item.status === 'open')).toBe(true)
    expect(result.closed).toBe(false)
  })
})

describe('exclusive ingest provenance', () => {
  it('writes provenance then ingest.json and refuses a concurrent second ingest', async () => {
    const dir = runDir()
    const packet = oneItemPacket()
    const emitted = await emitClarificationRound({ runDir: dir, packet })
    const appear = relationChoice(packet.items[0], 'appear')
    const first = await ingestClarificationRound({
      runDir: dir,
      answers: [{ question_id: packet.items[0].question_id, selected_choice_id: appear.choice_id }],
      env: ENV,
      now: NOW,
    })
    expect(first.closed).toBe(true)
    const provenanceFile = join(dir, 'clarification', 'rounds', emitted.packet_sha256, 'ingest.provenance.json')
    const commitFile = join(dir, 'clarification', 'rounds', emitted.packet_sha256, 'ingest.json')
    expect(existsSync(provenanceFile)).toBe(true)
    expect(existsSync(commitFile)).toBe(true)
    const packetHash = sha256File(emitted.packet_path)
    const reused = await ingestClarificationRound({
      runDir: dir,
      answers: [{ question_id: packet.items[0].question_id, selected_choice_id: appear.choice_id }],
      env: ENV,
      now: NOW,
    })
    expect(reused.reused).toBe(true)
    expect(reused.items[0].status).toBe('accepted')
    await expect(ingestClarificationRound({
      runDir: dir,
      answers: [{ question_id: packet.items[0].question_id, selected_choice_id: 'unknown' }],
      env: ENV,
      now: NOW,
    })).rejects.toMatchObject({ name: 'ClarificationIngestError', code: INGEST_CODES.PROVENANCE_MISMATCH })
    expect(sha256File(emitted.packet_path)).toBe(packetHash)
    const decisions = JSON.parse(readFileSync(join(dir, 'clarification', 'decisions.json'), 'utf8'))
    expect(decisions[packet.items[0].question_id].status).toBe('accepted')
    publicationAbsent(dir)
  })

  it('refuses when provenance already exists from a concurrent writer', async () => {
    const dir = runDir()
    const packet = oneItemPacket()
    const emitted = await emitClarificationRound({ runDir: dir, packet })
    const provenanceFile = join(dir, 'clarification', 'rounds', emitted.packet_sha256, 'ingest.provenance.json')
    writeFileSync(provenanceFile, `${JSON.stringify({ packet_sha256: emitted.packet_sha256, selected: {} })}\n`)
    const packetHash = sha256File(emitted.packet_path)
    await expect(ingestClarificationRound({
      runDir: dir,
      answers: [{ question_id: packet.items[0].question_id, selected_choice_id: 'unknown' }],
      env: ENV,
      now: NOW,
    })).rejects.toMatchObject({ code: INGEST_CODES.PROVENANCE_MISMATCH })
    expect(existsSync(join(dir, 'clarification', 'rounds', emitted.packet_sha256, 'ingest.json'))).toBe(false)
    expect(sha256File(emitted.packet_path)).toBe(packetHash)
  })
})

function otherAnswer(item, payload, extras = {}) {
  return {
    question_id: item.question_id,
    selected_choice_id: 'other',
    other_payload: payload,
    reject_reason_kind: extras.reject_reason_kind ?? 'must_split',
    split_coordinates: extras.split_coordinates ?? [{ kind: 'platform', token: 'Overlay-Canvas', mode: 'compose' }],
    correction_hint: extras.correction_hint ?? 'split compose from consume',
  }
}

function ingestPaths(dir, sha) {
  const roundDir = join(dir, 'clarification', 'rounds', sha)
  return {
    provenance: join(roundDir, 'ingest.provenance.json'),
    commit: join(roundDir, 'ingest.json'),
  }
}

describe('provenance extras fingerprint and truncated commit', () => {
  it('refuses provenance-only recovery when other_payload differs', async () => {
    const dir = runDir()
    const packet = oneItemPacket()
    const emitted = await emitClarificationRound({ runDir: dir, packet })
    const firstAnswer = otherAnswer(packet.items[0], { relation: 'fade-then-hold' })
    await ingestClarificationRound({
      runDir: dir,
      answers: [firstAnswer],
      env: ENV,
      now: NOW,
    })
    const paths = ingestPaths(dir, emitted.packet_sha256)
    unlinkSync(paths.commit)
    const packetHash = sha256File(emitted.packet_path)
    const provenanceBytes = readFileSync(paths.provenance)
    await expect(ingestClarificationRound({
      runDir: dir,
      answers: [otherAnswer(packet.items[0], { relation: 'pulse-twice' })],
      env: ENV,
      now: NOW,
    })).rejects.toMatchObject({ name: 'ClarificationIngestError', code: INGEST_CODES.PROVENANCE_MISMATCH })
    expect(existsSync(paths.commit)).toBe(false)
    expect(sha256File(emitted.packet_path)).toBe(packetHash)
    expect(readFileSync(paths.provenance).equals(provenanceBytes)).toBe(true)
  })

  it('completes ingest.json when provenance-only extras match', async () => {
    const dir = runDir()
    const packet = oneItemPacket()
    const emitted = await emitClarificationRound({ runDir: dir, packet })
    const answer = otherAnswer(packet.items[0], { relation: 'fade-then-hold' })
    await ingestClarificationRound({
      runDir: dir,
      answers: [answer],
      env: ENV,
      now: NOW,
    })
    const paths = ingestPaths(dir, emitted.packet_sha256)
    unlinkSync(paths.commit)
    const recovered = await ingestClarificationRound({
      runDir: dir,
      answers: [answer],
      env: ENV,
      now: NOW,
    })
    const commit = JSON.parse(readFileSync(paths.commit, 'utf8'))
    expect(recovered.reused).toBe(false)
    expect(commit.packet_sha256).toBe(emitted.packet_sha256)
    expect(commit.selected[packet.items[0].question_id]).toMatchObject({
      selected_choice_id: 'other',
      other_payload: { relation: 'fade-then-hold' },
      reject_reason_kind: 'must_split',
      correction_hint: 'split compose from consume',
    })
  })

  it('recovers a truncated ingest.json when provenance still matches', async () => {
    const dir = runDir()
    const packet = oneItemPacket()
    const emitted = await emitClarificationRound({ runDir: dir, packet })
    const answer = otherAnswer(packet.items[0], { relation: 'fade-then-hold' })
    await ingestClarificationRound({
      runDir: dir,
      answers: [answer],
      env: ENV,
      now: NOW,
    })
    const paths = ingestPaths(dir, emitted.packet_sha256)
    writeFileSync(paths.commit, '')
    const recovered = await ingestClarificationRound({
      runDir: dir,
      answers: [answer],
      env: ENV,
      now: NOW,
    })
    const commit = JSON.parse(readFileSync(paths.commit, 'utf8'))
    expect(recovered.reused).toBe(false)
    expect(commit.packet_sha256).toBe(emitted.packet_sha256)
    expect(commit.selected[packet.items[0].question_id].other_payload).toEqual({ relation: 'fade-then-hold' })
  })
})

describe('prior decisions.json', () => {
  const accept = async (dir, item) => {
    const appear = item.choices.find((choice) => choice.closing_value?.relation === 'appear')
    return ingestClarificationRound({ runDir: dir, answers: [{ question_id: item.question_id, selected_choice_id: appear.choice_id }], env: ENV, now: NOW })
  }

  it.each([['invalid JSON', '{not json'], ['a JSON array', '[]'], ['JSON null', 'null']])(
    'halts with CORRUPT_DECISIONS on %s and writes no receipt', async (_label, bytes) => {
      const dir = runDir()
      const packet = oneItemPacket()
      await emitClarificationRound({ runDir: dir, packet })
      const decisionsFile = decisionsPath(dir)
      writeFileSync(decisionsFile, bytes)
      const before = readdirSync(dirname(decisionsPath(dir))).sort()
      await expect(accept(dir, packet.items[0])).rejects.toMatchObject({ code: INGEST_CODES.CORRUPT_DECISIONS })
      expect(readFileSync(decisionsFile, 'utf8')).toBe(bytes)
      expect(readdirSync(dirname(decisionsPath(dir))).sort()).toEqual(before)
    })

  it('lets a --reask-clarification reopened item take the new answer', async () => {
    const dir = runDir()
    const packet = oneItemPacket()
    await emitClarificationRound({ runDir: dir, packet })
    const item = packet.items[0]
    const decisionsFile = decisionsPath(dir)
    writeFileSync(decisionsFile, JSON.stringify(reopenClarificationQuestions(
      { [item.question_id]: { ...item, status: 'accepted', selected_choice_id: 'old' } }, [item.question_id])))
    const result = await accept(dir, item)
    expect(result.items[0].status).toBe('accepted')
    expect(JSON.parse(readFileSync(decisionsFile, 'utf8'))[item.question_id].status).toBe('accepted')
  })
})
