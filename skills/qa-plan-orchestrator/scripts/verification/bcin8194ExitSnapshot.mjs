import { createHash } from 'node:crypto'
import { readdir, readFile, stat } from 'node:fs/promises'
import { basename, isAbsolute, join } from 'node:path'
import {
  parseTraceabilityChangeIds,
  validateTraceabilityChangeIdCells,
  validateTraceabilityTableContract,
} from '../lib/context/traceabilityRowContract.mjs'

const json = async (path, fallback = null) => {
  try { return JSON.parse(await readFile(path, 'utf8')) } catch { return fallback }
}
const text = async (path) => {
  try { return await readFile(path, 'utf8') } catch { return '' }
}
const sha = (value) => createHash('sha256').update(value).digest('hex')

export function normalizedRequestHash(value) {
  return sha(String(value || '').replaceAll('\r\n', '\n').replace(/\n$/, ''))
}

const CLAIM_RE = /snapshot|email notification|toggle|privilege|visible|hidden|label|dialog|delivery|recipient|format|type control/i
const markdownRow = (line) => line.trim().startsWith('|') && !/^\|?\s*:?-{3}/.test(line.trim())

export function uxClaimLines(markdown) {
  return String(markdown || '').split(/\n\s*\n/).flatMap((block) => {
    const lines = block.split('\n').map((line) => line.trim()).filter(Boolean)
    if (lines.some((line) => line.startsWith('#'))) return []
    if (lines.every((line) => /^_no .+ visible in supplied frames_$/i.test(line))) return []
    const rows = lines.filter((line) => markdownRow(line) && CLAIM_RE.test(line) && !/\b(?:claim|note|source|page|section)\b/i.test(line.split('|')[1] || ''))
    if (rows.length > 0) return rows
    const joined = lines.join(' ')
    const provenance = /derived solely from|access route reached|browser tier|no live figma|approved hash-bound local snapshots/i.test(joined)
    return CLAIM_RE.test(joined) && !provenance && !/^[-*] \*\*(?:Source URL|Capture method|Authoritative set|Supporting set|Discarded)/i.test(joined)
      ? [joined]
      : []
  })
}

async function fileDigest(path) {
  try {
    const bytes = await readFile(path)
    return { path, exists: true, bytes: bytes.length, sha256: sha(bytes) }
  } catch {
    return { path, exists: false, bytes: null, sha256: null }
  }
}

async function copiedFrames(runDir, manifest) {
  return Promise.all((manifest?.frames || []).map(async (frame) => ({
    filename: frame.filename,
    ...await fileDigest(join(runDir, 'context', 'figma_frames', frame.filename)),
  }))).then((rows) => rows.map(({ filename, bytes, sha256 }) => ({ filename, bytes, sha256 })))
}

const traceRows = (raw) => raw.split('\n').filter(Boolean).flatMap((line) => {
  try { return [JSON.parse(line)] } catch { return [] }
})

function relocatedPath(path, trace) {
  const row = [...trace].reverse().find((entry) => entry.path === path && entry.relocated_to)
  return row?.relocated_to || path
}

async function reportArtifactState(report, trace) {
  const paths = [...new Set([
    ...(report?.artifacts || []).map((row) => row.path),
    ...(report?.llm_calls || []).map((row) => row.output_path),
  ].filter(Boolean))]
  return Promise.all(paths.map(async (path) => {
    const resolved = relocatedPath(path, trace)
    const state = await fileDigest(resolved)
    return { ...state, path, resolvedPath: resolved }
  }))
}

async function siblingXmindPaths(dir, prefix = '') {
  try {
    const entries = await readdir(dir, { withFileTypes: true })
    const rows = await Promise.all(entries.map((entry) => {
      const relative = join(prefix, entry.name)
      return entry.isDirectory() ? siblingXmindPaths(join(dir, entry.name), relative) : (/\.xmind(?:\.md)?$/i.test(entry.name) ? [relative] : [])
    }))
    return rows.flat()
  } catch { return [] }
}

