import { createHash } from 'node:crypto'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { readFrozenRuntime } from '../../lib/frozenEvidence/runtime.mjs'

const dirs = []
const canonicalJson = value => {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`
  }
  return JSON.stringify(value)
}
const runtimeDigest = runtime => createHash('sha256').update(canonicalJson(runtime)).digest('hex')
const runtime = Object.freeze({
  manifestPath: '/attempt/approved-inputs/manifest.json',
  manifestDigest: 'a'.repeat(64),
  featureId: 'FEAT-1',
  lane: 'cutoff_clean',
  trial: 1,
  asOf: '2026-08-01T00:00:00.000Z',
  families: { jira: { status: 'frozen', files: [{ target_path: 'context/jira.md' }] } },
  approvedManifestPath: '/approved/frozen-evidence-manifest.json',
  approvedManifestDigest: 'b'.repeat(64),
  derivedManifestPath: '/attempt/approved-inputs/manifest.json',
  derivedManifestDigest: 'a'.repeat(64),
  materializationReceiptPath: '/attempt/approved-inputs/materialization.receipt.json',
  materializationReceiptDigest: 'd'.repeat(64),
})
const binding = Object.freeze({
  manifest_path: runtime.manifestPath,
  manifest_digest: runtime.manifestDigest,
  runtime_digest: runtimeDigest(runtime),
  lane: runtime.lane,
  trial: runtime.trial,
  approved_manifest_path: runtime.approvedManifestPath,
  approved_manifest_digest: runtime.approvedManifestDigest,
  derived_manifest_path: runtime.derivedManifestPath,
  derived_manifest_digest: runtime.derivedManifestDigest,
  materialization_receipt_path: runtime.materializationReceiptPath,
  materialization_receipt_digest: runtime.materializationReceiptDigest,
})

const writeFixture = ({ runtimeValue = runtime, taskBinding = binding, runBinding = taskBinding, withRuntime = true } = {}) => {
  const runDir = mkdtempSync(join(tmpdir(), 'frozen-runtime-integrity-'))
  dirs.push(runDir)
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: runtime.featureId, ...(taskBinding ? { frozen_evidence: taskBinding } : {}) }))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify(runBinding ? { frozen_evidence: runBinding } : {}))
  if (withRuntime) writeFileSync(join(runDir, 'context', 'frozen_evidence_runtime.json'), JSON.stringify(runtimeValue))
  return runDir
}

afterEach(() => dirs.splice(0).forEach(dir => rmSync(dir, { recursive: true, force: true })))

describe('readFrozenRuntime binding integrity', () => {
  it('returns null for an ordinary run with no runtime marker or persisted frozen provenance', async () => {
    await expect(readFrozenRuntime({ runDir: writeFixture({ taskBinding: null, withRuntime: false }) })).resolves.toBeNull()
  })

  it('accepts a complete approved, derived, and materialization receipt tuple', async () => {
    await expect(readFrozenRuntime({ runDir: writeFixture() })).resolves.toEqual(runtime)
  })

  it('fails closed when persisted task/run provenance exists but the runtime marker is missing', async () => {
    await expect(readFrozenRuntime({ runDir: writeFixture({ withRuntime: false }) }))
      .rejects.toThrow(/FROZEN_EVIDENCE_(BINDING_INTEGRITY|GAP).*runtime.*missing/i)
  })

  it('fails closed when a malformed runtime marker accompanies persisted provenance', async () => {
    const runDir = writeFixture({ withRuntime: false })
    writeFileSync(join(runDir, 'context', 'frozen_evidence_runtime.json'), '{broken')
    await expect(readFrozenRuntime({ runDir }))
      .rejects.toThrow(/FROZEN_EVIDENCE_(BINDING_INTEGRITY|GAP).*runtime.*malformed/i)
  })

  it.each([
    ['manifest path', 'manifestPath', '/attempt/foreign-manifest.json'],
    ['manifest digest', 'manifestDigest', 'e'.repeat(64)],
    ['feature identity', 'featureId', 'FEAT-2'],
    ['lane', 'lane', 'design_shadow'],
    ['trial', 'trial', 2],
    ['approved manifest path', 'approvedManifestPath', '/approved/foreign.json'],
    ['approved manifest digest', 'approvedManifestDigest', 'e'.repeat(64)],
    ['derived manifest path', 'derivedManifestPath', '/attempt/foreign.json'],
    ['derived manifest digest', 'derivedManifestDigest', 'e'.repeat(64)],
    ['materialization receipt path', 'materializationReceiptPath', '/attempt/foreign.receipt.json'],
    ['materialization receipt digest', 'materializationReceiptDigest', 'e'.repeat(64)],
  ])('rejects an independently mutated %s coordinate', async (_name, field, value) => {
    const runDir = writeFixture({ runtimeValue: { ...runtime, [field]: value } })
    await expect(readFrozenRuntime({ runDir }))
      .rejects.toThrow(/FROZEN_EVIDENCE_BINDING_INTEGRITY.*runtime provenance/i)
  })

  it.each([
    ['cutoff', { ...runtime, asOf: '2099-01-01T00:00:00.000Z' }],
    ['families', { ...runtime, families: { jira: { status: 'frozen', files: [{ target_path: '../../outside.md' }] } } }],
  ])('rejects independently mutated runtime-integrity digest input: %s', async (_name, runtimeValue) => {
    const runDir = writeFixture({ runtimeValue })
    await expect(readFrozenRuntime({ runDir }))
      .rejects.toThrow(/FROZEN_EVIDENCE_BINDING_INTEGRITY.*runtime projection digest/i)
  })

  it.each([
    'approvedManifestPath',
    'approvedManifestDigest',
    'derivedManifestPath',
    'derivedManifestDigest',
    'materializationReceiptPath',
    'materializationReceiptDigest',
  ])('rejects a partial runtime materialization tuple missing %s', async field => {
    const runtimeValue = { ...runtime }
    delete runtimeValue[field]
    await expect(readFrozenRuntime({ runDir: writeFixture({ runtimeValue }) }))
      .rejects.toThrow(/FROZEN_EVIDENCE_BINDING_INTEGRITY.*runtime marker is malformed/i)
  })

  it.each([
    'approved_manifest_path',
    'approved_manifest_digest',
    'derived_manifest_path',
    'derived_manifest_digest',
    'materialization_receipt_path',
    'materialization_receipt_digest',
  ])('rejects a partial persisted materialization tuple missing %s', async field => {
    const taskBinding = { ...binding }
    delete taskBinding[field]
    await expect(readFrozenRuntime({ runDir: writeFixture({ taskBinding, runBinding: taskBinding }) }))
      .rejects.toThrow(/FROZEN_EVIDENCE_BINDING_INTEGRITY.*persisted task\/run frozen provenance disagrees/i)
  })

  it('fails closed when task and run bindings disagree', async () => {
    const runBinding = { ...binding, materialization_receipt_digest: 'e'.repeat(64) }
    await expect(readFrozenRuntime({ runDir: writeFixture({ runBinding }) }))
      .rejects.toThrow(/FROZEN_EVIDENCE_BINDING_INTEGRITY.*persisted task\/run frozen provenance disagrees/i)
  })
})
