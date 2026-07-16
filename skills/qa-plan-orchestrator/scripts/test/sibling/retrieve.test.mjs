import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, rmSync, existsSync, readFileSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseXMindMarkToXMindFile } from '@markxmind/markxmind-core'
import { runSiblingRetrieval } from '../../lib/sibling/retrieve.mjs'
import { convertXMindToMarkdown } from '../../lib/sibling/xmindConvert.mjs'

const tempDirs = []

function makeTempDir() {
  const dir = mkdtempSync(join(tmpdir(), 'sibling-retrieve-test-'))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop(), { recursive: true, force: true })
  }
})

async function validXmindBytes() {
  const arrayBuffer = await parseXMindMarkToXMindFile('Central Topic\n- Topic A\n- Topic B\n')
  return Buffer.from(arrayBuffer)
}

const BCIN_9101_JIRA_ISSUE = `# Jira Issue: BCIN-9101

## Core Fields

| Field | Value |
| --- | --- |
| Key | BCIN-9101 |
| Summary | Ability to display sortable metadata columns in the Object Browser grid for Library Report. |
| Components | None |
| Labels | Library_Report, ObjectBrowserGrid |
`

function baseTask() {
  return { feature_id: 'BCIN-9101', feature_summary: null }
}

// A single, deliberately generous fixture candidate: its title/excerpt
// overlap heavily with BCIN_9101's phrases/distinctive tokens (object
// browser grid / sortable metadata columns) so it clears both the stage-1
// and stage-2 thresholds without needing to hand-tune scores.
function pertinentCandidateRow() {
  return {
    id: 'p1',
    title: 'BCIN-7301: Object Browser Grid Sortable Metadata Columns',
    excerpt: 'Adds sortable metadata columns to the object browser grid in Library Report.',
  }
}

// Builds a `deps` object shaped exactly like discoverCandidates/hydrateSiblingCandidate
// expect, with real files landing on disk (real temp dir) so hydration's
// own re-hash-from-disk step is exercised like production. `searchRows`
// is returned verbatim on every query (the fake ignores `cql` content,
// matching this repo's existing candidateDiscovery/hydrate test convention).
function makeDeps({ searchRows = [], xmindBytesByAttachmentId = {}, callCounts = {} } = {}) {
  callCounts.searchPages = 0
  callCounts.listChildren = 0
  return {
    searchPages: async ({ start = 0 }) => {
      callCounts.searchPages += 1
      return { rows: start === 0 ? searchRows : [], nextStart: null }
    },
    listChildren: async () => {
      callCounts.listChildren += 1
      return { rows: [], nextStart: null }
    },
    exportPageMarkdown: async ({ pageId, outputPath }) => {
      await writeFile(outputPath, `# Page ${pageId}\n\nObject browser grid with sortable metadata columns.\n`, 'utf8')
      return { pageId, title: `Page ${pageId}`, outputPath, sha256: 'unused' }
    },
    listAttachments: async ({ pageId }) => ({
      rows: Object.keys(xmindBytesByAttachmentId).map((id) => ({
        id,
        title: `${id}.xmind`,
        mediaType: 'application/vnd.xmind.workbook',
        fileSize: xmindBytesByAttachmentId[id].length,
        version: 1,
      })),
      nextStart: null,
    }),
    downloadAttachment: async ({ attachment, outputPath }) => {
      const bytes = xmindBytesByAttachmentId[attachment.id]
      await writeFile(outputPath, bytes)
      return { outputPath, bytes: bytes.length, sha256: 'unused' }
    },
    convertXMindToMarkdown,
  }
}

async function setupRepoRoot() {
  const repoRoot = makeTempDir()
  const runDir = join(repoRoot, 'output', 'qa-plan-orchestrator', 'BCIN-9101')
  await mkdir(runDir, { recursive: true })
  return { repoRoot, runDir }
}

