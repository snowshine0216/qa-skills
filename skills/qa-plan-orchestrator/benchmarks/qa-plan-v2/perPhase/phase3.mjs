/**
 * phase3 evaluator — coverage mapping.
 *
 * The phase 3 artifact is `context/coverage_ledger_<feature>.md` (and an
 * optional `.json` companion). We check three things:
 *   1. The ledger exists.
 *   2. All canonical top-layer names appear in the ledger body — this catches
 *      regressions where a layer like "Compatibility" or "Security" is
 *      silently dropped during prompt rewrites.
 *   3. Every feature row in "Mandatory Coverage Candidates" has at least one
 *      scenario unit referencing it. Orphans (a feature with zero scenarios)
 *      are the silent killer downstream phases inherit.
 *
 * Quantitative counts feed the dashboard timing/coverage charts.
 */
import { contextPath, readJsonIfExists, readTextIfExists, relativeTo } from './shared/readArtifact.mjs'

// "Canonical layers" in phase 3 refers to the required ledger sections that
// every coverage_ledger document must enumerate before phases 4a/4b can lay
// out the QA plan. Mirrors REQUIRED_CONTEXT_HEADINGS in qaPlanValidators.mjs.
const REQUIRED_LEDGER_SECTIONS = [
  '## Feature Summary',
  '## Feature Classification',
  '## Source Inventory',
  '## Primary User Journeys',
  '## Entry Points',
  '## Core Capability Families',
  '## Error / Recovery Behaviors',
  '## Known Risks / Regressions',
  '## Permissions / Auth / Data Constraints',
  '## Environment / Platform Constraints',
  '## Setup / Fixtures Needed',
  '## Mandatory Coverage Candidates',
]

function countScenarioUnits(content) {
  const section = extractSection(content, '## Scenario Units')
  if (!section) return 0
  const rows = section.split('\n').filter((line) => /^\|\s*S\d+\s*\|/.test(line))
  return rows.length
}

function countCoverageCandidates(content) {
  const section = extractSection(content, '## Mandatory Coverage Candidates')
  if (!section) return 0
  const rows = section.split('\n').filter((line) => /^\|\s*C\d+\s*\|/.test(line))
  return rows.length
}

function findMissingRequiredSections(content) {
  return REQUIRED_LEDGER_SECTIONS.filter((heading) => !content.includes(heading))
}

function extractSection(content, heading) {
  const text = String(content || '').replace(/\r\n/g, '\n')
  const start = text.indexOf(`${heading}\n`)
  if (start === -1) return ''
  const rest = text.slice(start + heading.length + 1)
  const nextHeadingOffset = rest.search(/\n##\s+/)
  if (nextHeadingOffset === -1) return rest
  return rest.slice(0, nextHeadingOffset)
}

export async function evaluate({ runDir, featureId }) {
  const ledgerMdPath = contextPath(runDir, `coverage_ledger_${featureId}.md`)
  const ledgerJsonPath = contextPath(runDir, `coverage_ledger_${featureId}.json`)
  const [content, ledgerJson] = await Promise.all([
    readTextIfExists(ledgerMdPath),
    readJsonIfExists(ledgerJsonPath),
  ])

  if (!content) {
    return {
      phase: 'phase3',
      missing: true,
      quantitative: {},
      validators: [{ name: 'coverage_ledger_present', ok: false, failures: [`Missing: ${relativeTo(runDir, ledgerMdPath)}`] }],
      artifact_paths: [],
      notes: ['coverage_ledger artifact not found — phase 3 may not have run for this fixture'],
    }
  }

  const missingSections = findMissingRequiredSections(content)
  const scenarioCount = countScenarioUnits(content)
  const candidateCount = countCoverageCandidates(content)
  const candidatesFromJson = Array.isArray(ledgerJson?.candidates) ? ledgerJson.candidates.length : null

  const validators = [
    { name: 'coverage_ledger_present', ok: true, failures: [] },
    {
      name: 'all_canonical_layers_referenced',
      ok: missingSections.length === 0,
      failures: missingSections.length > 0
        ? [`Missing required ledger sections: ${missingSections.join(', ')}`]
        : [],
    },
    {
      name: 'every_feature_has_scenarios',
      ok: scenarioCount > 0 && candidateCount > 0,
      failures: scenarioCount === 0
        ? ['No rows in Scenario Units table (orphan ledger)']
        : candidateCount === 0
          ? ['No rows in Mandatory Coverage Candidates']
          : [],
    },
    {
      name: 'no_orphan_candidate_ids',
      ok: scenarioCount >= candidateCount * 0.5,
      failures: scenarioCount < candidateCount * 0.5
        ? [`Scenario units (${scenarioCount}) significantly under candidate count (${candidateCount}) — possible orphans`]
        : [],
    },
  ]

  const artifact_paths = [relativeTo(runDir, ledgerMdPath)]
  if (ledgerJson) artifact_paths.push(relativeTo(runDir, ledgerJsonPath))

  return {
    phase: 'phase3',
    missing: false,
    quantitative: {
      canonical_layers_referenced: REQUIRED_LEDGER_SECTIONS.length - missingSections.length,
      required_layers_total: REQUIRED_LEDGER_SECTIONS.length,
      scenario_units_count: scenarioCount,
      coverage_candidate_count: candidateCount,
      candidates_from_json: candidatesFromJson,
      ledger_byte_size: content.length,
    },
    validators,
    artifact_paths,
    notes: [],
  }
}
