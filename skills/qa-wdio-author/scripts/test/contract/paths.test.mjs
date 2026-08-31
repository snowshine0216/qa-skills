import { describe, it, expect } from 'vitest'
import { planDigest } from '../../lib/plan/planDigest.mjs'
import {
  contractDraftPath,
  contractPath,
  automationPlanPath,
  headBranch,
  sourceInventoryPath,
  e2eSuggestionsExtractPath,
  automationRequirementsPath,
  bindRequirementsPath,
  planFeedbackDir,
  planFeedbackMarkdownPath,
  planFeedbackMetaPath,
  historyDir,
  historyContractPath,
  historyPlanPath,
  canonicalContractJson,
  contractDigest,
} from '../../lib/contract/paths.mjs'
import { cloneJson, loadContractFixture } from './loadFixture.mjs'

function reverseKeys(value) {
  if (Array.isArray(value)) return value.map(reverseKeys)
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value).reverse().map((key) => [key, reverseKeys(value[key])]),
    )
  }
  return value
}

describe('contract paths', () => {
  it('resolves ledger and work paths under the run dir', () => {
    const runDir = '/tmp/runs/20260826T000000Z-abcd1234'
    expect(contractDraftPath(runDir)).toBe(`${runDir}/ledger/automation_contract.draft.json`)
    expect(contractPath(runDir)).toBe(`${runDir}/ledger/automation_contract.json`)
    expect(automationPlanPath(runDir)).toBe(`${runDir}/work/automation_plan.md`)
  })

  it('resolves source inventory and bind-requirements paths', () => {
    const runDir = '/tmp/runs/20260826T000000Z-abcd1234'
    expect(sourceInventoryPath(runDir)).toBe(`${runDir}/context/source_inventory.json`)
    expect(e2eSuggestionsExtractPath(runDir)).toBe(`${runDir}/context/e2e_coverage_suggestions.json`)
    expect(automationRequirementsPath(runDir)).toBe(`${runDir}/context/automation_requirements.json`)
    expect(bindRequirementsPath(runDir)).toBe(`${runDir}/ledger/bind_requirements.json`)
    expect(planFeedbackDir(runDir)).toBe(`${runDir}/context/plan_feedback`)
    expect(planFeedbackMarkdownPath(runDir, 1)).toBe(`${runDir}/context/plan_feedback/r1.md`)
    expect(planFeedbackMetaPath(runDir, 2)).toBe(`${runDir}/context/plan_feedback/r2.json`)
    expect(historyDir(runDir, 1)).toBe(`${runDir}/ledger/history/r1`)
    expect(historyContractPath(runDir, 1)).toBe(
      `${runDir}/ledger/history/r1/automation_contract.json`,
    )
    expect(historyPlanPath(runDir, 2)).toBe(
      `${runDir}/ledger/history/r2/automation_plan.md`,
    )
  })

  it('builds a head only when a suite slug is supplied', () => {
    expect(headBranch({ feature: 'FEAT-A', suiteSlug: 'sql-view' })).toBe('codex/feat-a-sql-view')
    expect(headBranch({ feature: 'FEAT-A' })).toBeNull()
    expect(headBranch({ feature: 'FEAT-A', suiteSlug: '' })).toBeNull()
  })
})

describe('canonicalContractJson and contractDigest', () => {
  it('stringifies with sorted keys, 2-space indent, and a trailing newline', () => {
    expect(canonicalContractJson({ b: 1, a: 2 })).toBe('{\n  "a": 2,\n  "b": 1\n}\n')
  })

  it('keeps digest stable across key order and changes it when a field mutates', () => {
    const contract = loadContractFixture('tc-shape')
    const reordered = reverseKeys(contract)
    expect(canonicalContractJson(reordered)).toBe(canonicalContractJson(contract))
    expect(contractDigest(reordered)).toBe(contractDigest(contract))
    expect(contractDigest(contract)).toBe(planDigest(canonicalContractJson(contract)))
    const mutated = cloneJson(contract)
    mutated.mode = 'create'
    expect(contractDigest(mutated)).not.toBe(contractDigest(contract))
  })
})
