import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildFigmaProvenanceFixture } from '../scripts/build-figma-provenance-fixture.mjs'

const digest = value => createHash('sha256').update(value).digest('hex')
let root

beforeEach(async () => { root = await mkdtemp(join(tmpdir(), 'figma-provenance-')) })
afterEach(async () => { await rm(root, { recursive: true, force: true }) })

describe('buildFigmaProvenanceFixture', () => {
  it('binds source run metadata, capture time, manifest, and every frame byte', async () => {
    const caseId = 'BCVE-6124'
    const sourceRunId = '20260807T090000Z-source'
    const runDir = join(root, 'output', 'qa-plan-orchestrator', caseId, 'runs', sourceRunId)
    const contextDir = join(runDir, 'context')
    const framesDir = join(contextDir, 'figma_frames')
    await mkdir(framesDir, { recursive: true })
    const frame = Buffer.from([1, 2, 3])
    await Promise.all([
      writeFile(join(runDir, 'run.json'), JSON.stringify({ run_id: sourceRunId })),
      writeFile(join(runDir, 'task.json'), JSON.stringify({ feature_id: caseId })),
      writeFile(join(contextDir, `figma_metadata_${caseId}.md`), '# Figma evidence\n'),
      writeFile(join(framesDir, 'frame.png'), frame),
      writeFile(join(contextDir, `figma_frames_manifest_${caseId}.json`), JSON.stringify({
        schema_version: 2,
        source: { kind: 'provided_local', run_id: sourceRunId, captured_at: '2026-08-07T09:00:00.000Z' },
        frames: [{ filename: 'frame.png', bytes: frame.length, sha256: digest(frame) }],
      })),
    ])

    const fixture = await buildFigmaProvenanceFixture({ repoRoot: root, caseId, sourceRunId })

    expect(fixture).toMatchObject({
      case_id: caseId, source_run_id: sourceRunId, captured_at: '2026-08-07T09:00:00.000Z',
      frames: [{ filename: 'frame.png', bytes: 3, sha256: digest(frame) }],
    })
    expect(fixture.source_artifacts).toMatchObject({
      run_json: { sha256: expect.stringMatching(/^[a-f0-9]{64}$/) },
      task_json: { sha256: expect.stringMatching(/^[a-f0-9]{64}$/) },
      figma_metadata: { sha256: expect.stringMatching(/^[a-f0-9]{64}$/) },
      frame_manifest: { sha256: expect.stringMatching(/^[a-f0-9]{64}$/) },
    })
  })

  it('rejects a source task for another feature', async () => {
    const caseId = 'BCVE-6124'
    const sourceRunId = 'source-run'
    const runDir = join(root, 'output', 'qa-plan-orchestrator', caseId, 'runs', sourceRunId)
    const contextDir = join(runDir, 'context')
    const framesDir = join(contextDir, 'figma_frames')
    await mkdir(framesDir, { recursive: true })
    const frame = Buffer.from('frame')
    const manifest = {
      schema_version: 2,
      source: { kind: 'provided_local', run_id: sourceRunId, captured_at: '2026-08-07T09:00:00.000Z' },
      frames: [{ filename: 'frame.png', bytes: frame.length, sha256: digest(frame) }],
    }
    await Promise.all([
      writeFile(join(runDir, 'run.json'), JSON.stringify({ run_id: sourceRunId })),
      writeFile(join(runDir, 'task.json'), JSON.stringify({ feature_id: 'OTHER-1' })),
      writeFile(join(contextDir, `figma_metadata_${caseId}.md`), '# Figma evidence\n'),
      writeFile(join(contextDir, `figma_frames_manifest_${caseId}.json`), JSON.stringify(manifest)),
      writeFile(join(framesDir, 'frame.png'), frame),
    ])

    await expect(buildFigmaProvenanceFixture({ repoRoot: root, caseId, sourceRunId }))
      .rejects.toThrow(/feature identity/i)
  })

  it('rejects an extra unmanifested PNG', async () => {
    const caseId = 'BCVE-6124'
    const sourceRunId = 'source-run'
    const runDir = join(root, 'output', 'qa-plan-orchestrator', caseId, 'runs', sourceRunId)
    const contextDir = join(runDir, 'context')
    const framesDir = join(contextDir, 'figma_frames')
    await mkdir(framesDir, { recursive: true })
    const frame = Buffer.from('frame')
    await Promise.all([
      writeFile(join(runDir, 'run.json'), JSON.stringify({ run_id: sourceRunId })),
      writeFile(join(runDir, 'task.json'), JSON.stringify({ feature_id: caseId })),
      writeFile(join(contextDir, `figma_metadata_${caseId}.md`), '# Figma evidence\n'),
      writeFile(join(contextDir, `figma_frames_manifest_${caseId}.json`), JSON.stringify({
        schema_version: 2,
        source: { kind: 'provided_local', run_id: sourceRunId, captured_at: '2026-08-07T09:00:00.000Z' },
        frames: [{ filename: 'frame.png', bytes: frame.length, sha256: digest(frame) }],
      })),
      writeFile(join(framesDir, 'frame.png'), frame),
      writeFile(join(framesDir, 'extra.png'), 'foreign'),
    ])

    await expect(buildFigmaProvenanceFixture({ repoRoot: root, caseId, sourceRunId }))
      .rejects.toThrow(/unmanifested/i)
  })
})
