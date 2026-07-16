// Stale-cache gate measurement (I1, adversarial review; spec §9's "stale
// files exposed after force refresh: zero"). This gate used to be a
// hardcoded `{ok:true, value:0}` stub in evaluateGates.mjs -- it never
// actually re-derived from what the ranker/manifest code did. This module
// makes it a REAL measurement: it exercises the production
// generation-scoped-manifest / force-refresh path (scripts/lib/sibling/
// retrieve.mjs's runSiblingRetrieval, the exact entry point Phase 1 calls)
// twice, for the SAME profile hash, under a real temp "repo root" -- once as
// a normal fetch, once under FQPO_FORCE_SIBLING_FETCH=1 -- and asserts the
// resulting `_fetch.json`'s selected-artifact paths ALL resolve under the
// newest generation directory and NONE reference the prior one.
//
// No network: `deps` is a fake Confluence read client (search/export/list/
// download), matching the convention already used by
// scripts/test/runPhase.siblingRetrieval.test.mjs. Deterministic, no LLM.
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runSiblingRetrieval } from '../../scripts/lib/sibling/retrieve.mjs'
import { convertXMindToMarkdown } from '../../scripts/lib/sibling/xmindConvert.mjs'

const FEATURE_ID = 'STALE-CACHE-PROBE'

// A profile/candidate pair already proven (scripts/test/runPhase.siblingRetrieval.test.mjs)
// to clear both stage1 (>=12) and stage2 (>=16) eligibility thresholds, so
// the probe reliably selects exactly one page on both fetches.
const PROBE_TASK = {
  feature_id: FEATURE_ID,
  feature_summary: 'Ability to display the objects information in Library Report object browser.',
  jira_labels: ['Library_Report'],
}
const PROBE_CANDIDATE = {
  id: 'stale-cache-p1',
  title: 'BCIN-7819: Object Browser Display Meta Information',
  excerpt: 'Ability to display objects information in Library Report object browser.',
}

function probeDeps() {
  return {
    searchPages: async ({ start = 0 }) => ({ rows: start === 0 ? [PROBE_CANDIDATE] : [], nextStart: null }),
    listChildren: async () => ({ rows: [], nextStart: null }),
    exportPageMarkdown: async ({ pageId, outputPath }) => {
      await writeFile(
        outputPath,
        `# Page ${pageId}\n\nAbility to display objects information in Library Report object browser.\n`,
        'utf8',
      )
      return { pageId, title: `Page ${pageId}`, outputPath, sha256: 'unused' }
    },
    listAttachments: async () => ({ rows: [], nextStart: null }),
    downloadAttachment: async () => {
      throw new Error('stale-cache probe fixture never lists attachments')
    },
    convertXMindToMarkdown,
  }
}

function failedGate(value, note) {
  return { ok: false, value, threshold: 0, unit: 'cases', note }
}

// Runs the real production force-refresh path twice against a scratch temp
// dir and returns the measured gate row: value = count of published
// artifacts whose recorded path does not resolve under the SECOND
// (force-refreshed) generation directory.
export async function measureStaleCacheGate() {
  const repoRoot = mkdtempSync(join(tmpdir(), 'sibling-stale-cache-gate-'))
  try {
    const runDir = join(repoRoot, 'output', 'qa-plan-orchestrator', FEATURE_ID)
    await mkdir(join(runDir, 'context'), { recursive: true })
    const deps = probeDeps()

    const first = await runSiblingRetrieval({
      featureId: FEATURE_ID, runDir, task: PROBE_TASK, jiraIssueText: '', relatedIssuesText: '', deps, repoRoot, env: {},
    })
    if (first.manifest.selected.length === 0 || first.manifest.usable_artifact_count === 0) {
      return failedGate(-1, 'stale-cache probe fixture selected nothing on the first fetch; gate could not run')
    }
    const gen1Path = first.manifest.generation_path

    const second = await runSiblingRetrieval({
      featureId: FEATURE_ID, runDir, task: PROBE_TASK, jiraIssueText: '', relatedIssuesText: '', deps, repoRoot,
      env: { FQPO_FORCE_SIBLING_FETCH: '1' },
    })
    const gen2Path = second.manifest.generation_path
    if (!gen2Path || gen2Path === gen1Path) {
      return failedGate(-1, 'force refresh reused the prior generation directory instead of minting a new one')
    }

    const manifestPath = join(runDir, 'context', `sibling_plans_${FEATURE_ID}`, '_fetch.json')
    const published = JSON.parse(readFileSync(manifestPath, 'utf8'))
    const staleArtifacts = published.artifacts.filter((a) => !a.path.startsWith(`${gen2Path}/`))

    return { ok: staleArtifacts.length === 0, value: staleArtifacts.length, threshold: 0, unit: 'cases' }
  } finally {
    rmSync(repoRoot, { recursive: true, force: true })
  }
}
