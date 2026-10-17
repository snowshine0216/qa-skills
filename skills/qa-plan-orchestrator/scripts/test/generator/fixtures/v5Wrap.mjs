import { afterEach, describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import {
  existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { OrchestratorSpawnSignal } from "../../../lib/spawnAgents.mjs"
import { runPhaseV5Generate } from "../../../lib/generator/runPhaseV5Generate.mjs"
import { buildOutlineMarkdown } from "../../../lib/outline/outlineMarkdown.mjs"
import { cleanProposal } from "../../outline/fixtures.mjs"
import { lensIds } from "../../../../benchmarks/dynamic-template-v5/test/fixtures.mjs"
import {
  LIBRARY_REPORT_MATRIX,
  pr1655Row,
  traceabilityTable,
} from "../../changeImpact/fixtures/traceabilityTable.mjs"

const dirs = []

const tempDir = () => {
  const dir = mkdtempSync(join(tmpdir(), 'qpo-v5-wrap-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true })
})

const LAYERS = [
  'EndToEnd', 'Core Functional Flows', 'Error Handling / Recovery', 'Regression / Known Risks',
  'Compatibility', 'Security', 'i18n', 'Accessibility', 'Performance / Resilience',
  'Out of Scope / Assumptions', 'Platform', 'Upgrade', 'UI Responsive', 'Pendo',
]

function write(path, text) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, text)
}

function writeJson(path, value) {
  write(path, `${JSON.stringify(value, null, 2)}\n`)
}

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'))
}

function liveBrief(featureId, families) {
  return {
    schema_version: '1.0.0',
    feature_id: featureId,
    source_families: families.map((id) => ({ id, disposition: 'used', source_refs: [`${id}:artifact`] })),
    risks: [{
      id: 'RISK-001', priority: 'P0', statement: 'Delivery integrity risk.',
      source_refs: ['jira:AC2'], surfaces: ['Library'], lens_ids: ['bounded-recovery'],
    }],
    lens_dispositions: lensIds.map((lens_id) => ({
      lens_id, status: 'covered', reason: 'Evidence-backed.', source_refs: ['jira:AC2'],
    })),
  }
}

function livePlan(featureId, templateSha, families) {
  return [
    `Feature QA Plan (${featureId})`,
    `<!-- template_sha256: ${templateSha} -->`,
    '## Pre-Requisites',
    '> No additional fixtures required — existing objects are sufficient.',
    '## Coverage Draft',
    ...LAYERS.flatMap((layer, index) => [
      `- ${layer}`,
      '    - Coverage disposition',
      `        * <P2> ${index === 0 ? 'Snapshot happy path' : `${layer} disposition`}`,
      ...(layer === 'Out of Scope / Assumptions'
        ? ['            - Not an executable scenario: this coverage layer is deferred.']
        : [
          '            - Open the saved Library report and select Snapshot delivery.',
          '                - The subscription editor displays Snapshot as the selected delivery type.',
        ]),
      `            <!-- RISK-001; lens:${lensIds[index % lensIds.length]}; source:jira:AC2 -->`,
    ]),
    '## Coverage Lens Dispositions',
    '| lens_id | status | scenario_or_exclusion | reason | source_refs |',
    '|---|---|---|---|---|',
    ...lensIds.map((id) => `| ${id} | covered | ${id} disposition | evidence-backed | jira:AC2 |`),
    '## Source Traceability Audit',
    '| source_family | disposition | scenario_or_exclusion_refs |',
    '|---|---|---|',
    ...families.map((id) => `| ${id} | used | Snapshot happy path |`),
    '## Journey Synthesis Table',
    '| journey_name | happy_path_chain | interruption_chain | recovery_chain | evidence_source | na_justification |',
    '|---|---|---|---|---|---|',
    '| Snapshot delivery | Snapshot happy path | — | — | jira:AC2 | source-backed N/A |',
  ].join('\n')
}

function listTree(root) {
  const walk = (dir) => readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? walk(path) : [relative(root, path)]
  })
  return walk(root).sort()
}

function productionRunDir(featureId) {
  const workspace = tempDir()
  const runDir = join(workspace, 'output', 'qa-plan-orchestrator', featureId, 'runs', 'r1')
  write(join(runDir, 'context', `jira_issue_${featureId}.md`), 'jira evidence\n')
  write(join(runDir, 'context', `github_diff_${featureId}.md`), 'github evidence\n')
  writeJson(join(runDir, 'task.json'), {
    feature_id: featureId,
    generator: 'simplified',
    requested_source_families: ['jira', 'github'],
    run_key: 'prod-run-key',
    current_phase: 'phase_2_5_coverage_spine',
    seed_confluence_url: null,
    seed_figma_url: null,
    provided_figma_frames_manifest: null,
  })
  writeJson(join(runDir, 'run.json'), { run_key: 'prod-run-key', generator: 'simplified' })
  return { workspace, runDir }
}

async function catchSpawn(fn) {
  try {
    await fn()
    throw new Error('expected OrchestratorSpawnSignal')
  } catch (error) {
    if (!(error instanceof OrchestratorSpawnSignal)) throw error
    return error
  }
}

export { write, writeJson, readJson, liveBrief, livePlan, listTree, productionRunDir, catchSpawn }
