import { constants } from 'node:fs'
import { open, realpath } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { isAbsolute, relative, resolve } from 'node:path'
import { validateManualGateClosure } from '../../../../qa-plan-orchestrator/scripts/lib/execution/executionManualGateClosure.mjs'

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const nonEmpty = (value) => typeof value === 'string' && value.trim() !== ''

function fail(message) {
  const error = new Error(`record-manual-gate: ${message}`)
  error.code = 'CLI_USAGE'
  throw error
}

async function containedFile(runDir, ref, label) {
  if (!nonEmpty(ref) || isAbsolute(ref)) fail(`${label} must be a run-relative file path`)
  const root = await realpath(runDir)
  const candidate = await realpath(resolve(root, ref)).catch(() => null)
  if (!candidate || relative(root, candidate).startsWith('..') || isAbsolute(relative(root, candidate))) {
    fail(`${label} does not resolve to a file inside the run directory: ${ref}`)
  }
  const handle = await open(candidate, constants.O_RDONLY | constants.O_NOFOLLOW).catch(() => null)
  if (!handle) fail(`${label} could not be opened safely: ${ref}`)
  try {
    const info = await handle.stat()
    if (!info.isFile()) fail(`${label} is not a file: ${ref}`)
    const bytes = await handle.readFile()
    return {
      sourceRef: ref, canonicalRef: relative(root, candidate), bytes,
      sha256: createHash('sha256').update(bytes).digest('hex'), size: bytes.length,
    }
  } finally { await handle.close() }
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const JPEG_SOF_MARKERS = new Set([
  0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7,
  0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
])

function isValidPng(bytes) {
  if (bytes.length < 45 || !bytes.subarray(0, 8).equals(PNG_SIGNATURE)) return false
  let offset = 8
  let hasImageData = false
  let hasDimensions = false
  while (offset + 12 <= bytes.length) {
    const length = bytes.readUInt32BE(offset)
    const type = bytes.subarray(offset + 4, offset + 8).toString('ascii')
    const end = offset + 12 + length
    if (end > bytes.length) return false
    if (offset === 8) {
      if (type !== 'IHDR' || length !== 13) return false
      hasDimensions = bytes.readUInt32BE(offset + 8) > 0 && bytes.readUInt32BE(offset + 12) > 0
    }
    if (type === 'IDAT') hasImageData = true
    if (type === 'IEND') return length === 0 && end === bytes.length && hasDimensions && hasImageData
    offset = end
  }
  return false
}

function isValidJpeg(bytes) {
  if (bytes.length < 12 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return false
  if (bytes.at(-2) !== 0xff || bytes.at(-1) !== 0xd9) return false
  let offset = 2
  let hasDimensions = false
  while (offset + 3 < bytes.length) {
    if (bytes[offset] !== 0xff) return false
    while (bytes[offset] === 0xff) offset += 1
    const marker = bytes[offset]
    offset += 1
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue
    if (offset + 2 > bytes.length) return false
    const length = bytes.readUInt16BE(offset)
    if (length < 2 || offset + length > bytes.length) return false
    if (JPEG_SOF_MARKERS.has(marker)) {
      hasDimensions = length >= 7
        && bytes.readUInt16BE(offset + 3) > 0
        && bytes.readUInt16BE(offset + 5) > 0
    }
    if (marker === 0xda) return hasDimensions
    offset += length
  }
  return false
}

function validateArtifactContent(kind, file, label) {
  if (file.size === 0) fail(`${label} is empty`)
  if (kind !== 'screenshot') return
  if (!isValidPng(file.bytes) && !isValidJpeg(file.bytes)) {
    fail(`${label} is not a structurally valid PNG or JPEG screenshot`)
  }
}

async function availableArtifacts(runDir, schema, submission) {
  const submitted = Array.isArray(submission?.artifacts) ? submission.artifacts : []
  const ordinary = await Promise.all(schema.required_artifacts.map(async (required) => {
    const artifact = submitted.find((candidate) => candidate?.id === required.id)
    const file = await containedFile(runDir, artifact?.artifact_ref, `artifact ${required.id}`)
    validateArtifactContent(required.kind, file, `artifact ${required.id}`)
    return { file, kind: required.kind }
  }))
  const proofs = Array.isArray(submission?.redaction_proofs) ? submission.redaction_proofs : []
  const redaction = await Promise.all(schema.redaction_rules.map(async (rule) => {
    const proof = proofs.find((candidate) => candidate?.field === rule.field)
    const file = await containedFile(runDir, proof?.artifact_ref, `redaction proof ${rule.field}`)
    validateArtifactContent('redaction-proof', file, `redaction proof ${rule.field}`)
    return { file, kind: 'redaction-proof' }
  }))
  const records = [...ordinary, ...redaction]
  return {
    available: records.map(({ file, kind }) => ({ artifact_ref: file.sourceRef, kind })),
    records: records.map(({ file, kind }) => ({
      artifact_ref: file.canonicalRef, kind, sha256: file.sha256, size: file.size,
    })),
  }
}

export async function validateManualGateEvidence({ runDir, gate, evidenceFile, verdict, requireTyped }) {
  if (!isObject(gate?.evidence_schema)) {
    if (requireTyped) fail('schema-v3 manifest requires a matching typed manual gate')
    return null
  }
  if (verdict === 'unsupported') fail('typed gates support pass/fail/blocked, not unsupported')
  if (!nonEmpty(evidenceFile)) fail('--evidence-file <run-relative-json> is required for typed gates')
  const evidence = await containedFile(runDir, evidenceFile, 'evidence file')
  const submission = JSON.parse(evidence.bytes.toString('utf8'))
  if (!isObject(submission)) fail('evidence file must contain a JSON object')
  if (submission?.fields?.result !== verdict) fail('evidence result must match --verdict')
  const artifacts = await availableArtifacts(runDir, gate.evidence_schema, submission)
  const result = validateManualGateClosure({
    evidenceSchema: gate.evidence_schema, submission, availableArtifactRefs: artifacts.available, acceptLegacy: false,
  })
  if (!result.valid) fail(`typed evidence failed validation: ${result.failures.join('; ')}`)
  if (result.status !== verdict) fail(`validated evidence status "${result.status}" does not match --verdict`)
  return {
    evidenceFile: evidence.canonicalRef,
    submission: {
      artifact_ref: evidence.canonicalRef,
      kind: 'evidence-submission',
      sha256: evidence.sha256,
      size: evidence.size,
    },
    artifacts: artifacts.records,
  }
}