function githubSnapshot(traceability, ledger) {
  const riskChangeIds = (ledger?.risk_vectors || []).flatMap((row) => row.change_ids || [])
  const dispositionChangeIds = (ledger?.change_dispositions || []).map((row) => row.change_id).filter(Boolean)
  const contractFailures = [
    ...validateTraceabilityTableContract(traceability).failures,
    ...validateTraceabilityChangeIdCells(traceability).failures,
  ]
  return { changeIds: parseTraceabilityChangeIds(traceability), riskChangeIds, dispositionChangeIds, contractFailures }
}

async function rootManifestNames(runDir) {
  try { return (await readdir(runDir)).filter((name) => name.startsWith('.orch-') && name.endsWith('-manifest.json')) } catch { return [] }
}

function inspectReceiptCall(call) {
  if (!call?.call_id) return { failure: { callId: '<missing-call-id>', reason: 'completed call has no call_id' } }
  if (call.receipt_required === true) return { requiredCallId: call.call_id }
  if (call.receipt_required === false) return {}
  return { failure: { callId: call.call_id, reason: 'completed call has no durable receipt_required marker' } }
}

export async function inspectReceiptProtocolCalls(report) {
  const calls = (Array.isArray(report?.llm_calls) ? report.llm_calls : [])
    .filter((call) => call.lifecycle === 'completed')
  const inspected = calls.map(inspectReceiptCall)
  return {
    requiredCallIds: inspected.map((row) => row.requiredCallId).filter(Boolean),
    failures: inspected.map((row) => row.failure).filter(Boolean),
  }
}

export async function loadBcin8194Snapshot(runDir) {
  const context = join(runDir, 'context')
  const [task, run, report, executionContract, frameManifest, rawTrace, figma, design, githubText, ledger, lookup, siblingManifest, finalPlan] = await Promise.all([
    json(join(runDir, 'task.json'), {}), json(join(runDir, 'run.json'), {}), json(join(runDir, 'run_report.json'), {}),
    json(join(runDir, 'qa_execution_contract.json'), null),
    json(join(context, 'figma_frames_manifest_BCIN-8194.json'), {}), text(join(runDir, 'trace.jsonl')),
    text(join(context, 'figma_metadata_BCIN-8194.md')), text(join(context, 'design_contracts_BCIN-8194.md')),
    text(join(context, 'github_traceability_BCIN-8194.md')), json(join(context, 'coverage_ledger_BCIN-8194.json'), {}),
    text(join(context, 'artifact_lookup_BCIN-8194.md')), json(join(context, 'sibling_plans_BCIN-8194', '_fetch.json'), {}),
    text(join(runDir, 'qa_plan_final.md')),
  ])
  const trace = traceRows(rawTrace)
  const designClaims = uxClaimLines(design).filter((line) => /\.png\b|figma/i.test(line))
  const receiptInspection = await inspectReceiptProtocolCalls(report, runDir)
  return {
    requestHash: normalizedRequestHash(task.raw_user_request_text), task, run, report, executionContract, frameManifest,
    copiedFrames: await copiedFrames(runDir, frameManifest),
    figmaClaims: [...uxClaimLines(figma), ...designClaims], trace,
    manifestNames: await rootManifestNames(runDir),
    receiptProtocolCallIds: receiptInspection.requiredCallIds,
    receiptProtocolInspectionFailures: receiptInspection.failures,
    reportArtifacts: await reportArtifactState(report, trace),
    github: githubSnapshot(githubText, ledger), artifactLookup: lookup, siblingManifest,
    siblingXmindPaths: await siblingXmindPaths(join(context, 'sibling_plans_BCIN-8194')),
    finalPlan, activeContentTexts: [finalPlan, lookup],
  }
}

export async function assertRunDirectory(path) {
  if (!isAbsolute(path)) throw new Error('fresh run directory must be an absolute path')
  const info = await stat(path)
  if (!info.isDirectory() || basename(path) === 'runs') throw new Error('fresh run directory must name one run')
}
