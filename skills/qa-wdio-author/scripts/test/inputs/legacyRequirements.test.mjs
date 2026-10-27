import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { planSha256 } from '../../../../qa-plan-orchestrator/scripts/lib/automationRequirements/schema.mjs'
import { semanticIdFor } from '../../../../qa-plan-orchestrator/scripts/lib/risk/semanticId.mjs'
import {
  WDIO_REQUIREMENT_KEYS,
  WDIO_REQUIREMENT_SOURCE_KINDS,
} from '../../lib/contract/schema.mjs'
import {
  SIDECAR_PLAN_DIGEST_MISMATCH,
  SOURCE_REQUIREMENTS_MISSING,
  requirementsFromE2eExtract,
  requirementsFromQpoSidecar,
  retainedSourceRequirements,
  selectSourceRequirements,
} from '../../lib/inputs/automationRequirements.mjs'
import {
  adaptE2eExtractToRequirements,
  freezeObjects,
  freezePurpose,
} from '../../lib/inputs/e2eSuggestions.mjs'

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), 'fixtures')
const PLAN_TEXT = '# Feature QA Plan — sidecar digest fixture\n'
const loadSidecar = (name) => JSON.parse(readFileSync(join(FIXTURES, name), 'utf8'))

const LIBRARY_ROW = Object.freeze({
  change_id: 'PR-9122',
  surface: 'Library-Report',
  mode: 'consumption',
  transition: 'keep report SQL View coverage',
  oracle: 'SQL View result',
  sentinel: 'SQL View rows persist',
  fixture_role: 'SQL View report',
  skip: '—',
  state: 'merged',
})

const WDIO_KEYS = ['id', 'source_kind', 'title', 'priority', 'targets', 'steps']

function cloneSidecar() {
  return structuredClone(loadSidecar('qpo-sidecar-mixed.json'))
}

function sidecarForPlan(planText = PLAN_TEXT) {
  return { ...cloneSidecar(), plan_sha256: planSha256(planText) }
}

function fromSidecar(sidecar, planText = PLAN_TEXT) {
  return requirementsFromQpoSidecar(sidecar, { planText })
}

describe('requirementsFromE2eExtract', () => {
  it('adapts library extract rows with a frozen semantic id and P2 priority', () => {
    const purpose = freezePurpose(LIBRARY_ROW)
    const extract = {
      selected_cases: [{ purpose, objects: freezeObjects(LIBRARY_ROW) }],
      skips: [],
    }
    const result = requirementsFromE2eExtract(extract)
    expect(result.ok).toBe(true)
    expect(result.requirements).toEqual([{
      id: semanticIdFor('req', { purpose }),
      source_kind: 'e2e_table',
      title: purpose,
      priority: 'P2',
      targets: [{ surface: 'Library-Report', mode: 'consumption' }],
      steps: [],
    }])
    expect(adaptE2eExtractToRequirements(extract)).toEqual(result)
    expect(Object.keys(result.requirements[0])).toEqual(WDIO_KEYS)
  })

  it('fails closed when the extract has no library selected_cases', () => {
    expect(requirementsFromE2eExtract(null).ok).toBe(false)
    expect(requirementsFromE2eExtract({ selected_cases: [] }).ok).toBe(false)
  })
})

describe('selectSourceRequirements', () => {
  it('uses the sidecar when it is valid even if an extract also exists', () => {
    const purpose = freezePurpose(LIBRARY_ROW)
    const result = selectSourceRequirements({
      sidecar: sidecarForPlan(),
      extract: { selected_cases: [{ purpose, objects: [] }] },
      planText: PLAN_TEXT,
    })
    expect(result.ok).toBe(true)
    expect(result.requirements).toHaveLength(1)
    expect(result.requirements[0].id).toBe('req_aaaaaaa1')
    expect(result.requirements[0].source_kind).toBe('qpo_sidecar')
  })

  it('falls back to the E2E-table extract when the sidecar is absent', () => {
    const purpose = freezePurpose(LIBRARY_ROW)
    const result = selectSourceRequirements({
      extract: { selected_cases: [{ purpose, objects: ['SQL View report'] }] },
    })
    expect(result.ok).toBe(true)
    expect(result.requirements[0].source_kind).toBe('e2e_table')
    expect(result.requirements[0].id).toBe(semanticIdFor('req', { purpose }))
  })

  it('does not fall back to the extract when the sidecar is present but invalid', () => {
    const purpose = freezePurpose(LIBRARY_ROW)
    const result = selectSourceRequirements({
      sidecar: { version: 'wdio-author-contract/v2' },
      extract: { selected_cases: [{ purpose, objects: [] }] },
    })
    expect(result.ok).toBe(false)
    expect(result.requirements).toEqual([])
  })
})

describe('retainedSourceRequirements', () => {
  it('allows the planner to add operator_request rows without dropping source ids', () => {
    const source = { requirements: [{ id: 'req_aaaaaaa1' }] }
    const contract = [
      { id: 'req_aaaaaaa1' },
      { id: 'operator-request-04' },
    ]
    expect(retainedSourceRequirements(source, contract)).toEqual({ ok: true, errors: [] })
  })

  it('fails when a persisted QPO or E2E source id is missing from the contract', () => {
    const source = { requirements: [{ id: 'req_aaaaaaa1' }] }
    const result = retainedSourceRequirements(source, [{ id: 'operator-request-04' }])
    expect(result.ok).toBe(false)
    expect(result.errors).toContain(
      'source requirement req_aaaaaaa1 is missing from contract.requirements',
    )
  })

  it('fails when the persisted source requirements are missing', () => {
    expect(retainedSourceRequirements(null, [])).toEqual({
      ok: false,
      errors: [SOURCE_REQUIREMENTS_MISSING],
    })
  })
})
