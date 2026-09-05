import { afterEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { main } from '../../cli.mjs'
import { fetchIssueDraftInput } from '../../lib/overlay/spawn.mjs'
import { listRecords } from '../../lib/record/persist.mjs'
import { projectRecords } from '../../lib/projection/project.mjs'
import { sanitizeDraftSource } from '../../lib/sanitize/draftSource.mjs'

const SKILL_DIR = join(dirname(fileURLToPath(import.meta.url)), '../../..')
const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), '../source/fixtures/population.json')
const JIRA_CONFIG = { baseUrl: 'https://jira.example', email: 'a@b', token: 't' }
const adfDoc = (text) => ({
  type: 'doc',
  version: 1,
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
})
const dirs = []
const tempRoot = () => {
  const dir = mkdtempSync(join(tmpdir(), 'cdt-trends-spawn-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const run = async (argv) => {
  const logs = []
  const code = await main(argv, { stdout: (text) => logs.push(text) })
  return { code, logs: logs.join('') }
}

const draftJsonNames = (outputRoot) => {
  const dir = join(outputRoot, 'drafts')
  if (!existsSync(dir)) return []
  return readdirSync(dir).filter((name) => name.endsWith('.json'))
}

const refresh = (outputRoot) => run([
  'refresh',
  '--output-dir',
  outputRoot,
  '--jira-fixture',
  FIXTURE,
])

describe('draft-overlays', () => {
  it('writes a spawn manifest, prints SPAWN_MANIFEST, and does not write drafts', async () => {
    const outputRoot = tempRoot()
    expect((await refresh(outputRoot)).code).toBe(0)
    const { code, logs } = await run([
      'draft-overlays',
      '--output-dir',
      outputRoot,
      '--jira-fixture',
      FIXTURE,
      '--key',
      'BCFR-S002',
    ])
    expect(code).toBe(0)
    expect(logs).toMatch(/^SPAWN_MANIFEST: /)
    const manifestPath = logs.replace(/^SPAWN_MANIFEST:\s+/, '').trim()
    expect(existsSync(manifestPath)).toBe(true)
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    expect(manifest.requests[0].dispatch.agentName).toBe('customer-defect-trends-overlay-drafter')
    const task = manifest.requests[0].dispatch.args.task
    expect(task).not.toMatch(/Acme Fixture Co|INC0099999|SN8888888|INC0012345/i)
    expect(task).toContain('BCFR-S002')
    expect(task).toContain('Library-Report')
    expect(task).toContain('unsupported')
    expect(draftJsonNames(outputRoot)).toEqual([])
  })

  it('materialize --resume writes a draft that projectRecords still treats as unlabeled', async () => {
    const outputRoot = tempRoot()
    expect((await refresh(outputRoot)).code).toBe(0)
    expect((await run([
      'draft-overlays',
      '--output-dir',
      outputRoot,
      '--jira-fixture',
      FIXTURE,
      '--key',
      'BCFR-S002',
    ])).code).toBe(0)
    expect(draftJsonNames(outputRoot)).toEqual([])
    const original = process.env.TEST_SPAWN_OUTPUT_MODE
    process.env.TEST_SPAWN_OUTPUT_MODE = 'materialize'
    try {
      const { code } = await run([
        'draft-overlays',
        '--output-dir',
        outputRoot,
        '--resume',
      ])
      expect(code).toBe(0)
    } finally {
      if (original === undefined) delete process.env.TEST_SPAWN_OUTPUT_MODE
      else process.env.TEST_SPAWN_OUTPUT_MODE = original
    }
    expect(draftJsonNames(outputRoot)).toEqual(['BCFR-S002.json'])
    const projection = projectRecords(await listRecords(outputRoot))
    expect(projection.strip.unlabeled.deliverySurface.unlabeledRate).toBe(1)
    expect(projection.strip.unlabeled.capability.unlabeledRate).toBe(1)
    expect(projection.strip.unlabeled.rcaClass.unlabeledRate).toBe(1)
  })
})

describe('fetchIssueDraftInput', () => {
  it('passes injected jiraConfig to getIssue and getIssueComments', async () => {
    const getIssue = vi.fn(async () => ({ fields: { summary: 'cannot export' } }))
    const getIssueComments = vi.fn(async () => ({ comments: [] }))
    await fetchIssueDraftInput({
      adapter: { getIssue, getIssueComments },
      key: 'BCFR-T001',
      skillDir: SKILL_DIR,
      jiraConfig: JIRA_CONFIG,
    })
    expect(getIssue).toHaveBeenCalledWith(JIRA_CONFIG, 'BCFR-T001')
    expect(getIssueComments).toHaveBeenCalledWith(JIRA_CONFIG, 'BCFR-T001')
  })

  it('strips ADF Affected Customers names from sanitized source', async () => {
    const input = await fetchIssueDraftInput({
      adapter: {
        getIssue: async () => ({
          fields: {
            summary: 'Acme Fixture Co cannot export',
            customfield_10355: adfDoc('Acme Fixture Co'),
          },
        }),
        getIssueComments: async () => ({ comments: [] }),
      },
      key: 'BCFR-T001',
      skillDir: SKILL_DIR,
      jiraConfig: JIRA_CONFIG,
    })
    const source = sanitizeDraftSource(input)
    expect(source.summary).toMatch(/cannot export/)
    expect(source.summary).not.toMatch(/Acme Fixture Co/)
  })
})
