import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { main, parseArgs, usage } from '../../cli.mjs'
import { writeCustomerIndex } from '../../lib/customer/index.mjs'
import { MANAGER_SCHEMA_VERSION } from '../../lib/projection/project.mjs'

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

describe('cli', () => {
  it('lists refresh in usage', () => {
    expect(usage()).toMatch(/refresh/)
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
    const fixture = JSON.parse(readFileSync(FIXTURE, 'utf8'))
    const names = readdirSync(join(outputRoot, 'records'))
    expect(names.map((name) => name.replace(/\.json$/, '')).sort()).toEqual(
      fixture.issues.map((issue) => issue.key).sort(),
    )
    const text = names.map((name) => readFileSync(join(outputRoot, 'records', name), 'utf8')).join('\n')
    expect(text).not.toContain('Acme Fixture Co')
    expect(text).not.toContain('INC')
    expect(text).not.toContain('SN8888888')
    expect(logs.join('')).toMatch(/wrote \d+ record/)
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
    const path = join(outputRoot, 'projections', 'manager.json')
    expect(existsSync(path)).toBe(true)
    const projection = JSON.parse(readFileSync(path, 'utf8'))
    expect(projection.schemaVersion).toBe(MANAGER_SCHEMA_VERSION)
    const recordCount = readdirSync(join(outputRoot, 'records'))
      .filter((name) => name.endsWith('.json')).length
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
    const record = JSON.parse(readFileSync(join(outputRoot, 'records', 'BCFR-S002.json'), 'utf8'))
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
    const path = join(outputRoot, 'exports', 'test-planning.json')
    expect(existsSync(path)).toBe(true)
    const text = readFileSync(path, 'utf8')
    expect(text).not.toContain('Acme Fixture Co')
    expect(text).not.toMatch(/INC\d+/)
    expect(text).not.toContain('customfield_10355')
    expect(text).not.toContain('hasServiceNowCase')
    expect(logs.join('')).toContain(`wrote ${path}`)
  })
})
