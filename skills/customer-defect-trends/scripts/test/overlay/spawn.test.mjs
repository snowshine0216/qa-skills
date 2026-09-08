import { afterEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { main } from '../../cli.mjs'
import {
  DRAFT_INPUT_CONCURRENCY,
  chunkKeys,
  fetchIssueDraftInput,
  loadDraftItems,
} from '../../lib/overlay/spawn.mjs'
import { listDrafts } from '../../lib/overlay/draftSchema.mjs'
import { writeFeedback } from '../../lib/overlay/feedback.mjs'
import { buildOverlayDraftTask } from '../../lib/overlay/spawnTask.mjs'
import { listRecords } from '../../lib/record/persist.mjs'
import { projectRecords } from '../../lib/projection/project.mjs'
import { writeManagerProjection } from '../../lib/projection/write.mjs'
import { resolvePublishedRoot } from '../../lib/refresh/resolve.mjs'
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
  const errors = []
  const code = await main(argv, {
    stdout: (text) => logs.push(text),
    stderr: (text) => errors.push(text),
  })
  return { code, logs: logs.join(''), errors: errors.join('') }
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
    const { publishedRoot } = await resolvePublishedRoot(outputRoot)
    const projection = projectRecords(await listRecords(publishedRoot))
    expect(projection.strip.unlabeled.deliverySurface.unlabeledRate).toBe(1)
    expect(projection.strip.unlabeled.capability.unlabeledRate).toBe(1)
    expect(projection.strip.unlabeled.rcaClass.unlabeledRate).toBe(1)
    const { projection: manager } = await writeManagerProjection(publishedRoot, {
      skillDir: SKILL_DIR,
      drafts: await listDrafts(outputRoot),
    })
    expect(manager.rankings.deliverySurface.bars.map((bar) => bar.slug)).toContain('Library-Report')
    expect(manager.strip.unlabeled.deliverySurface.unlabeledRate).toBeLessThan(1)
  })

  it('chunks unlabeled keys into ceil(n/25) requests without --key', async () => {
    const outputRoot = tempRoot()
    expect((await refresh(outputRoot)).code).toBe(0)
    const { code, logs } = await run([
      'draft-overlays',
      '--output-dir',
      outputRoot,
      '--jira-fixture',
      FIXTURE,
    ])
    expect(code).toBe(0)
    const manifest = JSON.parse(readFileSync(logs.replace(/^SPAWN_MANIFEST:\s+/, '').trim(), 'utf8'))
    expect(manifest.requests).toHaveLength(1)
    expect(manifest.requests[0].dispatch.args.output_file).toBe('work/batch-001.json')
    const task = manifest.requests[0].dispatch.args.task
    expect(task).toContain('BCFR-S001')
    expect(task).toContain('BCFR-S002')
    expect(task).toContain('BCED-S002')
    expect(task).toMatch(/starter Delivery surface token/i)
  })

  it('fails --resume when a listed batch file is missing', async () => {
    const outputRoot = tempRoot()
    expect((await refresh(outputRoot)).code).toBe(0)
    expect((await run([
      'draft-overlays',
      '--output-dir',
      outputRoot,
      '--jira-fixture',
      FIXTURE,
    ])).code).toBe(0)
    const result = await run([
      'draft-overlays',
      '--output-dir',
      outputRoot,
      '--resume',
    ])
    expect(result.code).toBe(1)
    expect(result.errors).toMatch(/missing overlay draft batch: work\/batch-001\.json/)
    expect(draftJsonNames(outputRoot)).toEqual([])
  })

  it('materialize --resume writes one draft per unlabeled key', async () => {
    const outputRoot = tempRoot()
    expect((await refresh(outputRoot)).code).toBe(0)
    expect((await run([
      'draft-overlays',
      '--output-dir',
      outputRoot,
      '--jira-fixture',
      FIXTURE,
    ])).code).toBe(0)
    const original = process.env.TEST_SPAWN_OUTPUT_MODE
    process.env.TEST_SPAWN_OUTPUT_MODE = 'materialize'
    try {
      expect((await run([
        'draft-overlays',
        '--output-dir',
        outputRoot,
        '--resume',
      ])).code).toBe(0)
    } finally {
      if (original === undefined) delete process.env.TEST_SPAWN_OUTPUT_MODE
      else process.env.TEST_SPAWN_OUTPUT_MODE = original
    }
    expect(draftJsonNames(outputRoot).sort()).toEqual([
      'BCDA-S001.json',
      'BCED-S001.json',
      'BCED-S002.json',
      'BCFR-S001.json',
      'BCFR-S002.json',
      'BCFR-S003.json',
      'BCIN-S001.json',
      'BCVE-S001.json',
    ])
  })

  it('injects judger-feedback examples into the next draft task', async () => {
    const outputRoot = tempRoot()
    expect((await refresh(outputRoot)).code).toBe(0)
    await writeFeedback(outputRoot, {
      key: 'BCFR-T001',
      at: '2026-09-05T12:00:00.000Z',
      fieldsChanged: ['capability'],
      note: 'export not search',
      draft: { capability: ['search'] },
      accepted: { capability: ['export'] },
    })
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
    const manifest = JSON.parse(readFileSync(logs.replace(/^SPAWN_MANIFEST:\s+/, '').trim(), 'utf8'))
    const task = manifest.requests[0].dispatch.args.task
    expect(task).toContain('## Operator corrections')
    expect(task).toContain('export not search')
    expect(task).toContain('BCFR-T001')
  })
})

