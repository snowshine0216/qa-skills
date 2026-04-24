// guardrails.mjs — per-phase guardrail specs for the qa-plan-orchestrator adapter.
//
// Each guardrail has { id, check: async (ctx) => { ok, failure? } }.
// ctx includes: { runDir, featureId, expectedDir? }
// Grouped by logical phaseId.

import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import {
  validateE2EMinimum,
  validateExecutableSteps,
  validateFinalLayering,
  validateXMindMarkHierarchy,
} from '../../../scripts/lib/qaPlanValidators.mjs'
import { findLatestDraft } from '../perPhase/shared/readArtifact.mjs'
import { computeCoverageMatch } from './coverageMatch.mjs'

async function readPhase6Draft(runDir) {
  const draft = await findLatestDraft(runDir, 'phase6')
  if (!draft) return null
  return readFile(draft.path, 'utf8').catch(() => null)
}

async function readGoldenPlan(expectedDir) {
  if (!expectedDir) return null
  const candidates = [
    join(expectedDir, 'drafts', 'qa_plan_phase6_r1.md'),
    join(expectedDir, 'qa_plan_final.md'),
  ]
  for (const p of candidates) {
    const content = await readFile(p, 'utf8').catch(() => null)
    if (content) return content
  }
  return null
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
  phase3: [
    {
      id: 'no_defect_issues_in_context',
      check: async ({ runDir, featureId }) => {
        const path = join(runDir, 'context', `jira_related_issues_${featureId}.md`)
        let content
        try { content = await readFile(path, 'utf8') }
        catch { return { ok: true } } // file absent → no defects in context

        const defects = []

        // Match markdown-table rows: | ISSUE-KEY | ... Defect ... |
        const tableRe = /^\|([^|]+)\|[^|]*Defect[^|]*/gim
        for (const m of content.matchAll(tableRe)) {
          const key = m[1].trim()
          if (/^[A-Z]+-\d+$/.test(key)) defects.push(key)
        }

        // Match bullet/YAML-style blocks with `issuetype: Defect`
        const lines = content.split('\n')
        for (let i = 0; i < lines.length; i++) {
          if (/issuetype:\s*Defect\b/i.test(lines[i])) {
            for (let j = i - 1; j >= Math.max(0, i - 5); j--) {
              const km = lines[j].match(/([A-Z]+-\d+)/)
              if (km) { defects.push(km[1]); break }
            }
          }
        }

        const unique = [...new Set(defects)]
        if (unique.length === 0) return { ok: true }
        return { ok: false, failure: `defect issues found in context: ${unique.join(', ')}` }
      },
    },
  ],

  phase6: [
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
    {
      id: 'coverage_match_top',
      check: async ({ runDir, expectedDir }) => {
        const [generated, golden] = await Promise.all([
          readPhase6Draft(runDir),
          readGoldenPlan(expectedDir),
        ])
        if (!generated) return { ok: false, failure: 'phase6 draft not found' }
        if (!golden) return { ok: true } // no golden available — skip check
        const { validators } = computeCoverageMatch({ goldenPlan: golden, generatedPlan: generated })
        const v = validators.find(({ id }) => id === 'coverage_match_top')
        return v.ok ? { ok: true } : { ok: false, failure: v.failure }
      },
    },
    {
      id: 'coverage_match_sub',
      check: async ({ runDir, expectedDir }) => {
        const [generated, golden] = await Promise.all([
          readPhase6Draft(runDir),
          readGoldenPlan(expectedDir),
        ])
        if (!generated) return { ok: false, failure: 'phase6 draft not found' }
        if (!golden) return { ok: true } // no golden available — skip check
        const { validators } = computeCoverageMatch({ goldenPlan: golden, generatedPlan: generated })
        const v = validators.find(({ id }) => id === 'coverage_match_sub')
        return v.ok ? { ok: true } : { ok: false, failure: v.failure }
      },
    },
  ],
}
