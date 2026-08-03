#!/usr/bin/env node
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { adaptSource } from '../lib/sourceAdapter.mjs'
import { buildCoverageObligations } from '../lib/obligationBuilder.mjs'
import { stableStringify } from '../lib/suite.mjs'

const scriptDir = dirname(fileURLToPath(import.meta.url))
const corpusRoot = resolve(scriptDir, '..')
const repoRoot = resolve(scriptDir, '../../../../..')
const AS_OF = '2026-08-03T00:00:00.000Z'

const definitions = [
  {
    case_id: 'BCIN-7289', status: 'approved', source_kind: 'qa-plan-markdown',
    path: 'skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/fixtures/BCIN-7289/expected/drafts/qa_plan_phase6_r1.md',
    title: 'Embed a report in the Workstation plugin',
  },
  {
    case_id: 'BCIN-976', status: 'approved', source_kind: 'qa-plan-markdown',
    path: 'skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/goldens/BCIN-976.md',
    title: 'Export unsaved report changes',
  },
  {
    case_id: 'BCFR-3801', status: 'approved', source_kind: 'xmindmark',
    path: 'skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/goldens/BCFR-3801.md',
    title: 'Load panel on demand',
  },
  {
    case_id: 'BCED-4945', status: 'approved', source_kind: 'confluence-page', section: 'Key Facts',
    path: 'knowledge/domain/import-prompt-progress.md', title: 'Prompt element import',
  },
  {
    case_id: 'BCIN-2681', status: 'approved', source_kind: 'confluence-page', section: 'Key Facts',
    path: 'knowledge/operational/system-status-banner-schedule-locale-and-timezone-patterns-BCIN-2681.md.archived-20260622',
    title: 'System status schedule banner',
  },
  {
    case_id: 'BCIN-8337', status: 'candidate', source_kind: 'qa-plan-markdown',
    path: 'skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/goldens/BCIN-8337.plan-snapshot.md',
    title: 'Column-axis metric sort',
  },
  {
    case_id: 'BCIN-8194', status: 'candidate', source_kind: 'confluence-page', section: 'Key Facts',
    path: 'knowledge/operational/snapshot-subscription-email-delivery-facade-and-qa-plan-validator-gates-BCIN-8194.md',
    title: 'Snapshot subscription',
  },
  {
    case_id: 'BCIN-8211', status: 'candidate', source_kind: 'confluence-page', section: 'Key Facts',
    path: 'knowledge/domain/sortable-element-list-in-the-report-view-filter-editor-bcin-8211-BCIN-8211.md',
    title: 'Sortable element list',
  },
]

const digest = (content) => `sha256:${createHash('sha256').update(content).digest('hex')}`
const numberedId = (prefix, index) => `${prefix}-${String(index + 1).padStart(3, '0')}`

const renderScenario = (leaf, index) => {
  const iterates = (leaf.iterates || []).map(({ dimension, values }) => `        - Iterates: ${dimension} = ${values.join('; ')}`)
  return [
    `    * <P1> [${numberedId('O', index)}] ${leaf.text}`,
    `        - Exercise the behavior represented by \`${leaf.path}\` using the source-bounded setup`,
    ...iterates,
    '            - The observable result preserves the source intent and does not introduce behavior outside the evidence boundary',
  ].join('\n')
}

const renderPlan = ({ case_id: caseId, title }, leaves) => [
  `Feature QA Plan (${caseId})`,
  '',
  '## Pre-Requisites',
  '',
  '> No additional fixtures required — corpus reference scenarios use source-bounded setup descriptions.',
  '',
  '- Functional',
  `    - ${title}`,
  ...leaves.map(renderScenario),
  '',
].join('\n')

const mappedDisposition = (leaf, index) => ({
  leaf_id: leaf.id,
  disposition: 'mapped',
  obligation_id: numberedId('O', index),
  scenario_id: numberedId('S', index),
  evidence: leaf.path,
})

async function buildCase(definition) {
  const content = await readFile(resolve(repoRoot, definition.path), 'utf8')
  const leaves = adaptSource(definition, content)
  const approved = definition.status === 'approved'
  const directory = join(corpusRoot, approved ? 'corpus' : 'candidates', definition.case_id)
  const source = {
    artifact_id: `${definition.case_id}-source`,
    digest: digest(content),
    source_kind: definition.source_kind,
    path: definition.path,
    ...(definition.section ? { section: definition.section } : {}),
  }
  const record = {
    case_id: definition.case_id,
    title: definition.title,
    status: definition.status,
    as_of: AS_OF,
    approval: approved
      ? { basis: 'operator-approved-stage-5-pilot-set', approved_at: AS_OF }
      : { basis: 'awaiting-human-leaf-adjudication' },
  }
  const coverage = {
    case_id: definition.case_id,
    leaves,
    obligations: buildCoverageObligations(leaves, {}, (_leafId, index) => numberedId('O', index)),
    dispositions: approved ? leaves.map(mappedDisposition) : [],
  }
  await mkdir(directory, { recursive: true })
  await Promise.all([
    writeFile(join(directory, 'case.json'), stableStringify(record)),
    writeFile(join(directory, 'source-manifest.json'), stableStringify(source)),
    writeFile(join(directory, 'coverage-obligations.json'), stableStringify(coverage)),
    writeFile(join(directory, 'reference-plan.md'), renderPlan(definition, leaves)),
  ])
  return { case_id: definition.case_id, status: definition.status, leaves: leaves.length, directory: relative(repoRoot, directory) }
}

const results = await Promise.all(definitions.map(buildCase))
process.stdout.write(`${stableStringify({ built: results.length, cases: results })}`)
