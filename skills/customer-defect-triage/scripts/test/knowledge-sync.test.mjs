import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parse } from '../../../strategy-knowledge/scripts/lib/article-schema/articleFrontmatter.mjs'
import { collect } from '../../../strategy-knowledge/scripts/lib/ingest/rawCollector.mjs'
import { syncClosedRecord } from '../lib/closed-inventory.mjs'
import { buildClosedDefectRecord } from '../lib/closed-record.mjs'
import { syncKnowledge } from '../lib/knowledge-sync.mjs'
import { emptyBuiltInput, INPUT } from './knowledge/readinessFixtures.mjs'
import { firstRecord, fsDeps, secondRecord, tempRoot } from './knowledge/inventoryFixtures.mjs'

const SOURCE = 'customer-defect-triage'
const knowledgeRoot = () => mkdtemp(join(tmpdir(), 'cdt-knowledge-sync-'))

const syncDeps = (outputRoot, knowledgeDir, extras = {}) => ({
  ...fsDeps(),
  outputRoot,
  knowledgeDir,
  collect,
  ...extras,
})

const persist = async (record, outputRoot) => {
  await syncClosedRecord({ record, outputRoot }, fsDeps())
  return record
}

const rawNames = async (knowledgeDir, issueKey, closureRevision) => {
  const dir = join(knowledgeDir, 'raw', SOURCE, issueKey, closureRevision)
  return existsSync(dir) ? readdir(dir) : []
}

const articleFiles = async (knowledgeDir) => {
  const dir = join(knowledgeDir, 'operational')
  if (!existsSync(dir)) return []
  return (await readdir(dir)).filter((name) => name.endsWith('.md'))
}

describe('syncKnowledge', () => {
  it('collects valid JSON and markdown then compiles a ready record to draft', async () => {
    const outputRoot = await tempRoot()
    const knowledgeDir = await knowledgeRoot()
    const record = await persist(buildClosedDefectRecord(INPUT), outputRoot)
    const result = await syncKnowledge({
      issueKey: record.issueKey,
      closureRevision: record.closureRevision,
    }, syncDeps(outputRoot, knowledgeDir))
    const articles = await articleFiles(knowledgeDir)
    const article = parse(await readFile(join(knowledgeDir, 'operational', articles[0]), 'utf8'))
    expect(result).toEqual({ rawCollected: true, draftCompiled: true, readiness: 'ready' })
    expect(await rawNames(knowledgeDir, record.issueKey, record.closureRevision)).toEqual(
      expect.arrayContaining(['closed_defect_record.json', 'closed-defect.md']),
    )
    expect(articles).toHaveLength(1)
    expect(article.frontmatter.status).toBe('draft')
  })

  it('keeps an incomplete record raw-only', async () => {
    const outputRoot = await tempRoot()
    const knowledgeDir = await knowledgeRoot()
    const compile = async () => {
      throw new Error('compile must not run for incomplete records')
    }
    const record = await persist(buildClosedDefectRecord(emptyBuiltInput()), outputRoot)
    const result = await syncKnowledge({
      issueKey: record.issueKey,
      closureRevision: record.closureRevision,
    }, syncDeps(outputRoot, knowledgeDir, { compile }))
    expect(result).toEqual({
      rawCollected: true,
      draftCompiled: false,
      readiness: 'incomplete',
    })
    expect(await rawNames(knowledgeDir, record.issueKey, record.closureRevision)).toEqual(
      expect.arrayContaining(['closed_defect_record.json', 'closed-defect.md']),
    )
    expect(await articleFiles(knowledgeDir)).toEqual([])
  })

  it('never writes reviewed status', async () => {
    const outputRoot = await tempRoot()
    const knowledgeDir = await knowledgeRoot()
    const record = await persist(buildClosedDefectRecord(INPUT), outputRoot)
    const compile = async ({ knowledgeDir: dir, record: closed }) => {
      const articleDir = join(dir, 'operational')
      await mkdir(articleDir, { recursive: true })
      const articlePath = join(articleDir, `${closed.issueKey}.md`)
      await writeFile(articlePath, [
        '---',
        `title: Closed defect ${closed.issueKey}`,
        'type: operational',
        'status: reviewed',
        '---',
        '',
        `# ${closed.issueKey}`,
        '',
      ].join('\n'))
      return { articlePath, compiled: true }
    }
    const result = await syncKnowledge({
      issueKey: record.issueKey,
      closureRevision: record.closureRevision,
    }, syncDeps(outputRoot, knowledgeDir, { compile }))
    const text = await readFile(join(knowledgeDir, 'operational', `${record.issueKey}.md`), 'utf8')
    expect(result.draftCompiled).toBe(true)
    expect(parse(text).frontmatter.status).toBe('draft')
    expect(text).not.toMatch(/^status:\s*reviewed\b/m)
  })

  it('collects two closures of the same issue into distinct raw destinations', async () => {
    const outputRoot = await tempRoot()
    const knowledgeDir = await knowledgeRoot()
    const first = await persist(firstRecord(), outputRoot)
    const second = await persist(secondRecord(), outputRoot)
    const deps = syncDeps(outputRoot, knowledgeDir)
    await syncKnowledge({ issueKey: first.issueKey, closureRevision: first.closureRevision }, deps)
    await syncKnowledge({ issueKey: first.issueKey, closureRevision: first.closureRevision }, deps)
    await syncKnowledge({ issueKey: second.issueKey, closureRevision: second.closureRevision }, deps)
    const issueRaw = join(knowledgeDir, 'raw', SOURCE, first.issueKey)
    const firstJson = join(issueRaw, first.closureRevision, 'closed_defect_record.json')
    const secondJson = join(issueRaw, second.closureRevision, 'closed_defect_record.json')
    expect(existsSync(firstJson)).toBe(true)
    expect(existsSync(secondJson)).toBe(true)
    expect(JSON.parse(await readFile(firstJson, 'utf8')).closureRevision).toBe(first.closureRevision)
    expect(JSON.parse(await readFile(secondJson, 'utf8')).closureRevision).toBe(second.closureRevision)
    expect(await readdir(issueRaw)).toEqual([first.closureRevision, second.closureRevision].sort())
  })
})
