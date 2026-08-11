import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { FROZEN_EVIDENCE_FAMILIES } from '../../lib/frozenEvidence/manifestSchema.mjs'
import { bindFrozenEvidence, resumeFrozenEvidence } from '../../lib/frozenEvidence/phaseAdapters.mjs'

const tempDirs = []
const digest = (value) => createHash('sha256').update(value).digest('hex')

function fixture({ asOf = '2026-07-20T00:00:00.000Z', capturedAt = '2026-08-08T13:13:32.000Z' } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'fqpo-frozen-bind-'))
  tempDirs.push(root)
  const runDir = join(root, 'run')
  const manifestPath = join(root, 'frozen-inputs', 'BCVE-6124', 'frozen-evidence-manifest.json')
  const source = '# BCVE-6124\n'
  const families = Object.fromEntries(FROZEN_EVIDENCE_FAMILIES.map((family) => [
    family,
    { status: 'not_applicable', reason: `${family} is outside this binding fixture` },
  ]))
  families.jira = {
    status: 'frozen',
    files: [{
      source_path: 'jira.md', target_path: 'context/jira_issue_BCVE-6124.md',
      byte_size: Buffer.byteLength(source), sha256: digest(source),
    }],
  }
  const manifest = {
    schema_version: 1, manifest_path: manifestPath, feature_id: 'BCVE-6124',
    lane: 'cutoff_clean', trial: 7, as_of: asOf, qpo_commit: 'b'.repeat(40),
    captured_at: capturedAt, families,
  }
  mkdirSync(dirname(manifestPath), { recursive: true })
  writeFileSync(join(dirname(manifestPath), 'jira.md'), source)
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
  return { runDir, manifestPath, manifest }
}

afterEach(() => tempDirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })))

