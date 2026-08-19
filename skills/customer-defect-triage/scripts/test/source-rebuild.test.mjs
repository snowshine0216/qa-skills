import { cp, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { rebuildSourceArtifacts } from '../lib/source-rebuild.mjs'
import { runCli } from '../cli.mjs'

const policy = {
  sourcePolicyVersion: 'customer-defect-source-v2', redactionProfileVersion: 'customer-defect-redaction-v2',
  projects: ['BCFR', 'BCED', 'BCDA', 'BCVE', 'BCIN'],
}
const catalog = Object.fromEntries(['affectedCustomers', 'latestStatus', 'release', 'caseStatusCandidate', 'executiveEscalation']
  .map((name, index) => [name, { fieldId: `customfield_${index + 1}` }]))
const issue = (key, project = key.split('-')[0]) => ({
  key, fields: { updated: '2026-08-09T00:00:00.000Z', project: { id: project, key: project, name: project },
    issuetype: { id: '1', name: 'Defect' }, status: { id: '1', name: 'Open', statusCategory: { id: '1', key: 'new', name: 'To Do' } },
    customfield_1: 'present', customfield_2: 'present', customfield_3: { id: 'release', name: 'Unscheduled' }, customfield_4: null, customfield_5: { value: 'No' } },
})
const fixture = () => ({ policy, catalog, issues: [
  { issue: issue('BCDA-1'), comments: [], changelog: [] }, { issue: issue('BCFR-2'), comments: [], changelog: [] },
], historicalArtifacts: { sourceRecords: [
  { schemaVersion: 1, issueKey: 'BCEN-7', fields: { descriptionText: 'never parse this' } },
  { schemaVersion: 1, issueKey: 'BHDE-8', fields: { affectedCustomersText: 'never parse this either' } },
], projections: [{ project: 'BCEN' }], cursorBaselines: [{ project: 'BHDE' }] },
  journals: { ingestion: '{"event":"historic"}\n' },
})

describe('rebuildSourceArtifacts', () => {
  it('detects v1/six-project history, re-ingests only active projects, and preserves journals', async () => {
    const root = await mkdtemp(join(tmpdir(), 'source-rebuild-'))
    const result = await rebuildSourceArtifacts({ fixture: fixture(), outputDir: root })
    const manifest = JSON.parse(await readFile(join(root, 'manifest.json'), 'utf8'))
    const report = JSON.parse(await readFile(join(root, manifest.generation, 'rebuild-report.json'), 'utf8'))

    expect(result).toMatchObject({ excludedProjectRecordCount: 0, replayMismatchCount: 0, historicalV1RecordCount: 2 })
    expect(report.policyVersions).toEqual({ old: 'customer-defect-source-v1', new: 'customer-defect-source-v2' })
    expect(report.highWaterMarks).toEqual({ sourceRevision: '2026-08-09T00:00:00.000Z', journalLines: 1 })
    expect(report.artifactHashes).toHaveProperty('source-records/BCDA-1.json')
    expect(await readFile(join(root, 'journals', 'ingestion.jsonl'), 'utf8')).toBe('{"event":"historic"}\n')
    expect(await readFile(join(root, manifest.generation, 'source-records', 'BCEN-7.json'), 'utf8').catch(() => null)).toBeNull()
    expect(JSON.stringify(report)).not.toContain('never parse this')
  })

  it('is byte-stable when identical evidence is replayed', async () => {
    const root = await mkdtemp(join(tmpdir(), 'source-replay-'))
    await rebuildSourceArtifacts({ fixture: fixture(), outputDir: root })
    const before = await readFile(join(root, 'manifest.json'), 'utf8')
    const result = await rebuildSourceArtifacts({ fixture: fixture(), outputDir: root })
    expect(result.replayMismatchCount).toBe(0)
    expect(await readFile(join(root, 'manifest.json'), 'utf8')).toBe(before)
  })

  it.each([
    ['partial policy', ['BCFR']],
    ['six-project policy', ['BCFR', 'BCED', 'BCDA', 'BCVE', 'BCIN', 'BCXX']],
  ])('rejects a %s before rebuilding any generation', async (_label, projects) => {
    const root = await mkdtemp(join(tmpdir(), 'source-scope-reject-'))
    const input = fixture()
    input.policy = { ...input.policy, projects }
    await expect(rebuildSourceArtifacts({ fixture: input, outputDir: root })).rejects.toThrow('Source scope must be exactly')
    expect(await readFile(join(root, 'manifest.json'), 'utf8').catch(() => null)).toBeNull()
  })

  it('appends a validated JSONL suffix without altering the retained prefix', async () => {
    const root = await mkdtemp(join(tmpdir(), 'source-journal-append-'))
    const path = join(root, 'journals', 'ingestion.jsonl')
    await mkdir(join(root, 'journals'), { recursive: true })
    await writeFile(path, '{"event":"historic"}\n')
    const input = fixture()
    input.journals.ingestion = '{"event":"historic"}\n{"event":"rebuild","issueKey":"BCDA-1"}\n'
    const result = await rebuildSourceArtifacts({ fixture: input, outputDir: root })
    expect(await readFile(path, 'utf8')).toBe(input.journals.ingestion)
    expect(result.highWaterMarks.journalLines).toBe(2)
  })

  it('rejects a separately valid requested journal that diverges after the retained prefix without changing bytes', async () => {
    const root = await mkdtemp(join(tmpdir(), 'source-journal-diverge-'))
    const path = join(root, 'journals', 'ingestion.jsonl')
    await mkdir(join(root, 'journals'), { recursive: true })
    const retained = '{"event":"historic"}\n{"event":"rebuild","issueKey":"BCDA-1"}\n'
    await writeFile(path, retained)
    const input = fixture()
    input.journals.ingestion = '{"event":"historic"}\n{"event":"rebuild","issueKey":"BCFR-2"}\n'
    await expect(rebuildSourceArtifacts({ fixture: input, outputDir: root })).rejects.toThrow('Journal history conflicts')
    expect(await readFile(path, 'utf8')).toBe(retained)
  })

  it.each([
    ['conflicting history', '{"event":"other"}\n'],
    ['truncated JSONL', '{"event":\n'],
    ['raw customer field', '{"event":"historic","summary":"customer text"}\n'],
    ['sensitive field', '{"event":"historic","password":"secret"}\n'],
  ])('rejects %s journal input before writing it', async (_name, journal) => {
    const root = await mkdtemp(join(tmpdir(), 'source-journal-reject-'))
    const input = fixture()
    input.journals.ingestion = journal
    await expect(rebuildSourceArtifacts({ fixture: input, outputDir: root })).rejects.toThrow(/Journal/)
    expect(await readFile(join(root, 'journals', 'ingestion.jsonl'), 'utf8').catch(() => null)).toBeNull()
  })

  it('repairs a corrupted active artifact and converges to a byte-stable zero-mismatch replay', async () => {
    const root = await mkdtemp(join(tmpdir(), 'source-corruption-'))
    await rebuildSourceArtifacts({ fixture: fixture(), outputDir: root })
    const manifest = JSON.parse(await readFile(join(root, 'manifest.json'), 'utf8'))
    await writeFile(join(root, manifest.generation, 'projections.json'), '{}\n')
    expect((await rebuildSourceArtifacts({ fixture: fixture(), outputDir: root })).replayMismatchCount).toBe(1)
    const repairedManifest = await readFile(join(root, 'manifest.json'), 'utf8')
    const replay = await rebuildSourceArtifacts({ fixture: fixture(), outputDir: root })
    expect(replay.replayMismatchCount).toBe(0)
    expect(await readFile(join(root, 'manifest.json'), 'utf8')).toBe(repairedManifest)
  })

  it('does not reuse an unsafe out-of-root generation reference even when its expected files match', async () => {
    const root = await mkdtemp(join(tmpdir(), 'source-unsafe-generation-'))
    await rebuildSourceArtifacts({ fixture: fixture(), outputDir: root })
    const manifest = JSON.parse(await readFile(join(root, 'manifest.json'), 'utf8'))
    const externalGeneration = join(root, '..', `external-${root.split('/').at(-1)}`)
    await cp(join(root, manifest.generation), externalGeneration, { recursive: true })
    await writeFile(join(root, 'manifest.json'), `${JSON.stringify({ ...manifest, generation: `../${externalGeneration.split('/').at(-1)}` }, null, 2)}\n`)

    const repaired = await rebuildSourceArtifacts({ fixture: fixture(), outputDir: root })
    expect(repaired.replayMismatchCount).toBeGreaterThan(0)
    expect(repaired.generation).toMatch(/^generations\/[a-f0-9]{64}$/)
  })

  it('repairs an active generation with an unexpected excluded-project source record', async () => {
    const root = await mkdtemp(join(tmpdir(), 'source-extra-record-'))
    await rebuildSourceArtifacts({ fixture: fixture(), outputDir: root })
    const manifest = JSON.parse(await readFile(join(root, 'manifest.json'), 'utf8'))
    await writeFile(join(root, manifest.generation, 'source-records', 'BCEN-7.json'), '{}\n')

    const repaired = await rebuildSourceArtifacts({ fixture: fixture(), outputDir: root })
    expect(repaired.replayMismatchCount).toBeGreaterThan(0)
    expect(repaired.generation).toMatch(/^generations\/[a-f0-9]{64}$/)
  })

  it.each([
    ['missing', async (path) => writeFile(path, '')],
    ['structurally corrupt', async (path) => writeFile(path, '{"replayMismatchCount":0}\n')],
  ])('repairs a %s rebuild report before allowing replay reuse', async (_label, corrupt) => {
    const root = await mkdtemp(join(tmpdir(), 'source-report-corruption-'))
    await rebuildSourceArtifacts({ fixture: fixture(), outputDir: root })
    const manifest = JSON.parse(await readFile(join(root, 'manifest.json'), 'utf8'))
    await corrupt(join(root, manifest.generation, 'rebuild-report.json'))

    const repaired = await rebuildSourceArtifacts({ fixture: fixture(), outputDir: root })
    expect(repaired.replayMismatchCount).toBeGreaterThan(0)
    const repairedManifest = await readFile(join(root, 'manifest.json'), 'utf8')
    expect((await rebuildSourceArtifacts({ fixture: fixture(), outputDir: root })).replayMismatchCount).toBe(0)
    expect(await readFile(join(root, 'manifest.json'), 'utf8')).toBe(repairedManifest)
  })

  it('writes a nonce-scoped result temp then renames it to result.json', async () => {
    const root = await mkdtemp(join(tmpdir(), 'source-rebuild-nonce-'))
    const written = []
    await rebuildSourceArtifacts({ fixture: fixture(), outputDir: root }, {
      nonce: () => 'rebuild-nonce',
      writeFile: async (path, content, encoding) => {
        written.push(path)
        return writeFile(path, content, encoding)
      },
    })
    const nonceTemp = join(root, '.result.rebuild-nonce.tmp')
    expect(written).toContain(nonceTemp)
    expect(await readFile(join(root, 'result.json'), 'utf8')).toContain('"replayMismatchCount": 0')
    expect(await readFile(join(root, '.result.json.tmp'), 'utf8').catch(() => null)).toBeNull()
    expect(await readFile(nonceTemp, 'utf8').catch(() => null)).toBeNull()
  })

  it('creates a missing nested outputDir before taking the exclusive rebuild lock', async () => {
    const outputDir = join(await mkdtemp(join(tmpdir(), 'source-rebuild-nested-')), 'nested', 'out')
    await rebuildSourceArtifacts({ fixture: fixture(), outputDir })
    expect(await readFile(join(outputDir, 'result.json'), 'utf8')).toContain('"replayMismatchCount": 0')
  })

  it('refuses a second rebuild while .rebuild.lock is already held', async () => {
    const root = await mkdtemp(join(tmpdir(), 'source-rebuild-lock-'))
    const journalPath = join(root, 'journals', 'ingestion.jsonl')
    const seeded = '{"event":"historic"}\n'
    await mkdir(join(root, 'journals'), { recursive: true })
    await writeFile(journalPath, seeded)
    const lockPath = join(root, '.rebuild.lock')
    await mkdir(lockPath)
    await writeFile(join(lockPath, 'pid'), `${process.pid}\n`)
    await expect(rebuildSourceArtifacts({ fixture: fixture(), outputDir: root }))
      .rejects.toThrow(/already in progress/)
    expect(await readFile(journalPath, 'utf8')).toBe(seeded)
    expect(await readFile(join(root, 'manifest.json'), 'utf8').catch(() => null)).toBeNull()
  })

  it.each([
    ['empty leftover lock directory', async (lockPath) => mkdir(lockPath)],
    ['dead holder pid', async (lockPath) => {
      await mkdir(lockPath)
      await writeFile(join(lockPath, 'pid'), '999999\n')
    }],
  ])('reclaims a stale .rebuild.lock (%s) and writes result.json', async (_label, seedLock) => {
    const root = await mkdtemp(join(tmpdir(), 'source-rebuild-stale-lock-'))
    await seedLock(join(root, '.rebuild.lock'))
    await rebuildSourceArtifacts({ fixture: fixture(), outputDir: root }, {
      isProcessAlive: () => false,
    })
    expect(await readFile(join(root, 'result.json'), 'utf8')).toContain('"replayMismatchCount": 0')
  })

  it('releases .rebuild.lock so a later rebuild of the same fixture can replay with zero mismatch', async () => {
    const root = await mkdtemp(join(tmpdir(), 'source-rebuild-lock-release-'))
    await rebuildSourceArtifacts({ fixture: fixture(), outputDir: root })
    const replay = await rebuildSourceArtifacts({ fixture: fixture(), outputDir: root })
    expect(replay.replayMismatchCount).toBe(0)
  })

  it('propagates EACCES from generation reads instead of publishing a repair', async () => {
    const root = await mkdtemp(join(tmpdir(), 'source-rebuild-eacces-'))
    await rebuildSourceArtifacts({ fixture: fixture(), outputDir: root })
    const before = await readFile(join(root, 'manifest.json'), 'utf8')
    await expect(rebuildSourceArtifacts({ fixture: fixture(), outputDir: root }, {
      readFile: async (path, encoding) => {
        if (String(path).includes('/generations/')) {
          const error = new Error('permission denied')
          error.code = 'EACCES'
          throw error
        }
        return readFile(path, encoding)
      },
    })).rejects.toMatchObject({ code: 'EACCES' })
    expect(await readFile(join(root, 'manifest.json'), 'utf8')).toBe(before)
  })

  it('propagates EIO from generation readdir instead of publishing a repair', async () => {
    const root = await mkdtemp(join(tmpdir(), 'source-rebuild-eio-'))
    await rebuildSourceArtifacts({ fixture: fixture(), outputDir: root })
    const before = await readFile(join(root, 'manifest.json'), 'utf8')
    await expect(rebuildSourceArtifacts({ fixture: fixture(), outputDir: root }, {
      readdir: async (path) => {
        if (String(path).includes('/generations/')) {
          const error = new Error('input/output error')
          error.code = 'EIO'
          throw error
        }
        throw new Error(`unexpected readdir: ${path}`)
      },
    })).rejects.toMatchObject({ code: 'EIO' })
    expect(await readFile(join(root, 'manifest.json'), 'utf8')).toBe(before)
  })

  it('exposes fixture rebuild as the A3 command with required zero counts', async () => {
    const outputDir = await mkdtemp(join(tmpdir(), 'source-a3-'))
    const fixturePath = join(outputDir, 'fixture.json')
    await writeFile(fixturePath, `${JSON.stringify(fixture())}\n`)
    const result = await runCli(['rebuild-source', '--from-policy', 'customer-defect-source-v1', '--to-policy', 'customer-defect-source-v2', '--fixture', fixturePath, '--output-dir', outputDir])
    expect(result).toEqual({ exitCode: 0, stdout: 'excludedProjectRecordCount: 0\nreplayMismatchCount: 0\n', stderr: '' })
  })
})
