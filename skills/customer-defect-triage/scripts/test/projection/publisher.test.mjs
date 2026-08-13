import { open, mkdir, readFile, rename, stat, lstat, writeFile } from 'node:fs/promises'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { appendJournalSegment } from '../../lib/journal/segment.mjs'
import { publishProjection } from '../../lib/projection/publisher.mjs'

const now = () => '2026-08-13T00:00:00.000Z'
const fsync = async (handle) => handle.sync()
const fsDeps = (overrides = {}) => ({
  open, fsync, stat, lstat, rename, mkdir, readFile, writeFile, now,
  isProcessAlive: () => false, ...overrides,
})
const reduce = (input = {}) => ({
  rows: (input.records ?? []).map((record) => record.event),
  summaries: { count: (input.records ?? []).length },
  health: { ok: true },
})
const lastGood = '{"generationId":"good","generation":"generations/good"}\n'

const seed = async (root, events = [{ type: 'enter' }]) => {
  const path = join(root, 'lifecycle.jsonl')
  for (const event of events) {
    await appendJournalSegment({ path, writerId: 'serve', event, deps: fsDeps() })
  }
  return [path]
}

const publish = (outputDir, segments, { deps, ...rest } = {}) => publishProjection({
  outputDir, segments, reduce, sourcePolicyVersion: 'customer-defect-source-v2',
  versionBundleId: 'bundle-1', ownerId: 'publisher-a', pid: 11,
  deps: fsDeps(deps), ...rest,
})

describe('publishProjection', () => {
  it('changed-input detection aborts publish', async () => {
    const outputDir = await mkdtemp(join(tmpdir(), 'proj-changed-'))
    const segments = await seed(outputDir)
    await writeFile(join(outputDir, 'manifest.json'), lastGood)
    await expect(publish(outputDir, segments, {
      deps: {
        afterSnapshot: async () => {
          await appendJournalSegment({
            path: segments[0], writerId: 'serve', event: { type: 'exit' }, deps: fsDeps(),
          })
        },
      },
    })).rejects.toThrow('Consumed journal segment changed before publish')
    expect(await readFile(join(outputDir, 'manifest.json'), 'utf8')).toBe(lastGood)
  })

  it('crash before temporary generation creation', async () => {
    const outputDir = await mkdtemp(join(tmpdir(), 'proj-crash-before-'))
    const segments = await seed(outputDir)
    await writeFile(join(outputDir, 'manifest.json'), lastGood)
    await expect(publish(outputDir, segments, {
      deps: { beforeTemporaryGeneration: async () => { throw new Error('crash before temporary generation') } },
    })).rejects.toThrow('crash before temporary generation')
    expect(await readFile(join(outputDir, 'manifest.json'), 'utf8')).toBe(lastGood)
    await expect(readFile(join(outputDir, 'generations', 'good', 'projection.json'), 'utf8').catch(() => null))
      .resolves.toBeNull()
  })

  it('crash after temporary generation creation and before manifest swap', async () => {
    const outputDir = await mkdtemp(join(tmpdir(), 'proj-crash-after-'))
    const segments = await seed(outputDir)
    await writeFile(join(outputDir, 'manifest.json'), lastGood)
    await expect(publish(outputDir, segments, {
      deps: { beforeManifestSwap: async () => { throw new Error('crash before manifest swap') } },
    })).rejects.toThrow('crash before manifest swap')
    expect(await readFile(join(outputDir, 'manifest.json'), 'utf8')).toBe(lastGood)
  })

  it('atomic manifest swap', async () => {
    const outputDir = await mkdtemp(join(tmpdir(), 'proj-swap-'))
    const published = await publish(outputDir, await seed(outputDir))
    const manifest = JSON.parse(await readFile(join(outputDir, 'manifest.json'), 'utf8'))
    expect(manifest.generationId).toBe(published.generationId)
    expect(published).toMatchObject({
      sourcePolicyVersion: 'customer-defect-source-v2', versionBundleId: 'bundle-1',
      rows: [{ type: 'enter' }], summaries: { count: 1 }, health: { ok: true },
    })
    const payload = JSON.parse(await readFile(
      join(outputDir, 'generations', published.generationId, 'projection.json'), 'utf8',
    ))
    expect(payload.rows).toEqual(published.rows)
    expect(published.segmentHighWaterMarks).toEqual([
      expect.objectContaining({ path: join(outputDir, 'lifecycle.jsonl'), writerId: 'serve', lineCount: 1 }),
    ])
  })

  it('replay parity', async () => {
    const firstDir = await mkdtemp(join(tmpdir(), 'proj-replay-a-'))
    const secondDir = await mkdtemp(join(tmpdir(), 'proj-replay-b-'))
    const journalRoot = await mkdtemp(join(tmpdir(), 'proj-replay-segments-'))
    const segments = await seed(journalRoot, [{ type: 'enter' }, { type: 'progress' }])
    const first = await publish(firstDir, segments)
    const second = await publish(secondDir, segments)
    expect(second.segmentHighWaterMarks).toEqual(first.segmentHighWaterMarks)
    expect(second.rows).toEqual(first.rows)
    expect(second.summaries).toEqual(first.summaries)
    expect(second.health).toEqual(first.health)
    expect(Object.keys(second).sort()).toEqual([
      'generationId', 'health', 'rows', 'segmentHighWaterMarks', 'sourcePolicyVersion',
      'summaries', 'versionBundleId',
    ])
  })
})