describe('chunkKeys', () => {
  it('splits 26 keys into 25 + 1', () => {
    const keys = Array.from({ length: 26 }, (_, index) => `BCFR-K${String(index + 1).padStart(3, '0')}`)
    const chunks = chunkKeys(keys, 25)
    expect(chunks).toHaveLength(2)
    expect(chunks[0]).toHaveLength(25)
    expect(chunks[1]).toEqual(['BCFR-K026'])
  })
})

describe('buildOverlayDraftTask', () => {
  it('defines missed-test versus no-test next to RCA class values', () => {
    const task = buildOverlayDraftTask({
      keys: [{ key: 'BCFR-S002', source: { summary: 'cannot export' } }],
      rca: { values: ['missed-test', 'no-test'], precedence: ['missed-test', 'no-test'] },
    })
    expect(task).toContain('## RCA class values')
    expect(task).toContain(
      'missed-test: coverage existed; this case was not in it; extend or fix an existing test.',
    )
    expect(task).toContain('no-test: this behavior had no coverage; add a test.')
  })

  it('includes operator corrections when feedback examples are present', () => {
    const task = buildOverlayDraftTask({
      keys: [{ key: 'BCFR-S002', source: { summary: 'cannot export' } }],
      deliverySurfaceTokens: ['Library-Report'],
      capabilityTokens: ['export'],
      rca: { values: ['missed-test'], precedence: ['unsupported', 'missed-test'] },
      feedbackExamples: [{
        key: 'BCFR-T001',
        fieldsChanged: ['capability'],
        note: 'export not search',
      }],
    })
    expect(task).toContain('## Operator corrections')
    expect(task).toContain('export not search')
    expect(task).toContain('BCFR-S002')
    expect(task).toMatch(/starter Delivery surface token/i)
  })
})

describe('loadDraftItems', () => {
  it('caps overlapping in-flight getIssue/getIssueComments at 4 and keeps key order', async () => {
    expect(DRAFT_INPUT_CONCURRENCY).toBe(4)
    const keys = [
      'BCFR-K001',
      'BCFR-K002',
      'BCFR-K003',
      'BCFR-K004',
      'BCFR-K005',
      'BCFR-K006',
    ]
    let inflight = 0
    let maxInflight = 0
    const track = async (work) => {
      inflight += 1
      maxInflight = Math.max(maxInflight, inflight)
      await new Promise((resolve) => setTimeout(resolve, 20))
      inflight -= 1
      return work()
    }
    const adapter = {
      getIssue: async (_config, key) => track(() => ({
        fields: { summary: `${key} cannot export`, status: { name: 'Done' } },
      })),
      getIssueComments: async () => track(() => ({ comments: [] })),
    }
    const items = await loadDraftItems({
      adapter,
      skillDir: SKILL_DIR,
      keys,
      jiraConfig: JIRA_CONFIG,
    })
    expect(items.map((item) => item.key)).toEqual(keys)
    expect(maxInflight).toBeLessThanOrEqual(4)
    expect(maxInflight).toBe(4)
  })
})

describe('fetchIssueDraftInput', () => {
  it('passes injected jiraConfig to getIssue and getIssueComments', async () => {
    const getIssue = vi.fn(async () => ({
      fields: { summary: 'cannot export', status: { name: 'Waiting for customer' } },
    }))
    const getIssueComments = vi.fn(async () => ({ comments: [] }))
    const input = await fetchIssueDraftInput({
      adapter: { getIssue, getIssueComments },
      key: 'BCFR-T001',
      skillDir: SKILL_DIR,
      jiraConfig: JIRA_CONFIG,
    })
    expect(getIssue).toHaveBeenCalledWith(JIRA_CONFIG, 'BCFR-T001')
    expect(getIssueComments).toHaveBeenCalledWith(JIRA_CONFIG, 'BCFR-T001')
    expect(input.status).toBe('Waiting for customer')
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
