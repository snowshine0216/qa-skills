import { describe, expect, it } from 'vitest'
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runConfluenceSync } from '../../lib/confluence-sync/syncCommand.mjs'

const testDir = dirname(fileURLToPath(import.meta.url))
const fixtureDir = join(testDir, '..', 'fixtures', 'confluence-tree')
const configPath = join(fixtureDir, 'source-config.json')

describe('runConfluenceSync fixture integration', () => {
  it('reports the dashboard-visible stages in execution order', async () => {
    const outputDir = mkdtempSync(join(tmpdir(), 'confluence-sync-progress-'))
    const stages = []
    await runConfluenceSync({
      configPath, fixtureDir, outputDir, release: '26.08', runId: 'progress-fixture',
      onProgress: event => { stages.push(event.stage) },
    })
    expect(stages).toEqual(['S1', 'S2', 'S3', 'S4', 'S5'])
    rmSync(outputDir, { recursive: true, force: true })
  })

  it('mirrors every accessible release page and is write/download-idempotent', async () => {
    const outputDir = mkdtempSync(join(tmpdir(), 'confluence-sync-'))
    const evidenceDir = join(outputDir, 'evidence')
    const first = await runConfluenceSync({
      configPath, fixtureDir, outputDir, release: '26.08', now: () => '2026-08-03T00:00:00.000Z',
      reportPath: join(evidenceDir, 'first.json'),
    })
    const second = await runConfluenceSync({
      configPath, fixtureDir, outputDir, release: '26.08', now: () => '2026-08-03T00:01:00.000Z',
    })

    expect(first.report.counts).toMatchObject({
      frozen_discovered: 6,
      terminally_accounted: 6,
      page_bodies: 4,
      attachment_manifests: 3,
      unresolved_failures: 0,
      writes: 11,
      downloads: 3,
    })
    expect(first.report.workers).toMatchObject({ page_limit: 4, attachment_limit: 2 })
    expect(first.report.attachments).toMatchObject({
      total: 3, eligible_xmind: 2, converted: 2, unsupported: 1, unresolved_xmind: 0,
    })
    expect(first.report.corpus).toMatchObject({ frozen: 6, accounted: 6, indexed: 6, dispositioned: 6, valid: true })
    expect(first.report.status).toBe('awaiting-review')
    expect(existsSync(join(outputDir, 'corpus', 'inventory', 'releases', '26.08.json'))).toBe(true)
    expect(JSON.parse(readFileSync(
      join(outputDir, 'pages/201/versions/4/source.json'), 'utf8',
    )).artifact_id).toBe('fixture-source:26.08:page:201@v4')
    expect(JSON.parse(readFileSync(
      join(outputDir, 'pages/201/attachments/a1/versions/2/source.json'), 'utf8',
    )).artifact_id).toBe('fixture-source:26.08:attachment:a1@v2')
    expect(second.report.counts).toMatchObject({ writes: 0, downloads: 0, unchanged: 6 })
    expect(second.manifest.snapshot_id).toBe(first.manifest.snapshot_id)
    expect(existsSync(join(outputDir, 'manifest.json'))).toBe(true)
    expect(readFileSync(join(evidenceDir, 'delta-report.md'), 'utf8')).toContain('- 201: BCIN-7289 QA Summary')
    rmSync(outputDir, { recursive: true, force: true })
  })

  it('dry-run reports the delta without creating the mirror', async () => {
    const outputDir = mkdtempSync(join(tmpdir(), 'confluence-sync-dry-'))
    rmSync(outputDir, { recursive: true, force: true })
    const result = await runConfluenceSync({
      configPath, fixtureDir, outputDir, release: '26.08', dryRun: true,
      now: () => '2026-08-03T00:00:00.000Z',
    })

    expect(result.report.mode).toBe('dry-run')
    expect(result.report.counts.writes).toBe(0)
    expect(existsSync(outputDir)).toBe(false)
  })

  it('preserves a readable previous manifest when an injected final commit fails', async () => {
    const outputDir = mkdtempSync(join(tmpdir(), 'confluence-sync-fail-'))
    await runConfluenceSync({ configPath, fixtureDir, outputDir, release: '26.08' })
    const before = readFileSync(join(outputDir, 'manifest.json'), 'utf8')

    await expect(runConfluenceSync({
      configPath, fixtureDir, outputDir, release: '26.08',
      writeManifest: async () => { throw new Error('injected manifest commit failure') },
    })).rejects.toThrow('injected manifest commit failure')
    expect(readFileSync(join(outputDir, 'manifest.json'), 'utf8')).toBe(before)
    rmSync(outputDir, { recursive: true, force: true })
  })

  it('resumes prepared items without repeating committed page or attachment writes', async () => {
    const baselineDir = mkdtempSync(join(tmpdir(), 'confluence-sync-baseline-'))
    const interruptedDir = mkdtempSync(join(tmpdir(), 'confluence-sync-interrupted-'))
    const mutableFixture = mkdtempSync(join(tmpdir(), 'confluence-sync-frozen-discovery-'))
    cpSync(fixtureDir, mutableFixture, { recursive: true })
    const runDir = join(interruptedDir, '.runs', 'resume-fixture')
    const baseline = await runConfluenceSync({
      configPath, fixtureDir, outputDir: baselineDir, release: '26.08', runId: 'baseline',
    })
    await expect(runConfluenceSync({
      configPath, fixtureDir: mutableFixture, outputDir: interruptedDir, release: '26.08',
      runId: 'resume-fixture', runDir,
      writeManifest: async () => { throw new Error('simulated interruption') },
    })).rejects.toThrow('simulated interruption')
    const changedTree = JSON.parse(readFileSync(join(mutableFixture, 'tree.json'), 'utf8'))
    writeFileSync(join(mutableFixture, 'tree.json'), JSON.stringify({
      ...changedTree,
      pages: changedTree.pages.map(page => page.id === '201'
        ? { ...page, title: 'BCIN-7289 changed after freeze', version: 99 }
        : page),
    }))

    const resumed = await runConfluenceSync({
      configPath, fixtureDir: mutableFixture, outputDir: interruptedDir, release: '26.08',
      runId: 'resume-fixture', runDir, mode: 'resume',
    })
    expect(resumed.report.counts).toMatchObject({ writes: 0, downloads: 0, unresolved_failures: 0 })
    expect(resumed.manifest.snapshot_id).toBe(baseline.manifest.snapshot_id)
    expect(resumed.queue.items.every(item => ['completed', 'restricted', 'excluded'].includes(item.status))).toBe(true)
    rmSync(baselineDir, { recursive: true, force: true })
    rmSync(interruptedDir, { recursive: true, force: true })
    rmSync(mutableFixture, { recursive: true, force: true })
  })

  it('marks a permanent attachment failure as ineligible for retry-failed', async () => {
    const outputDir = mkdtempSync(join(tmpdir(), 'confluence-sync-terminal-attachment-'))
    const brokenFixture = mkdtempSync(join(tmpdir(), 'confluence-sync-broken-fixture-'))
    cpSync(fixtureDir, brokenFixture, { recursive: true })
    const tree = JSON.parse(readFileSync(join(brokenFixture, 'tree.json'), 'utf8'))
    writeFileSync(join(brokenFixture, 'tree.json'), JSON.stringify({
      ...tree,
      attachments: {
        ...tree.attachments,
        201: tree.attachments['201'].map(attachment => ({ ...attachment, fixture_file: 'attachments/missing.xmind' })),
      },
    }))
    const runDir = join(outputDir, '.runs', 'terminal-attachment')
    const result = await runConfluenceSync({
      configPath, fixtureDir: brokenFixture, outputDir, release: '26.08',
      runId: 'terminal-attachment', runDir,
    })

    expect(result.report.status).toBe('partial')
    expect(result.queue.items.find(item => item.id === '201')).toMatchObject({
      status: 'failed', retryable: false,
    })
    rmSync(outputDir, { recursive: true, force: true })
    rmSync(brokenFixture, { recursive: true, force: true })
  })

  it('rejects resume when the requested run does not exist', async () => {
    const outputDir = mkdtempSync(join(tmpdir(), 'confluence-sync-missing-resume-'))
    const runDir = join(outputDir, '.runs', 'missing')

    await expect(runConfluenceSync({
      configPath, fixtureDir, outputDir, release: '26.08',
      runId: 'missing', runDir, mode: 'resume',
    })).rejects.toThrow('resume run not found')
    rmSync(outputDir, { recursive: true, force: true })
  })

  it('persists safe run metadata that binds a resumed run to its original scope', async () => {
    const outputDir = mkdtempSync(join(tmpdir(), 'confluence-sync-run-metadata-'))
    const runDir = join(outputDir, '.runs', 'scoped')
    await runConfluenceSync({
      configPath, fixtureDir, outputDir, release: '26.08', feature: 'BCIN-7289',
      runId: 'scoped', runDir,
    })
    const metadata = JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8'))

    expect(metadata).toEqual(expect.objectContaining({
      run_id: 'scoped', source_id: 'fixture-source', release: '26.08', feature: 'BCIN-7289',
    }))
    expect(JSON.stringify(metadata)).not.toContain(outputDir)
    rmSync(outputDir, { recursive: true, force: true })
  })
})
