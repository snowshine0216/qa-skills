// guardrails.mjs — per-phase guardrail specs for the qa-plan-orchestrator adapter.
//
// Each guardrail has { id, check: async (ctx) => { ok, failure? } }.
// ctx includes: { runDir, featureId, expectedDir? }
// Grouped by logical phaseId.

import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { findLatestDraft } from '../perPhase/shared/readArtifact.mjs'
import { computeCoverageMatch } from './coverageMatch.mjs'

async function readPhase6Draft(runDir) {
  const draft = await findLatestDraft(runDir, 'phase6')
  if (!draft) return null
  return readFile(draft.path, 'utf8').catch(() => null)
}

async function readLabelMap(expectedDir) {
  if (!expectedDir) return {}
  try {
    const raw = await readFile(join(expectedDir, 'label_map.json'), 'utf8')
    const parsed = JSON.parse(raw)
    return typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

async function readGoldenPlan(expectedDir) {
  if (!expectedDir) return null
  const candidates = [
    join(expectedDir, 'golden_qa_plan.md'),
    join(expectedDir, 'qa_plan_final.md'),
  ]
  for (const p of candidates) {
    const content = await readFile(p, 'utf8').catch(() => null)
    if (content) return content
  }
  return null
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
        const tableRe = /^\|([^|]+)\|[^|]*\bDefect\b[^|]*/gim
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
    {
      id: 'coverage_match_top',
      check: async ({ runDir, expectedDir }) => {
        const [generated, golden, labelMap] = await Promise.all([
          readPhase6Draft(runDir),
          readGoldenPlan(expectedDir),
          readLabelMap(expectedDir),
        ])
        if (!generated) return { ok: false, failure: 'phase6 draft not found' }
        if (!golden) return { ok: true } // no golden available — skip check
        const { validators } = computeCoverageMatch({ goldenPlan: golden, generatedPlan: generated, labelMap })
        const v = validators.find(({ id }) => id === 'coverage_match_top')
        return v.ok ? { ok: true } : { ok: false, failure: v.failure }
      },
    },
    {
      id: 'coverage_match_sub',
      check: async ({ runDir, expectedDir }) => {
        const [generated, golden, labelMap] = await Promise.all([
          readPhase6Draft(runDir),
          readGoldenPlan(expectedDir),
          readLabelMap(expectedDir),
        ])
        if (!generated) return { ok: false, failure: 'phase6 draft not found' }
        if (!golden) return { ok: true } // no golden available — skip check
        const { validators } = computeCoverageMatch({ goldenPlan: golden, generatedPlan: generated, labelMap })
        const v = validators.find(({ id }) => id === 'coverage_match_sub')
        return v.ok ? { ok: true } : { ok: false, failure: v.failure }
      },
    },
  ],
}