describe('runSiblingRetrieval', () => {
  it('(a) BCIN-8171-shaped task: non-empty selection, generation dir created, digest returned, taskPatch backfills labels', async () => {
    const { repoRoot, runDir } = await setupRepoRoot()
    const goodXmind = await validXmindBytes()
    const callCounts = {}
    const deps = makeDeps({ searchRows: [pertinentCandidateRow()], xmindBytesByAttachmentId: { att1: goodXmind }, callCounts })

    const result = await runSiblingRetrieval({
      featureId: 'BCIN-9101',
      runDir,
      task: baseTask(),
      jiraIssueText: BCIN_9101_JIRA_ISSUE,
      relatedIssuesText: null,
      indexPageId: 'idx1',
      env: {},
      deps,
      repoRoot,
    })

    expect(result.manifest.outcome).toBe('used')
    expect(result.manifest.selected.length).toBeGreaterThan(0)
    expect(result.manifest.selected[0].page_id).toBe('p1')
    expect(result.digest).toMatch(/^[0-9a-f]{64}$/)
    expect(result.taskPatch.jira_labels).toEqual(['Library_Report', 'ObjectBrowserGrid'])

    const generationDirAbs = join(repoRoot, result.manifest.generation_path)
    expect(existsSync(generationDirAbs)).toBe(true)

    const manifestPath = join(runDir, 'context', 'sibling_plans_BCIN-9101', '_fetch.json')
    expect(existsSync(manifestPath)).toBe(true)
    const onDisk = JSON.parse(readFileSync(manifestPath, 'utf8'))
    expect(onDisk.generation_id).toBe(result.manifest.generation_id)

    // A converted XMind artifact was produced and manifested.
    const xmindMd = result.manifest.artifacts.find((a) => a.kind === 'xmind-md')
    expect(xmindMd).toBeDefined()
    expect(xmindMd.status).toBe('usable')
    expect(existsSync(join(repoRoot, xmindMd.path))).toBe(true)
  })

  it('(b) insufficient profile: outcome "empty", deps.searchPages and deps.listChildren are never called', async () => {
    const { repoRoot, runDir } = await setupRepoRoot()
    const callCounts = {}
    const deps = makeDeps({ callCounts })

    const result = await runSiblingRetrieval({
      featureId: 'BCIN-9101',
      runDir,
      task: { feature_id: 'BCIN-9101', feature_summary: '' },
      jiraIssueText: null,
      relatedIssuesText: null,
      indexPageId: 'idx1',
      env: {},
      deps,
      repoRoot,
    })

    expect(result.manifest.outcome).toBe('empty')
    expect(result.manifest.selected).toEqual([])
    expect(result.manifest.failures.some((f) => f.message === 'insufficient retrieval metadata')).toBe(true)
    expect(callCounts.searchPages).toBe(0)
    expect(callCounts.listChildren).toBe(0)
  })

  it('(c) force-refresh builds a 2nd generation whose manifest never lists the 1st generation\'s files', async () => {
    const { repoRoot, runDir } = await setupRepoRoot()
    const goodXmind = await validXmindBytes()

    const runOnce = (env) => {
      const deps = makeDeps({ searchRows: [pertinentCandidateRow()], xmindBytesByAttachmentId: { att1: goodXmind }, callCounts: {} })
      return runSiblingRetrieval({
        featureId: 'BCIN-9101',
        runDir,
        task: baseTask(),
        jiraIssueText: BCIN_9101_JIRA_ISSUE,
        relatedIssuesText: null,
        indexPageId: 'idx1',
        env,
        deps,
        repoRoot,
      })
    }

    const first = await runOnce({})
    expect(first.manifest.outcome).toBe('used')

    const second = await runOnce({ FQPO_FORCE_SIBLING_FETCH: '1' })
    expect(second.manifest.outcome).toBe('used')
    expect(second.manifest.generation_id).not.toBe(first.manifest.generation_id)
    expect(second.manifest.generation_path).not.toBe(first.manifest.generation_path)

    for (const artifact of second.manifest.artifacts) {
      expect(artifact.path.startsWith(second.manifest.generation_path)).toBe(true)
      expect(artifact.path.startsWith(first.manifest.generation_path)).toBe(false)
    }

    // The published pointer now reflects only the second generation.
    const manifestPath = join(runDir, 'context', 'sibling_plans_BCIN-9101', '_fetch.json')
    const onDisk = JSON.parse(readFileSync(manifestPath, 'utf8'))
    expect(onDisk.generation_id).toBe(second.manifest.generation_id)
  })

  it('reuses a matching prior generation on a normal (non-forced) rerun', async () => {
    const { repoRoot, runDir } = await setupRepoRoot()
    const goodXmind = await validXmindBytes()

    const runOnce = () => {
      const deps = makeDeps({ searchRows: [pertinentCandidateRow()], xmindBytesByAttachmentId: { att1: goodXmind }, callCounts: {} })
      return runSiblingRetrieval({
        featureId: 'BCIN-9101',
        runDir,
        task: baseTask(),
        jiraIssueText: BCIN_9101_JIRA_ISSUE,
        relatedIssuesText: null,
        indexPageId: 'idx1',
        env: {},
        deps,
        repoRoot,
      })
    }

    const first = await runOnce()
    const second = await runOnce()
    expect(second.manifest.generation_id).toBe(first.manifest.generation_id)
    expect(second.digest).toBe(first.digest)
  })

  it('(d) an all-generic-overlap candidate set does not fill 5 pages even with a sufficient profile', async () => {
    const { repoRoot, runDir } = await setupRepoRoot()
    const callCounts = {}
    const genericRows = [
      { id: 'g1', title: 'Report Enhancement Update', excerpt: 'General ability improvements for the report feature.' },
      { id: 'g2', title: 'Modern Grid Ability', excerpt: 'Library enhancement for the modern grid.' },
      { id: 'g3', title: 'Library Feature Update', excerpt: 'Report display support enhancements.' },
      { id: 'g4', title: 'Object Display Support', excerpt: 'Ability to support object display in library.' },
      { id: 'g5', title: 'Grid Report Enhancement', excerpt: 'Modern grid ability for report feature support.' },
    ]
    const deps = makeDeps({ searchRows: genericRows, callCounts })

    const result = await runSiblingRetrieval({
      featureId: 'BCIN-9101',
      runDir,
      task: baseTask(),
      jiraIssueText: BCIN_9101_JIRA_ISSUE,
      relatedIssuesText: null,
      indexPageId: 'idx1',
      env: {},
      deps,
      repoRoot,
    })

    // The profile itself is sufficient (phrases/distinctive tokens exist),
    // so discovery DID run...
    expect(callCounts.searchPages).toBeGreaterThan(0)
    // ...but none of the generic-only candidates crossed the eligibility
    // threshold, so the cap of 5 was never filled merely to fill it.
    expect(result.manifest.selected.length).toBeLessThan(5)
    expect(result.manifest.selected).toEqual([])
    expect(result.manifest.outcome).toBe('empty')
  })
})
