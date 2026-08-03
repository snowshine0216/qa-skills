// Phase-1 sibling wiring (spec §3/§4, plan Task 15): backfillAndRetrieveSiblings
// replaces the legacy deriveSiblingMatchTerms + fetchSiblingPlans block inside
// spawnPhase1Agents. spawnPhase1Agents itself spawns agents and is not
// independently unit-testable, so this exercises the extracted helper
// directly — the exact seam spawnPhase1Agents calls into.
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, rmSync, existsSync, readFileSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseXMindMarkToXMindFile } from '@markxmind/markxmind-core'
import { backfillAndRetrieveSiblings } from '../../lib/spawn/siblingBackfill.mjs'
import { convertXMindToMarkdown } from '../../lib/sibling/xmindConvert.mjs'

const tempDirs = []

function makeTempDir() {
  const dir = mkdtempSync(join(tmpdir(), 'runphase-sibling-test-'))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop(), { recursive: true, force: true })
  }
})

const BCIN_8171_JIRA_ISSUE = `# Jira Issue: BCIN-8171

## Core Fields

| Field | Value |
| --- | --- |
| Key | BCIN-8171 |
| Summary | Ability to display the objects information in Library Report object browser. |
| Components | None |
| Labels | Committed, InternalUXReviewed_PendoEmbeddingReviewed, Library_Report, Library_and_Dashboards, WorkstationWeb |
`

function pertinentCandidateRow() {
  return {
    id: 'p1',
    title: 'BCIN-7819: Object Browser Display Meta Information',
    excerpt: 'Ability to display objects information in Library Report object browser.',
  }
}

async function validXmindBytes() {
  const arrayBuffer = await parseXMindMarkToXMindFile('Central Topic\n- Topic A\n- Topic B\n')
  return Buffer.from(arrayBuffer)
}

