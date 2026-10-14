
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { getSourceFamilyArtifactPaths, getApprovedSkillForFamily, getDisallowedToolsForFamily } from '../../lib/promptDrafting/sourceFamilyPolicy.mjs'

export function jiraSpawnHistoryEntry(featureId) {
  return {
    source_family: 'jira',
    approved_skill: getApprovedSkillForFamily('jira'),
    artifact_paths: getSourceFamilyArtifactPaths('jira', featureId),
    status: 'completed',
    disallowed_tools: getDisallowedToolsForFamily('jira'),
  }
}

export async function buildFixture(featureId, taskOverrides, runOverrides = {}) {
  const runDir = mkdtempSync(join(tmpdir(), 'phase1-supporting-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  for (const family of taskOverrides.requested_source_families ?? []) {
    writeFileSync(join(runDir, 'context', `spine_source_candidates_${family}.json`), JSON.stringify({ sources: [], obligations: [] }))
  }
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: featureId, ...taskOverrides }, null, 2))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({ ...runOverrides }, null, 2))
  return runDir
}

export function githubSpawnHistoryEntry(featureId) {
  return {
    source_family: 'github',
    approved_skill: getApprovedSkillForFamily('github'),
    artifact_paths: getSourceFamilyArtifactPaths('github', featureId),
    status: 'completed',
    disallowed_tools: getDisallowedToolsForFamily('github'),
  }
}

export const traceabilityTable = (changeIdCell) => [
  '## GitHub Traceability',
  '',
  '| change_id | source | state | component | changed_condition | shared_consumers | state_transition | boundary | surfaces | regression_oracle |',
  '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  `| ${changeIdCell} | pull_request | merged | subscription editor | — | — | — | — | Library | Assert the editor reopens |`,
  '',
].join('\n')
