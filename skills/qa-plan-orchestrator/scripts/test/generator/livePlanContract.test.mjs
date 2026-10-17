import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { SMALL_BINARY_TIMEOUT_MS } from "../../../../../test-support/childTimeouts.mjs"
import { livePlanContract } from "../../lib/generator/livePlanContract.mjs"
import { renderFindings } from "../../lib/changeImpact/renderFindings.mjs"
import {
  insertAutomationSuggestionsSection,
  renderAutomationSuggestions,
} from "../../lib/automationSuggestions/renderAutomationSuggestions.mjs"

const PLAN_CONTRACT = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../../benchmarks/dynamic-template-v5/lib/planContract.mjs',
)

const MATRIX = [{ token: 'Library-Report', modes: ['authoring', 'consumption'] }]
const recorded = { featureId: 'WRAP-X', requiredFamilies: ['jira'] }

function withSection(section) {
  return [
    'Feature QA Plan (WRAP-X)',
    '## Pre-Requisites',
    section.trim(),
    '## Journey Synthesis Table',
  ].join('\n\n')
}

describe('recorded planContract.mjs', () => {
  it('keeps recorded bytes and does not mention Change-impact findings', () => {
    const current = readFileSync(PLAN_CONTRACT)
    const head = execFileSync('git', ['show', 'HEAD:skills/qa-plan-orchestrator/benchmarks/dynamic-template-v5/lib/planContract.mjs'], { timeout: SMALL_BINARY_TIMEOUT_MS })
    expect(createHash('sha256').update(current).digest('hex')).toBe(createHash('sha256').update(head).digest('hex'))
    expect(current.toString('utf8')).not.toMatch(/Change-impact findings/)
    expect(current.toString('utf8')).not.toMatch(/Automation suggestions/)
  })
})

describe('livePlanContract', () => {
  it('keeps recorded-only gaps and adds missing heading', () => {
    const result = livePlanContract('Feature QA Plan (WRAP-X)\n', recorded, { platformMatrix: MATRIX })
    expect(result.blocking_gaps).toContain('missing ## Pre-Requisites')
    expect(result.blocking_gaps).toContain('missing ## Change-impact findings')
  })

  it('does not add a missing-heading gap when the empty-state section is present', () => {
    const result = livePlanContract(
      withSection('## Change-impact findings\n\nNo Change-impact findings minted\n'),
      recorded,
      { platformMatrix: MATRIX },
    )
    expect(result.blocking_gaps.length).toBeGreaterThan(0)
    expect(result.blocking_gaps).not.toContain('missing ## Change-impact findings')
  })

  it('adds merged unmet as an extra gap and skips open unmet', () => {
    const merged = livePlanContract(
      withSection(renderFindings([{
        change_id: 'PR-1', kind: 'unexercised-fallback', subject: 'pause branch',
        mint: 'changed_condition', state: 'merged', status: 'block', covers: '—', reason: 'missing-cover',
      }])),
      recorded,
      { platformMatrix: MATRIX },
    )
    expect(merged.blocking_gaps.some((gap) => gap.includes('merged unmet') && gap.includes('PR-1'))).toBe(true)

    const open = livePlanContract(
      withSection(renderFindings([{
        change_id: 'PR-2', kind: 'unexercised-fallback', subject: 'pause branch',
        mint: 'changed_condition', state: 'open', status: 'warn', covers: '—', reason: 'missing-cover',
      }])),
      recorded,
      { platformMatrix: MATRIX },
    )
    expect(open.blocking_gaps.some((gap) => gap.includes('merged unmet') && gap.includes('PR-2'))).toBe(false)
    expect(open.blocking_gaps.some((gap) => gap.includes('PR-2') && gap.includes('warn'))).toBe(false)
  })

  it('adds or-combined, stand-in-oracle, and invented spine token extra gaps', () => {
    const result = livePlanContract(
      withSection(renderFindings([
        {
          change_id: 'PR-3', kind: 'collapsed-transition', subject: 'filter applied',
          mint: 'state_transition', state: 'merged', status: 'block', covers: 'A or B', reason: 'or-combined',
        },
        {
          change_id: 'PR-4', kind: 'unbound-oracle', subject: 'executionTime / L LTS',
          mint: 'regression_oracle', state: 'merged', status: 'block', covers: 'formatted date', reason: 'stand-in-oracle',
        },
        {
          change_id: 'PR-5', kind: 'named-coordinate-drop', subject: 'Fake-Surface/authoring',
          mint: 'surfaces', state: 'merged', status: 'covered', covers: 'x', reason: '—',
        },
      ])),
      recorded,
      { platformMatrix: MATRIX },
    )
    expect(result.blocking_gaps.some((gap) => gap.includes('or-combined') && gap.includes('PR-3'))).toBe(true)
    expect(result.blocking_gaps.some((gap) => gap.includes('stand-in-oracle') && gap.includes('PR-4'))).toBe(true)
    expect(result.blocking_gaps.some((gap) => gap.includes('invented spine token') && gap.includes('Fake-Surface/authoring'))).toBe(true)
  })

  it('treats GitHub/PR as satisfying family github', () => {
    const plan = withSection([
      '## Source Traceability Audit',
      '| source_family | disposition | scenario_or_exclusion_refs |',
      '|---|---|---|',
      '| GitHub/PR | used | Snapshot happy path |',
    ].join('\n'))
    const result = livePlanContract(
      plan,
      { featureId: 'WRAP-X', requiredFamilies: ['github'] },
      { platformMatrix: MATRIX },
    )
    expect(result.blocking_gaps).not.toContain('missing source traceability: github')
  })

  it('does not treat oos as a blocking_gap', () => {
    const result = livePlanContract(
      withSection(renderFindings([{
        change_id: 'PR-13466', kind: 'named-coordinate-drop', subject: 'iServer',
        mint: 'surfaces', state: 'merged', status: 'oos', covers: 'iServer out of scope', reason: 'unsupported-execution-unit',
      }])),
      recorded,
      { platformMatrix: MATRIX },
    )
    expect(result.blocking_gaps.some((gap) => gap.includes('PR-13466'))).toBe(false)
  })
})
