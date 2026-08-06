import { afterEach, describe, expect, it } from 'vitest'
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseXMindMarkToXMindFile } from '@markxmind/markxmind-core'
import { evaluateRedownload } from '../../lib/confluence-sync/xmindRecovery.mjs'
import { approveSourceCorruptWaiver, resolveSourceCorruptWaiver } from '../../lib/confluence-sync/sourceCorruptWaiver.mjs'
import { runXMindDoctor } from '../../lib/confluence-sync/xmindDoctorCommand.mjs'
import { runConfluenceSync } from '../../lib/confluence-sync/syncCommand.mjs'

const dirs = []
const testDir = dirname(fileURLToPath(import.meta.url))
const fixtureSource = join(testDir, '..', 'fixtures', 'confluence-tree')
const runSh = join(testDir, '..', '..', 'run.sh')
afterEach(() => dirs.splice(0).forEach(dir => rmSync(dir, { recursive: true, force: true })))

const brokenFixture = () => {
  const root = mkdtempSync(join(tmpdir(), 'xmind-recovery-fixture-'))
  dirs.push(root)
  cpSync(fixtureSource, root, { recursive: true })
  const tree = JSON.parse(readFileSync(join(root, 'tree.json'), 'utf8'))
  writeFileSync(join(root, 'tree.json'), JSON.stringify({
    ...tree,
    attachments: {
      ...tree.attachments,
      203: tree.attachments['203'].map(attachment => ({ ...attachment, fixture_file: 'attachments/bad.xmind' })),
    },
  }))
  writeFileSync(join(root, 'attachments/bad.xmind'), Buffer.from('not a zip').toString('base64'))
  return root
}

describe('XMind recovery policy', () => {
  it('distinguishes a changed re-download from unchanged corrupt bytes', () => {
    expect(evaluateRedownload({ sourceSha256: 'a', downloadedSha256: 'b' })).toEqual({ disposition: 'changed', retry_conversion: true })
    expect(evaluateRedownload({ sourceSha256: 'a', downloadedSha256: 'a' })).toEqual({ disposition: 'unchanged-corrupt', retry_conversion: false })
  })

  it('binds a source-corrupt waiver to artifact and digest', () => {
    const waiver = approveSourceCorruptWaiver({
      artifactId: 'source:a@v1', sourceSha256: 'a'.repeat(64), approvedBy: 'qa-owner', reason: 'confirmed upstream corruption',
    })
    expect(resolveSourceCorruptWaiver(waiver, { artifactId: 'source:a@v1', sourceSha256: 'a'.repeat(64) })).toBe(true)
    expect(resolveSourceCorruptWaiver(waiver, { artifactId: 'source:a@v1', sourceSha256: 'b'.repeat(64) })).toBe(false)
  })

  it('rejects an unapproved or incomplete waiver', () => {
    expect(() => approveSourceCorruptWaiver({ artifactId: 'a', sourceSha256: 'bad', reason: '' })).toThrow('approved waiver')
  })

  it('keeps doctor mode read-only for the mirror', async () => {
    const root = mkdtempSync(join(tmpdir(), 'xmind-doctor-readonly-'))
    dirs.push(root)
    const blobPath = '.cache/blob'
    await mkdir(join(root, '.cache'), { recursive: true })
    await writeFile(join(root, blobPath), Buffer.from(await parseXMindMarkToXMindFile('Root\n')))
    await writeFile(join(root, 'manifest.json'), JSON.stringify({
      pages: [{ page_id: '1', attachments: [{
        artifact_id: 'fixture:a@v1', title: 'a.xmind', media_type: 'application/x-xmind',
        blob_path: blobPath,
      }] }],
    }))
    const before = readdirSync(root, { recursive: true }).sort()

    const result = await runXMindDoctor({ mirrorRoot: root, artifactId: 'fixture:a@v1' })

    expect(result.limit_result).toBe('accepted')
    expect(readdirSync(root, { recursive: true }).sort()).toEqual(before)
  })

  it('commits successful siblings, reports partial, and maps that state to CLI exit 3', async () => {
    const fixtureDir = brokenFixture()
    const outputDir = mkdtempSync(join(tmpdir(), 'xmind-partial-output-'))
    dirs.push(outputDir)
    const configPath = join(fixtureDir, 'source-config.json')

    const result = await runConfluenceSync({ configPath, fixtureDir, outputDir, release: '26.08' })

    expect(result.report.status).toBe('partial')
    expect(result.report.attachments).toMatchObject({ converted: 1, rejected: 1, unresolved_xmind: 1 })
    expect(result.ingestion.records.find(record => record.attachment_id === 'a1').status).toBe('converted')
    const cliOutput = mkdtempSync(join(tmpdir(), 'xmind-partial-cli-'))
    dirs.push(cliOutput)
    const cli = spawnSync('bash', [
      runSh, 'sync-confluence', '--config', configPath, '--fixture', fixtureDir,
      '--output', cliOutput, '--release', '26.08',
    ], { encoding: 'utf8', timeout: 10_000 })
    expect(cli.status).toBe(3)
  }, 20_000)

  it('resolves only the exact corrupt source digest with an approved waiver', async () => {
    const fixtureDir = brokenFixture()
    const outputDir = mkdtempSync(join(tmpdir(), 'xmind-waiver-output-'))
    dirs.push(outputDir)
    const digest = createHash('sha256').update('not a zip').digest('hex')
    const waiver = approveSourceCorruptWaiver({
      artifactId: 'fixture-source:attachment:a2@v1', sourceSha256: digest,
      approvedBy: 'qa-owner', reason: 'upstream bytes confirmed corrupt',
    })

    const first = await runConfluenceSync({
      configPath: join(fixtureDir, 'source-config.json'), fixtureDir, outputDir,
      release: '26.08',
    })
    expect(first.report.status).toBe('partial')
    expect(first.ingestion.records.find(record => record.attachment_id === 'a2').artifact_id)
      .toBe('fixture-source:26.08:attachment:a2@v1')
    const result = await runConfluenceSync({
      configPath: join(fixtureDir, 'source-config.json'), fixtureDir, outputDir,
      release: '26.08', waivers: [waiver],
    })

    expect(result.report.status).toBe('awaiting-review')
    expect(result.report.attachments).toMatchObject({ waived: 1, unresolved_xmind: 0 })
    expect(result.ingestion.records.find(record => record.attachment_id === 'a2')).toMatchObject({
      status: 'rejected', gate_resolution: 'approved-waiver', release_gate_impact: false,
    })
  })
})
