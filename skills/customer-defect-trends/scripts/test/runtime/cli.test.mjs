import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { main, parseArgs, usage } from '../../cli.mjs'
import { writeCustomerIndex } from '../../lib/customer/index.mjs'
import { shadowReportPath } from '../../lib/migration/paths.mjs'
import { MANAGER_SCHEMA_VERSION } from '../../lib/projection/project.mjs'
import { snapshotDir } from '../../lib/refresh/store.mjs'
import { baselineBundle, plantSnapshotTree, shadowBundle } from '../migration/fixtures/bundles.mjs'

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), '../source/fixtures/population.json')
const dirs = []
const tempRoot = () => {
  const dir = mkdtempSync(join(tmpdir(), 'cdt-trends-cli-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const currentOf = (outputRoot) => JSON.parse(readFileSync(join(outputRoot, 'CURRENT.json'), 'utf8'))

const publishedRecordsDir = (outputRoot) => join(snapshotDir(outputRoot, currentOf(outputRoot).snapshotId), 'records')

const jsonNames = (dir) => readdirSync(dir).filter((name) => name.endsWith('.json'))

describe('cli', () => {
  it('lists refresh in usage', () => {
    expect(usage()).toMatch(/refresh/)
    expect(usage()).toMatch(/CURRENT/)
    expect(parseArgs(['--help']).help).toBe(true)
    expect(parseArgs(['refresh', '--output-dir', '/tmp/out', '--jira-fixture', 'x.json'])).toEqual({
      verb: 'refresh',
      outputDir: '/tmp/out',
      jiraFixture: 'x.json',
      host: null,
      port: null,
      help: false,
      resume: false,
      key: null,
      overlay: null,
      baselineDir: null,
      from: null,
      to: null,
    })
  })

  it('refresh --jira-fixture writes one record per fixture key and skips live Jira', async () => {
    const outputRoot = tempRoot()
    const logs = []
    const code = await main(
      ['refresh', '--output-dir', outputRoot, '--jira-fixture', FIXTURE],
      { stdout: (text) => logs.push(text) },
    )
    expect(code).toBe(0)
    expect(existsSync(join(outputRoot, 'CURRENT.json'))).toBe(true)
    const fixture = JSON.parse(readFileSync(FIXTURE, 'utf8'))
    const recordsDir = publishedRecordsDir(outputRoot)
    const names = jsonNames(recordsDir)
    expect(names.map((name) => name.replace(/\.json$/, '')).sort()).toEqual(
      fixture.issues.map((issue) => issue.key).sort(),
    )
    const text = names.map((name) => readFileSync(join(recordsDir, name), 'utf8')).join('\n')
    expect(text).not.toContain('Acme Fixture Co')
    expect(text).not.toContain('INC')
    expect(text).not.toContain('SN8888888')
    const stdout = logs.join('')
    expect(stdout).toMatch(/published snapshot .+ \(\d+ records\); full refresh complete/)
    expect(stdout).not.toMatch(/assessment pending/)
  })

  it('lists project in usage', () => {
    expect(usage()).toMatch(/project/)
  })

  it('refresh then project writes manager.json for the fixture population', async () => {
    const outputRoot = tempRoot()
    const logs = []
    const io = { stdout: (text) => logs.push(text) }
    expect(await main(
      ['refresh', '--output-dir', outputRoot, '--jira-fixture', FIXTURE],
      io,
    )).toBe(0)
    expect(await main(['project', '--output-dir', outputRoot], io)).toBe(0)
    const publishedRoot = snapshotDir(outputRoot, currentOf(outputRoot).snapshotId)
    const path = join(publishedRoot, 'projections', 'manager.json')
    expect(existsSync(path)).toBe(true)
    const projection = JSON.parse(readFileSync(path, 'utf8'))
    expect(projection.schemaVersion).toBe(MANAGER_SCHEMA_VERSION)
    expect(projection.snapshotId).toBe(currentOf(outputRoot).snapshotId)
    const recordCount = jsonNames(join(publishedRoot, 'records')).length
    expect(recordCount).toBe(8)
    expect(projection.strip.population).toBe(recordCount)
    expect(logs.join('')).toContain(`wrote ${path} (8 records)`)
  })

  it('lists serve in usage and binds via serveOnce', async () => {
    expect(usage()).toMatch(/serve/)
    expect(usage()).toMatch(/:4320/)
    expect(parseArgs(['serve', '--host', '127.0.0.1', '--port', '0'])).toEqual({
      verb: 'serve',
      outputDir: null,
      jiraFixture: null,
      host: '127.0.0.1',
      port: '0',
      help: false,
      resume: false,
      key: null,
      overlay: null,
      baselineDir: null,
      from: null,
      to: null,
    })
    const logs = []
    const code = await main(
      ['serve', '--host', '127.0.0.1', '--port', '0'],
      {
        stdout: (text) => logs.push(text),
        runtime: { serveOnce: true },
      },
    )
    expect(code).toBe(0)
    expect(logs.join('')).toMatch(/Listening on 127\.0\.0\.1:\d+/)
  })

  it('lists draft-overlays and accept-overlay in usage', () => {
    expect(usage()).toMatch(/draft-overlays/)
    expect(usage()).toMatch(/accept-overlay/)
    expect(parseArgs([
      'accept-overlay',
      '--output-dir',
      '/tmp/out',
      '--key',
      'BCFR-T001',
      '--overlay',
      '{"deliverySurface":["Library-Prompt"]}',
    ])).toEqual({
      verb: 'accept-overlay',
      outputDir: '/tmp/out',
      jiraFixture: null,
      host: null,
      port: null,
      help: false,
      resume: false,
      key: 'BCFR-T001',
      overlay: '{"deliverySurface":["Library-Prompt"]}',
      baselineDir: null,
      from: null,
      to: null,
    })
    expect(parseArgs(['draft-overlays', '--resume'])).toMatchObject({
      verb: 'draft-overlays',
      resume: true,
    })
  })

  it('accept-overlay persists a partial bundle via CLI', async () => {
    const outputRoot = tempRoot()
    expect(await main(
      ['refresh', '--output-dir', outputRoot, '--jira-fixture', FIXTURE],
      { stdout: () => {} },
    )).toBe(0)
    const logs = []
    const code = await main(
      [
        'accept-overlay',
        '--output-dir',
        outputRoot,
        '--key',
        'BCFR-S002',
        '--overlay',
        '{"deliverySurface":["Library-Prompt"]}',
        '--jira-fixture',
        FIXTURE,
      ],
      { stdout: (text) => logs.push(text) },
    )
    expect(code).toBe(0)
    expect(logs.join('')).toContain('accepted overlay for BCFR-S002')
    const record = JSON.parse(readFileSync(
      join(publishedRecordsDir(outputRoot), 'BCFR-S002.json'),
      'utf8',
    ))
    expect(record.deliverySurface).toEqual(['Library-Prompt'])
    expect(record.rcaClass).toBeNull()
  })

  it('lists export-test-planning in usage and writes a clean export', async () => {
    expect(usage()).toMatch(/export-test-planning/)
    const outputRoot = tempRoot()
    expect(await main(
      ['refresh', '--output-dir', outputRoot, '--jira-fixture', FIXTURE],
      { stdout: () => {} },
    )).toBe(0)
    await writeCustomerIndex(outputRoot, [
      { key: 'BCFR-S001', customers: ['Acme Fixture Co'], hasServiceNowCase: true },
    ])
    const logs = []
    const code = await main(
      ['export-test-planning', '--output-dir', outputRoot],
      { stdout: (text) => logs.push(text) },
    )
    expect(code).toBe(0)
    const path = join(
      snapshotDir(outputRoot, currentOf(outputRoot).snapshotId),
      'exports',
      'test-planning.json',
    )
    expect(existsSync(path)).toBe(true)
    const text = readFileSync(path, 'utf8')
    expect(text).not.toContain('Acme Fixture Co')
    expect(text).not.toMatch(/INC\d+/)
    expect(text).not.toContain('customfield_10355')
    expect(text).not.toContain('hasServiceNowCase')
    expect(JSON.parse(text).snapshotId).toBe(currentOf(outputRoot).snapshotId)
    expect(logs.join('')).toContain(`wrote ${path}`)
  })

  it('lists shadow-migrate, cutover, and rollback in usage', () => {
    expect(usage()).toMatch(/shadow-migrate/)
    expect(usage()).toMatch(/cutover/)
    expect(usage()).toMatch(/rollback/)
    expect(parseArgs([
      'shadow-migrate',
      '--baseline-dir',
      '/tmp/a',
      '--output-dir',
      '/tmp/b',
    ])).toEqual({
      verb: 'shadow-migrate',
      outputDir: '/tmp/b',
      jiraFixture: null,
      host: null,
      port: null,
      help: false,
      resume: false,
      key: null,
      overlay: null,
      baselineDir: '/tmp/a',
      from: null,
      to: null,
    })
    expect(parseArgs(['cutover', '--output-dir', '/tmp/out', '--from', 'snap-a', '--to', 'snap-b'])).toMatchObject({
      verb: 'cutover',
      outputDir: '/tmp/out',
      from: 'snap-a',
      to: 'snap-b',
    })
    expect(parseArgs(['rollback', '--output-dir', '/tmp/out', '--to', 'snap-a'])).toMatchObject({
      verb: 'rollback',
      outputDir: '/tmp/out',
      to: 'snap-a',
    })
  })

  it('shadow-migrate --baseline-dir A --output-dir B writes a report without touching production', async () => {
    const baselineRoot = tempRoot()
    const shadowRoot = tempRoot()
    await plantSnapshotTree(baselineRoot, baselineBundle())
    await plantSnapshotTree(shadowRoot, shadowBundle())
    const logs = []
    const code = await main(
      ['shadow-migrate', '--baseline-dir', baselineRoot, '--output-dir', shadowRoot],
      { stdout: (text) => logs.push(text) },
    )
    expect(code).toBe(0)
    const path = shadowReportPath(shadowRoot)
    expect(existsSync(path)).toBe(true)
    expect(logs.join('')).toContain(`wrote ${path}`)
    expect(JSON.parse(readFileSync(path, 'utf8')).canAutoAccept).toBe(false)
  })
})
