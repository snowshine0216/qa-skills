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

describe('livePlanContract singleton Iterates extras', () => {
  it('treats a one-value Iterates line as a blocking gap', () => {
    const result = livePlanContract(
      withSection('            - Iterates: save-outcome = save-over'),
      recorded,
      { platformMatrix: MATRIX },
    )
    expect(result.blocking_gaps).toContain('missing ## Change-impact findings')
    expect(result.blocking_gaps).toContain('singleton Iterates: save-outcome = save-over')
  })

  it('does not gap a two-value Iterates loop', () => {
    const result = livePlanContract(
      withSection('            - Iterates: qualification-kind = attribute qualification; set qualification'),
      recorded,
      { platformMatrix: MATRIX },
    )
    expect(result.blocking_gaps).toContain('missing ## Change-impact findings')
    expect(result.blocking_gaps).not.toContain(
      'singleton Iterates: qualification-kind = attribute qualification',
    )
    expect(result.blocking_gaps.filter((gap) => gap.startsWith('singleton Iterates:'))).toEqual([])
  })
})

describe('livePlanContract implementation-token spine value extras', () => {
  it('blocks a spine dimension value that is an implementation token', () => {
    const spine = { dimensions: [{ id: 'template-prompt-save-as', values: ['skip SetTemplate'] }] }
    const result = livePlanContract(withSection(''), recorded, { platformMatrix: MATRIX, spine })
    expect(result.blocking_gaps.some((gap) => gap.includes('implementation-token spine value: skip SetTemplate'))).toBe(true)
  })

  it('does not gap a product-language spine value', () => {
    const spine = { dimensions: [{ id: 'template-prompt-save-as', values: ['keep existing template prompt'] }] }
    const result = livePlanContract(withSection(''), recorded, { platformMatrix: MATRIX, spine })
    expect(result.blocking_gaps.filter((gap) => gap.includes('implementation-token spine value:'))).toEqual([])
  })

  it('does not invent a required spine when spine is omitted or empty', () => {
    const omitted = livePlanContract(withSection(''), recorded, { platformMatrix: MATRIX })
    expect(omitted.blocking_gaps.filter((gap) => gap.includes('implementation-token spine value:'))).toEqual([])

    const empty = livePlanContract(withSection(''), recorded, { platformMatrix: MATRIX, spine: {} })
    expect(empty.blocking_gaps.filter((gap) => gap.includes('implementation-token spine value:'))).toEqual([])
  })
})

it('shares projected source proof and product language without raw implementation lint', async () => {
  const { projectionFixture } = await import("../spineEvidence/fixtures/projectionFixture.mjs")
  const x = projectionFixture()
  const live = livePlanContract(x.planText, {}, { spine: x.spine, spineEvidence: x })
  expect(live.blocking_gaps.filter(gap => /implementation-token spine|spine row not proven|obligation o-copy/.test(gap))).toEqual([])
})

it('live validation retains the native executable-step and no-Usage quality gates', async () => {
  const { technicalOccupancyFixture } = await import("../spineEvidence/fixtures/projectionFixture.mjs")
  const x = technicalOccupancyFixture()
  const valid = livePlanContract(x.planText, {}, { spine: x.spine, spineEvidence: x })
  expect(valid.blocking_gaps.some(gap => gap.includes('Filter shortcut request body'))).toBe(false)
  const usage = livePlanContract(x.planText + '\n## Usage\nNot part of the plan.\n', {}, { spine: x.spine, spineEvidence: x })
  expect(usage.blocking_gaps).toContain('Draft markdown must not contain ## Usage; usage belongs in the phase output summary.')
  const legacy = livePlanContract('- Core\n    - Copy\n        * <P1> Copy\n            - Call service.copyFilter.\n                - A copy appears.\n')
  expect(legacy.blocking_gaps.some(gap => /Implementation-heavy wording/.test(gap))).toBe(true)
})
