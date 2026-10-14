import { existsSync, readFileSync } from 'node:fs'
import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { SCHEMA_VERSION } from './schema.mjs'
import { packetDigest } from './digest.mjs'
import { writeCreateOnce } from './createOnce.mjs'
import { clarificationIngestError, INGEST_CODES } from './errors.mjs'
import { applyClarificationAnswers, selectedFromAnswers } from './ingestApply.mjs'
import { resolveResponder, resolveRole } from './envelope.mjs'
import { loadOutstanding, readJsonFile } from './ingestOutstanding.mjs'
import {
  decisionsPath,
  ingestJsonPath,
  ingestProvenancePath,
  packetPath,
} from './roundPaths.mjs'
import {
  assertWorkbookIdentity,
  detectWorkbookTamper,
  readClarificationWorkbook,
  workbookAnswersFromRows,
} from './workbook/readWorkbook.mjs'

function sameSelected(left, right) {
  return canonicalLeanJson(left) === canonicalLeanJson(right)
}

function readableJson(path) {
  if (!existsSync(path)) return false
  try {
    JSON.parse(readFileSync(path, 'utf8'))
    return true
  } catch {
    return false
  }
}

function provenancePayload({ packetSha, answers, env, now }) {
  return {
    packet_sha256: packetSha,
    responder: resolveResponder(env),
    role: resolveRole(env),
    answered_at: now,
    selected: selectedFromAnswers(answers),
  }
}

async function answersForRound({ outstanding, packet, answers, providedWorkbook }) {
  const transport = outstanding.transport || (providedWorkbook ? 'workbook' : 'inline')
  if (transport !== 'workbook') return { transport, answers: answers || [] }
  const xlsxPath = providedWorkbook || outstanding.workbook_path
  const workbook = await readClarificationWorkbook(xlsxPath)
  assertWorkbookIdentity(workbook, {
    outstandingSha: outstanding.packet_sha256,
    packetDigestValue: packetDigest(packet),
  })
  if (detectWorkbookTamper(workbook.rows, packet.items)) {
    throw clarificationIngestError(INGEST_CODES.TAMPERED, 'grey-cell fingerprint does not match the emitted packet')
  }
  return { transport, answers: workbookAnswersFromRows(workbook.rows, workbook.extras, packet.items) }
}

function resultOf(applied, { transport, packetSha, reused, decisions = null }) {
  return {
    ...applied,
    decisions: decisions || Object.fromEntries(applied.items.map((item) => [item.question_id, item])),
    transport,
    packet_sha256: packetSha,
    publication_artifacts: [],
    reused,
  }
}

// Prior accepted decisions are merged, never silently dropped: a decisions.json
// that exists but is not a JSON object halts the ingest (CORRUPT_DECISIONS)
// instead of being read as {} and overwritten. A missing file is a first round.
// --reask-clarification is unaffected: it reopens items in a valid
// decisions.json, and a reopened ('open') item takes the new answer.
function readPriorDecisions(runDir) {
  const file = decisionsPath(runDir)
  if (!existsSync(file)) return {}
  let parsed
  try { parsed = JSON.parse(readFileSync(file, 'utf8')) } catch (error) {
    throw corruptDecisions(file, error.message)
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw corruptDecisions(file, 'not a JSON object')
  return parsed
}

const corruptDecisions = (file, why) => clarificationIngestError(INGEST_CODES.CORRUPT_DECISIONS,
  `${file} is corrupt (${why}); refusing to ingest over prior clarification decisions. Restore it from a backup or the round's ingest receipts, then re-run.`,
  { path: file })

async function persistCommit(runDir, packetSha, applied, provenance) {
  const incoming = Object.fromEntries(applied.items.map((item) => [item.question_id, item]))
  const prior = readPriorDecisions(runDir)
  const decisions = { ...prior }
  for (const [id, item] of Object.entries(incoming)) {
    if ((prior[id]?.status === 'accepted' || prior[id]?.status === 'vacated') && item.status === 'open') continue
    decisions[id] = item
  }
  await writeJsonAtomic(ingestJsonPath(runDir, packetSha), {
    packet_sha256: packetSha,
    closed: applied.closed,
    selected: provenance.selected,
  })
  await writeJsonAtomic(decisionsPath(runDir), decisions)
  return decisions
}

async function handleExistingReceipts({
  provenanceFile,
  commitFile,
  answers,
  applied,
  transport,
  packetSha,
  runDir,
}) {
  const provenanceExists = existsSync(provenanceFile)
  const commitExists = existsSync(commitFile)
  const commitReadable = readableJson(commitFile)
  if (commitExists && !provenanceExists) {
    throw clarificationIngestError(INGEST_CODES.CANONICAL_ONLY, 'ingest.json exists without ingest.provenance.json')
  }
  if (provenanceExists) {
    const provenance = readJsonFile(provenanceFile)
    const match = sameSelected(selectedFromAnswers(answers), provenance.selected || {})
    if (commitReadable && match) {
      return resultOf(applied, { transport, packetSha, reused: true })
    }
    if (commitReadable || !match) {
      throw clarificationIngestError(INGEST_CODES.PROVENANCE_MISMATCH, 'answers no longer match ingest.provenance.json')
    }
    const decisions = await persistCommit(runDir, packetSha, applied, provenance)
    return resultOf(applied, { transport, packetSha, reused: false, decisions })
  }
  return null
}

export async function ingestClarificationRound({
  runDir,
  answers = null,
  workbookPath: providedWorkbook = null,
  env = {},
  now,
  currentPacket = null,
} = {}) {
  readPriorDecisions(runDir) // fail before any receipt is written
  const outstanding = loadOutstanding(runDir)
  const packet = readJsonFile(outstanding.packet_path || packetPath(runDir, outstanding.packet_sha256))
  if (packet.schema_version !== SCHEMA_VERSION) {
    throw clarificationIngestError(
      INGEST_CODES.SCHEMA_MISMATCH,
      `schema_version ${packet.schema_version} is not ${SCHEMA_VERSION}`,
    )
  }
  if (packetDigest(packet) !== outstanding.packet_sha256) {
    throw clarificationIngestError(INGEST_CODES.DIGEST_MISMATCH, 'outstanding packet_sha256 does not match the stored packet')
  }
  const resolved = await answersForRound({ outstanding, packet, answers, providedWorkbook })
  const applied = applyClarificationAnswers(packet, resolved.answers, {
    env,
    now,
    transport: resolved.transport,
    currentPacket,
  })
  const packetSha = outstanding.packet_sha256
  const provenanceFile = ingestProvenancePath(runDir, packetSha)
  const commitFile = ingestJsonPath(runDir, packetSha)
  const existing = await handleExistingReceipts({
    provenanceFile,
    commitFile,
    answers: resolved.answers,
    applied,
    transport: resolved.transport,
    packetSha,
    runDir,
  })
  if (existing) return existing
  const payload = provenancePayload({ packetSha, answers: resolved.answers, env, now })
  const created = writeCreateOnce(provenanceFile, `${JSON.stringify(payload, null, 2)}\n`)
  if (!created.created) {
    throw clarificationIngestError(INGEST_CODES.CONCURRENT_INGEST, `ingest.provenance.json already exists: ${provenanceFile}`)
  }
  const decisions = await persistCommit(runDir, packetSha, applied, payload)
  return resultOf(applied, { transport: resolved.transport, packetSha, reused: false, decisions })
}
