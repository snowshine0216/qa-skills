import { createHash } from 'node:crypto'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { readFrozenRuntime } from '../../lib/frozenEvidence/runtime.mjs'

const dirs = []
const binding = {
  manifest_path: '/locked/frozen-evidence-manifest.json', manifest_digest: 'a'.repeat(64),
  runtime_digest: 'c'.repeat(64),
  lane: 'cutoff_clean', trial: 1,
}

const canonicalJson = (value) => {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`
  }
  return JSON.stringify(value)
}
const runtimeDigest = (runtime) => createHash('sha256').update(canonicalJson(runtime)).digest('hex')

function runFixture({ withBinding = true } = {}) {
  const runDir = mkdtempSync(join(tmpdir(), 'frozen-runtime-integrity-'))
  dirs.push(runDir)
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({
    feature_id: 'FEAT-1', ...(withBinding ? { frozen_evidence: binding } : {}),
  }))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify(withBinding ? { frozen_evidence: binding } : {}))
  return runDir
}

afterEach(() => dirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })))

describe('readFrozenRuntime binding integrity', () => {
  it('returns null for an ordinary run with no runtime marker or persisted frozen provenance', async () => {
    await expect(readFrozenRuntime({ runDir: runFixture({ withBinding: false }) })).resolves.toBeNull()
  })

  it('fails closed when persisted task/run provenance exists but the runtime marker is missing', async () => {
    await expect(readFrozenRuntime({ runDir: runFixture() }))
      .rejects.toThrow(/FROZEN_EVIDENCE_(BINDING_INTEGRITY|GAP).*runtime.*missing/i)
  })

  it('fails closed when a malformed runtime marker accompanies persisted provenance', async () => {
    const runDir = runFixture()
    writeFileSync(join(runDir, 'context', 'frozen_evidence_runtime.json'), '{broken')
    await expect(readFrozenRuntime({ runDir }))
      .rejects.toThrow(/FROZEN_EVIDENCE_(BINDING_INTEGRITY|GAP).*runtime.*malformed/i)
  })

  it('fails closed when runtime identity disagrees with persisted provenance', async () => {
    const runDir = runFixture()
    writeFileSync(join(runDir, 'context', 'frozen_evidence_runtime.json'), JSON.stringify({
      manifestPath: binding.manifest_path, manifestDigest: 'b'.repeat(64), featureId: 'FEAT-1',
      lane: binding.lane, trial: binding.trial, asOf: '2026-08-01T00:00:00.000Z', families: {},
    }))
    await expect(readFrozenRuntime({ runDir }))
      .rejects.toThrow(/FROZEN_EVIDENCE_(BINDING_INTEGRITY|GAP).*runtime.*provenance/i)
  })

  it('fails closed when the runtime evidence projection differs from the persisted binding digest', async () => {
    const legitimate = {
      manifestPath: binding.manifest_path, manifestDigest: binding.manifest_digest, featureId: 'FEAT-1',
      lane: binding.lane, trial: binding.trial, asOf: '2026-08-01T00:00:00.000Z',
      families: { supplemental_research: { status: 'frozen', files: [{ target_path: 'context/safe.md' }] } },
    }
    const bound = { ...binding, runtime_digest: runtimeDigest(legitimate) }
    const runDir = runFixture({ withBinding: false })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: 'FEAT-1', frozen_evidence: bound }))
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({ frozen_evidence: bound }))
    writeFileSync(join(runDir, 'context', 'frozen_evidence_runtime.json'), JSON.stringify({
      ...legitimate,
      asOf: '2099-01-01T00:00:00.000Z',
      families: { supplemental_research: { status: 'frozen', files: [{ target_path: '../../outside.md' }] } },
    }))

    await expect(readFrozenRuntime({ runDir }))
      .rejects.toThrow(/FROZEN_EVIDENCE_(BINDING_INTEGRITY|GAP).*runtime.*digest/i)
  })
})
