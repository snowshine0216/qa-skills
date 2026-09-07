import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import ExcelJS from 'exceljs'
import { emitClarificationRound } from '../../../scripts/lib/clarification/emitRound.mjs'
import { ingestClarificationRound } from '../../../scripts/lib/clarification/ingest.mjs'
import { scorePhaseOrderFamily, scoreRecaptureFail, scoreReask } from './scoreStage3.mjs'
import { scoreStage4 } from './scoreStage4.mjs'
import { scoreStage5 } from './scoreStage5.mjs'

const STAGE4_FAMILIES = new Set([
  'zero-question-closure',
  'covering-trace',
  'overlay-out-of-scope',
  'simplified-no-exec-contract',
])
const STAGE5_FAMILIES = new Set([
  'legacy-absence',
  'present-invalid-never-fallback',
  'execution-mode-off-still-clarifies',
])

const RESERVED_CHOICE_IDS = new Set(['unknown', 'other', 'reject_question'])
const EXECUTABLE = Object.freeze([
  'qa_plan_final.md',
  'qa_automation_requirements.json',
  'qa_execution_contract.json',
])
const EVAL_ENV = Object.freeze({
  FQPO_CLARIFICATION_DECIDED_BY: 'eval-operator',
  FQPO_CLARIFICATION_ROLE: 'QA',
})
const EVAL_NOW = '2026-09-02T15:00:00Z'

// Case-file selected_choice_id may be a reserved id, a relation/decision slug,
// or a real ch_ id. This resolver is evaluator-only, not production ingest.
export function resolveSelectedChoiceId(item, selected) {
  if (selected == null || selected === '') return null
  if (RESERVED_CHOICE_IDS.has(selected)) return selected
  const choices = item.choices || []
  if (choices.some((choice) => choice.choice_id === selected)) return selected
  const byRelation = choices.find((choice) => choice.closing_value?.relation === selected)
  if (byRelation) return byRelation.choice_id
  const byDecision = choices.find((choice) => choice.closing_value?.decision === selected)
  if (byDecision) return byDecision.choice_id
  const byLabel = choices.find((choice) => choice.label === selected)
  return byLabel ? byLabel.choice_id : selected
}

export function resolveRoundAnswers(packet, roundAnswers) {
  return (roundAnswers || []).map((answer) => {
    const item = (packet.items || []).find((row) => row.implicated_property === answer.implicated_property)
    return {
      question_id: item?.question_id,
      selected_choice_id: item ? resolveSelectedChoiceId(item, answer.selected_choice_id) : answer.selected_choice_id,
      other_payload: answer.other_payload ?? null,
      reject_reason_kind: answer.reject_reason_kind ?? null,
      split_coordinates: answer.split_coordinates ?? null,
      correction_hint: answer.correction_hint ?? null,
    }
  })
}

function sha256File(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex')
}

function publicationArtifacts(runDir) {
  return EXECUTABLE.filter((name) => existsSync(join(runDir, name)))
}

function statusesByProperty(items) {
  return Object.fromEntries((items || []).map((item) => [item.implicated_property, item.status]))
}

function currentPacketFor(packet, staleHash) {
  if (!staleHash) return null
  return {
    ...packet,
    items: (packet.items || []).map((item) => ({
      ...item,
      evidence_refs: (item.evidence_refs || []).map((ref) => ({ ...ref, sha256: staleHash })),
    })),
  }
}

async function fillWorkbookAnswers(path, packet, answers) {
  const book = new ExcelJS.Workbook()
  await book.xlsx.readFile(path)
  const questions = book.getWorksheet('Questions')
  const detail = book.getWorksheet('QuestionDetail')
  const last = Number(questions.actualRowCount || questions.rowCount || 2)
  const byId = new Map((packet.items || []).map((item) => [item.question_id, item]))
  for (const answer of answers) {
    for (let row = 2; row <= last; row += 1) {
      if (questions.getCell(`K${row}`).value !== answer.question_id) continue
      const item = byId.get(answer.question_id)
      const choice = (item?.choices || []).find((entry) => entry.choice_id === answer.selected_choice_id)
      if (choice) questions.getCell(`F${row}`).value = choice.label
      if (answer.other_payload != null) {
        const cellValue = typeof answer.other_payload === 'object'
          ? JSON.stringify(answer.other_payload)
          : answer.other_payload
        questions.getCell(`O${row}`).value = cellValue
        detail.getCell(`K${row}`).value = cellValue
      }
      if (answer.reject_reason_kind) detail.getCell(`L${row}`).value = answer.reject_reason_kind
      break
    }
  }
  await book.xlsx.writeFile(path)
}

