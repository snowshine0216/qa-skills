import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { validateExecutionContract } from '../../../../qa-plan-orchestrator/scripts/lib/execution/executionContractSchema.mjs'
import { batchStateCompatible } from '../../lib/coverage-contract/campaignScheduler.mjs'

const fixtureDir = join(dirname(fileURLToPath(import.meta.url)), 'bcin8194-inventory-pilot')
const planPath = join(fixtureDir, 'qa_plan_final.md')
const contractPath = join(fixtureDir, 'qa_execution_contract.json')
const requestPath = join(fixtureDir, 'operator_request.md')

describe('BCIN-8194 inventory-backed v3 pilot fixture', () => {
  it('is a current, digest-bound v3 contract with two independent P0 browser campaigns', () => {
    const plan = readFileSync(planPath)
    const contract = JSON.parse(readFileSync(contractPath, 'utf8'))

    expect(validateExecutionContract(contract)).toEqual({ ok: true, failures: [] })
    expect(contract).toMatchObject({
      execution_contract_schema_version: 3,
      browser_coverage_contract_version: 3,
      feature_id: 'BCIN-8194',
      plan_sha256: createHash('sha256').update(plan).digest('hex'),
    })
    expect(contract.campaigns).toHaveLength(2)
    expect(contract.campaigns.every((campaign) => (
      campaign.priority === 'P0'
      && campaign.route === 'browser'
      && campaign.status === 'pending'
      && campaign.depends_on.length === 0
    ))).toBe(true)
    expect(batchStateCompatible(contract.campaigns)).toEqual([contract.campaigns])
  })

  it('captures the pilot verification request as measurable launch evidence', () => {
    const request = readFileSync(requestPath, 'utf8')

    expect(request).toContain('conditional proxy fallback')
    expect(request).toContain('parallel')
    expect(request).toContain('inventory')
  })

  it('does not hard-code lane numbers into campaign behavior', () => {
    const contract = JSON.parse(readFileSync(contractPath, 'utf8'))
    expect(JSON.stringify(contract)).not.toMatch(/lane (one|two)/i)
  })
})