// Real read-client-shaped fake deps (matches scripts/test/sibling/retrieve.test.mjs
// convention): search returns a fixture catalog row, exportPageMarkdown/
// downloadAttachment write real bytes to the real temp generation dir, and
// convertXMindToMarkdown is the REAL implementation (passthrough), so the
// worker/markxmind conversion path is genuinely exercised, not mocked.
function makeDeps({ searchRows = [], xmindBytesByAttachmentId = {} } = {}) {
  return {
    searchPages: async ({ start = 0 }) => ({ rows: start === 0 ? searchRows : [], nextStart: null }),
    listChildren: async () => ({ rows: [], nextStart: null }),
    exportPageMarkdown: async ({ pageId, outputPath }) => {
      await writeFile(outputPath, `# Page ${pageId}\n\nAbility to display objects information in Library Report object browser.\n`, 'utf8')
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

async function setupRunDir(featureId) {
  const repoRoot = makeTempDir()
  const runDir = join(repoRoot, 'output', 'qa-plan-orchestrator', featureId)
  await mkdir(join(runDir, 'context'), { recursive: true })
  return { repoRoot, runDir }
}

describe('backfillAndRetrieveSiblings (Phase 1 wiring — spec §3/§4, plan Task 15)', () => {
  it('BCIN-8171 shape: backfills feature_summary/jira_labels/sibling_retrieval_metadata into task.json and publishes a generation-scoped v2 manifest', async () => {
    const { runDir } = await setupRunDir('BCIN-8171')
    await writeFile(join(runDir, 'context', 'jira_issue_BCIN-8171.md'), BCIN_8171_JIRA_ISSUE, 'utf8')

    const taskPath = join(runDir, 'task.json')
    const freshState = { taskPath, task: { feature_id: 'BCIN-8171', feature_summary: null } }

    const goodXmind = await validXmindBytes()
    const deps = makeDeps({ searchRows: [pertinentCandidateRow()], xmindBytesByAttachmentId: { att1: goodXmind } })

    const { updatedTask, manifest } = await backfillAndRetrieveSiblings('BCIN-8171', runDir, freshState, { FQPO_ENABLE_SIBLING_PLANS: '1' }, deps)

    // --- task.json backfilled durably, via the atomic writer, BEFORE retrieval ---
    expect(existsSync(taskPath)).toBe(true)
    const onDiskTask = JSON.parse(readFileSync(taskPath, 'utf8'))
    expect(onDiskTask.feature_summary).toBe(
      'Ability to display the objects information in Library Report object browser.',
    )
    expect(onDiskTask.jira_labels).toEqual([
      'Committed',
      'InternalUXReviewed_PendoEmbeddingReviewed',
      'Library_Report',
      'Library_and_Dashboards',
      'WorkstationWeb',
    ])
    expect(onDiskTask.sibling_retrieval_metadata.schema_version).toBe(1)
    expect(onDiskTask.sibling_retrieval_metadata.fields.feature_summary.origin).toBe('jira-artifact')
    expect(updatedTask.feature_summary).toBe(onDiskTask.feature_summary)

    // --- generation-scoped manifest, schema_version 2, NOT the flat v1 shape ---
    const manifestPath = join(runDir, 'context', 'sibling_plans_BCIN-8171', '_fetch.json')
    expect(existsSync(manifestPath)).toBe(true)
    const onDiskManifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    expect(onDiskManifest.schema_version).toBe(2)
    expect(onDiskManifest.generation_id).toBeTruthy()
    // generation_path is repo-root-relative (retrieve.mjs's toRepoRelative);
    // this test's runDir lives outside the real repo root, so only assert
    // the generation-scoped suffix shape, not the leading prefix.
    expect(onDiskManifest.generation_path).toMatch(/context\/sibling_plans_BCIN-8171\/generations\/[0-9a-f]{64}\/[0-9a-f-]+$/)
    expect('filter' in onDiskManifest).toBe(false) // legacy v1 field must be gone
    expect(manifest.schema_version).toBe(2)
    expect(manifest.outcome).toBe('used')
    expect(manifest.selected.length).toBeGreaterThan(0)
  })

  it('defaults disabled, writes a reusable schema-v3 manifest, and never touches retrieval dependencies', async () => {
    const { runDir } = await setupRunDir('BCIN-9999')
    const taskPath = join(runDir, 'task.json')
    const freshState = { taskPath, task: { feature_id: 'BCIN-9999', feature_summary: null } }
    const deps = new Proxy({}, { get: () => () => { throw new Error('network/dependency path must not be touched') } })

    const { updatedTask, manifest } = await backfillAndRetrieveSiblings('BCIN-9999', runDir, freshState, {}, deps)

    expect(updatedTask.feature_summary).toBeNull()
    expect(manifest.outcome).toBe('disabled')
    expect(manifest.schema_version).toBe(3)
    expect(manifest.mode_source).toBe('default')
    expect(manifest.selected).toEqual([])
    expect(manifest.artifacts).toEqual([])

    const second = await backfillAndRetrieveSiblings('BCIN-9999', runDir, { taskPath, task: updatedTask }, {}, deps)
    expect(second.manifest.created_at).toBe(manifest.created_at)
  })

  it('reruns preserve operator-set task.json values instead of overwriting from the artifact', async () => {
    const { runDir } = await setupRunDir('BCIN-8171')
    await writeFile(join(runDir, 'context', 'jira_issue_BCIN-8171.md'), BCIN_8171_JIRA_ISSUE, 'utf8')

    const taskPath = join(runDir, 'task.json')
    const freshState = {
      taskPath,
      task: {
        feature_id: 'BCIN-8171',
        feature_summary: 'Operator-authored summary',
        sibling_retrieval_metadata: {
          schema_version: 1,
          fields: {
            feature_summary: {
              value: 'Operator-authored summary',
              origin: 'operator',
              source: 'task.json',
              source_sha256: 'deadbeef',
            },
          },
        },
      },
    }
    const deps = makeDeps({})

    const { updatedTask } = await backfillAndRetrieveSiblings('BCIN-8171', runDir, freshState, {}, deps)

    expect(updatedTask.feature_summary).toBe('Operator-authored summary')
    expect(updatedTask.sibling_retrieval_metadata.fields.feature_summary.origin).toBe('operator')
  })
})
