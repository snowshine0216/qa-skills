// guardrails.mjs — per-stage guardrail specs for the qa-plan-orchestrator adapter.
//
// Each guardrail has { id, check: async ({ runDir, featureId }) => { ok, failure? } }.
// Grouped by stageId.

import { readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import {
  validateE2EMinimum,
  validateExecutableSteps,
  validateFinalLayering,
  validateXMindMarkHierarchy,
} from '../../../scripts/lib/qaPlanValidators.mjs'
import { findLatestDraft } from '../perPhase/shared/readArtifact.mjs'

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

async function readPhase6Draft(runDir) {
  const draft = await findLatestDraft(runDir, 'phase6')
  if (!draft) return null
  return readFile(draft.path, 'utf8').catch(() => null)
}

function validatorCheck(id, fn) {
  return {
    id,
    check: async ({ runDir }) => {
      const content = await readPhase6Draft(runDir)
      if (!content) return { ok: false, failure: 'phase6 draft not found' }
      const result = fn(content)
      return result.ok ? { ok: true } : { ok: false, failure: result.failures?.join('; ') || `${id} failed` }
    },
  }
}

export const GUARDRAILS = {
  phase_3_coverage_mapping: [
    {
      id: 'ledger_exists',
      check: async ({ runDir, featureId }) => {
        try {
          await stat(join(runDir, 'context', `coverage_ledger_${featureId}.md`))
          return { ok: true }
        } catch {
          return { ok: false, failure: `coverage_ledger_${featureId}.md not found in context/` }
        }
      },
    },
    {
      id: 'all_sections_present',
      check: async ({ runDir, featureId }) => {
        const path = join(runDir, 'context', `coverage_ledger_${featureId}.md`)
        let content
        try { content = await readFile(path, 'utf8') }
        catch { return { ok: false, failure: `coverage_ledger_${featureId}.md not found` } }
        const missing = REQUIRED_LEDGER_SECTIONS.filter((s) => !content.includes(s))
        return missing.length === 0
          ? { ok: true }
          : { ok: false, failure: `missing sections: ${missing.join(', ')}` }
      },
    },
  ],
  phase_6_quality_refactor: [
    validatorCheck('xmind_hierarchy', validateXMindMarkHierarchy),
    validatorCheck('executable_steps', validateExecutableSteps),
    {
      id: 'final_layering',
      check: async ({ runDir, featureId }) => {
        const content = await readPhase6Draft(runDir)
        if (!content) return { ok: false, failure: 'phase6 draft not found' }
        let coverageLedger = null
        try {
          const raw = await readFile(join(runDir, 'context', `coverage_ledger_${featureId}.json`), 'utf8')
          coverageLedger = JSON.parse(raw)
        } catch { /* no ledger json — validator runs without it */ }
        const result = validateFinalLayering(content, { minScenariosPerCanonical: 2, coverageLedger })
        return result.ok ? { ok: true } : { ok: false, failure: result.failures?.join('; ') || 'final_layering failed' }
      },
    },
    {
      id: 'e2e_minimum',
      check: async ({ runDir }) => {
        const content = await readPhase6Draft(runDir)
        if (!content) return { ok: false, failure: 'phase6 draft not found' }
        let task = {}
        try {
          const raw = await readFile(join(runDir, 'task.json'), 'utf8')
          task = JSON.parse(raw)
        } catch { /* task.json absent — default to user_facing */ }
        const fc = String(task.feature_classification || '').toLowerCase() === 'non_user_facing'
          ? 'non_user_facing' : 'user_facing'
        const result = validateE2EMinimum(content, { featureClassification: fc })
        return result.ok ? { ok: true } : { ok: false, failure: result.failures?.join('; ') || 'e2e_minimum failed' }
      },
    },
  ],
}