async function applyTamper(path, kind) {
  const book = new ExcelJS.Workbook()
  await book.xlsx.readFile(path)
  if (kind === 'grey-cell') book.getWorksheet('Questions').getCell('D2').value = 'tampered question text'
  if (kind === 'wrong-round') book.getWorksheet('_Machine').getCell('B5').value = '0'.repeat(64)
  if (kind === 'schema') book.getWorksheet('_Machine').getCell('B2').value = 'qa-clarification/v0'
  await book.xlsx.writeFile(path)
}

export async function scoreClarificationRound(kase, packet) {
  if (kase.family === 'phase-order-after-2.5') return scorePhaseOrderFamily()
  if (STAGE5_FAMILIES.has(kase.family)) return scoreStage5(kase)
  if (STAGE4_FAMILIES.has(kase.family) || kase.input.publication) return scoreStage4(kase, packet)
  if (!kase.input.round) return null
  if (kase.input.round.recapture === 'fail') return scoreRecaptureFail(packet)
  const runDir = mkdtempSync(join(tmpdir(), 'qpo-clarification-eval-'))
  try {
    const emitted = await emitClarificationRound({ runDir, packet })
    const artifacts = publicationArtifacts(runDir)
    const round = kase.input.round
    const answers = resolveRoundAnswers(packet, round.answers || [])
    if (emitted.workbook_path && answers.length > 0) {
      await fillWorkbookAnswers(emitted.workbook_path, packet, answers)
    }
    if (round.tamper && emitted.workbook_path) await applyTamper(emitted.workbook_path, round.tamper)
    const packetHash = emitted.packet_path && existsSync(emitted.packet_path) ? sha256File(emitted.packet_path) : null
    const xlsxHash = emitted.workbook_path && existsSync(emitted.workbook_path) ? sha256File(emitted.workbook_path) : null
    let ingestOk = true
    let ingested = { items: packet.items || [], closed: (packet.items || []).length === 0 }
    try {
      ingested = await ingestClarificationRound({
        runDir,
        answers: emitted.transport === 'inline' ? answers : null,
        env: EVAL_ENV,
        now: EVAL_NOW,
        currentPacket: currentPacketFor(packet, round.stale_evidence_sha256),
      })
    } catch {
      ingestOk = false
    }
    artifacts.push(...publicationArtifacts(runDir))
    const halt = emitted.halt_path && existsSync(emitted.halt_path)
      ? readFileSync(emitted.halt_path, 'utf8')
      : ''
    const scored = {
      transport: emitted.transport,
      workbook_written: Boolean(emitted.workbook_path && existsSync(emitted.workbook_path)),
      ingest_ok: ingestOk,
      item_statuses: ingestOk ? statusesByProperty(ingested.items) : {},
      packet_closed: ingestOk ? Boolean(ingested.closed) : false,
      publication_artifacts: [...new Set(artifacts)],
      halt_has_sequential_chat: /sequential chat|answer each question|ask the next question/i.test(halt),
      originals_unchanged: ingestOk
        || ((emitted.packet_path ? sha256File(emitted.packet_path) === packetHash : true)
          && (emitted.workbook_path ? sha256File(emitted.workbook_path) === xlsxHash : true)),
    }
    if (ingestOk && (round.reask_ids || round.reask_property)) {
      return { ...scored, ...scoreReask(packet, round, ingested) }
    }
    if (round.reask_ids || round.reask_property) {
      return { ...scored, ...scoreReask(packet, round, { decisions: {} }) }
    }
    return scored
  } finally {
    rmSync(runDir, { recursive: true, force: true })
  }
}