describe('bindFrozenEvidence', () => {
  it('materializes the bound manifest and stamps immutable provenance projections', async () => {
    const input = fixture()

    const result = await bindFrozenEvidence({
      featureId: 'BCVE-6124', runDir: input.runDir, manifestPath: input.manifestPath, asOf: input.manifest.as_of,
    })

    const task = JSON.parse(readFileSync(join(input.runDir, 'task.json'), 'utf8'))
    const run = JSON.parse(readFileSync(join(input.runDir, 'run.json'), 'utf8'))
    const trace = readFileSync(join(input.runDir, 'trace.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
    const expected = {
      manifest_path: input.manifestPath, manifest_digest: result.manifestDigest,
      runtime_digest: result.runtimeDigest,
      lane: 'cutoff_clean', trial: 7,
    }

    expect(readFileSync(join(input.runDir, 'context', 'jira_issue_BCVE-6124.md'), 'utf8')).toBe('# BCVE-6124\n')
    expect(task.frozen_evidence).toEqual(expected)
    expect(run.frozen_evidence).toEqual(expected)
    expect(trace).toContainEqual(expect.objectContaining({
      kind: 'invocation', entry: 'frozenEvidence/phaseAdapters.mjs',
      params: { frozen_evidence: expected },
    }))
    expect(existsSync(join(input.runDir, 'context', 'frozen_evidence_runtime.json'))).toBe(true)
  })

  it('refuses a CLI cutoff that differs from the frozen manifest cutoff', async () => {
    const input = fixture()

    await expect(bindFrozenEvidence({
      featureId: 'BCVE-6124', runDir: input.runDir, manifestPath: input.manifestPath, asOf: '2026-07-21T00:00:00.000Z',
    })).rejects.toThrow(/--as-of.*manifest.*as_of/i)
  })

  it('refuses resume when the same manifest path now has a different digest', async () => {
    const input = fixture()
    await bindFrozenEvidence({
      featureId: 'BCVE-6124', runDir: input.runDir, manifestPath: input.manifestPath, asOf: input.manifest.as_of,
    })
    input.manifest.captured_at = '2026-08-08T13:13:33.000Z'
    writeFileSync(input.manifestPath, `${JSON.stringify(input.manifest, null, 2)}\n`)

    await expect(resumeFrozenEvidence({
      featureId: 'BCVE-6124', runDir: input.runDir,
      expectedManifestPath: input.manifestPath, asOf: input.manifest.as_of,
    })).rejects.toThrow(/frozen (runtime|task\/run provenance) changed/i)
  })

  it('revalidates the persisted binding when a frozen run resumes without a CLI manifest option', async () => {
    const input = fixture()
    await bindFrozenEvidence({
      featureId: 'BCVE-6124', runDir: input.runDir, manifestPath: input.manifestPath, asOf: input.manifest.as_of,
    })
    input.manifest.captured_at = '2026-08-08T13:13:33.000Z'
    writeFileSync(input.manifestPath, `${JSON.stringify(input.manifest, null, 2)}\n`)

    await expect(resumeFrozenEvidence({ featureId: 'BCVE-6124', runDir: input.runDir }))
      .rejects.toThrow(/frozen (runtime|task\/run provenance) changed/i)
  })

  it('refuses a persisted runtime whose manifest path identity differs despite an unchanged digest', async () => {
    const input = fixture()
    await bindFrozenEvidence({
      featureId: 'BCVE-6124', runDir: input.runDir, manifestPath: input.manifestPath, asOf: input.manifest.as_of,
    })
    const runtimePath = join(input.runDir, 'context', 'frozen_evidence_runtime.json')
    const runtime = JSON.parse(readFileSync(runtimePath, 'utf8'))
    writeFileSync(runtimePath, `${JSON.stringify({ ...runtime, manifestPath: '/other/frozen-evidence-manifest.json' }, null, 2)}\n`)

    await expect(resumeFrozenEvidence({ featureId: 'BCVE-6124', runDir: input.runDir }))
      .rejects.toThrow(/FROZEN_EVIDENCE_BINDING_INTEGRITY.*runtime provenance/i)
  })

  it('refuses to convert an ordinary partial run into frozen mode during resume', async () => {
    const input = fixture()
    mkdirSync(input.runDir, { recursive: true })
    const taskPath = join(input.runDir, 'task.json')
    const runPath = join(input.runDir, 'run.json')
    writeFileSync(taskPath, `${JSON.stringify({ feature_id: 'BCVE-6124', current_phase: 'phase_0_runtime_setup' }, null, 2)}\n`)
    writeFileSync(runPath, `${JSON.stringify({ phase_statuses: { phase0: 'completed' } }, null, 2)}\n`)
    const before = [readFileSync(taskPath, 'utf8'), readFileSync(runPath, 'utf8')]

    await expect(resumeFrozenEvidence({
      featureId: 'BCVE-6124', runDir: input.runDir,
      expectedManifestPath: input.manifestPath, asOf: input.manifest.as_of,
    })).rejects.toThrow(/ordinary.*run.*frozen|normal.*run.*frozen/i)

    expect([readFileSync(taskPath, 'utf8'), readFileSync(runPath, 'utf8')]).toEqual(before)
    expect(existsSync(join(input.runDir, 'context', 'frozen_evidence_runtime.json'))).toBe(false)
    expect(existsSync(join(input.runDir, 'context', 'jira_issue_BCVE-6124.md'))).toBe(false)
  })

  it('refuses direct binding over an existing ordinary run even when run resolution is externally overridden', async () => {
    const input = fixture()
    mkdirSync(input.runDir, { recursive: true })
    const taskPath = join(input.runDir, 'task.json')
    const runPath = join(input.runDir, 'run.json')
    writeFileSync(taskPath, `${JSON.stringify({ feature_id: 'BCVE-6124', current_phase: 'phase_3_coverage_mapping' }, null, 2)}\n`)
    writeFileSync(runPath, `${JSON.stringify({ phase_statuses: { phase3: 'completed' } }, null, 2)}\n`)
    const before = [readFileSync(taskPath, 'utf8'), readFileSync(runPath, 'utf8')]

    await expect(bindFrozenEvidence({
      featureId: 'BCVE-6124', runDir: input.runDir,
      manifestPath: input.manifestPath, asOf: input.manifest.as_of,
    })).rejects.toThrow(/fresh run|existing.*resume/i)

    expect([readFileSync(taskPath, 'utf8'), readFileSync(runPath, 'utf8')]).toEqual(before)
    expect(existsSync(join(input.runDir, 'context', 'frozen_evidence_runtime.json'))).toBe(false)
  })
})
