import { describe, it, expect } from 'vitest'
import { validateContract } from '../../lib/contract/validate.mjs'
import { evaluateCiGreen } from '../../lib/ci/evaluateCiGreen.mjs'
import { evaluateMustMatch } from '../../lib/ci/mustMatch.mjs'
import { buildTriggerParams } from '../../lib/ci/triggerParams.mjs'
import { localRunSuites } from '../local-run/fixtures/suites.mjs'
import { identityFromContract, matchingJob, statusReceipt } from './fixtures/canned.mjs'

function mustMatchId(contract) {
  return {
    configFile: contract.ci.config_file,
    storedBranch: contract.ci.base,
    scriptPath: contract.ci.script_path,
  }
}

function greenId(contract) {
  return { head: contract.ci.head, configFile: contract.ci.config_file }
}

describe('two-suite CI identity', () => {
  const { sqlView, synthetic } = localRunSuites()
  const sqlMust = mustMatchId(sqlView.contract)
  const synMust = mustMatchId(synthetic.contract)
  const sqlGreen = greenId(sqlView.contract)
  const synGreen = greenId(synthetic.contract)

  it('loads fixtures that differ in ConfigFile, stored base, and trigger head', () => {
    expect(validateContract(sqlView.contract, { feature: 'BCIN-9122' }).ok).toBe(true)
    expect(validateContract(synthetic.contract, { feature: 'FEAT-SYN' }).ok).toBe(true)
    expect(sqlMust.configFile).toBe('reportSqlView.config.xml')
    expect(synMust.configFile).toBe('folderFilter.config.xml')
    expect(sqlMust.storedBranch).toBe('m2021')
    expect(synMust.storedBranch).toBe('release')
    expect(sqlGreen.head).toBe('codex/bcin-9122-report-sql-view')
    expect(synGreen.head).toBe('codex/feat-syn-folder-filter')
    expect(sqlMust.scriptPath).toBe(synMust.scriptPath)
    expect(sqlView.username).toBe('tqmsuser')
    expect(synthetic.username).toBe('synuser')
  })

  it('accepts must-match and CI-green only for that suite’s identity', () => {
    const sqlJob = matchingJob(identityFromContract(sqlView.contract))
    const synJob = matchingJob(identityFromContract(synthetic.contract))
    expect(evaluateMustMatch(sqlJob, sqlMust)).toEqual({ ok: true, issues: [] })
    expect(evaluateMustMatch(synJob, synMust)).toEqual({ ok: true, issues: [] })
    expect(evaluateMustMatch(sqlJob, synMust).ok).toBe(false)
    expect(evaluateMustMatch(synJob, sqlMust).ok).toBe(false)

    const sqlStatus = statusReceipt({ identity: identityFromContract(sqlView.contract) })
    const synStatus = statusReceipt({ identity: identityFromContract(synthetic.contract) })
    expect(evaluateCiGreen(sqlStatus, sqlGreen).green).toBe(true)
    expect(evaluateCiGreen(synStatus, synGreen).green).toBe(true)
    expect(evaluateCiGreen(sqlStatus, synGreen).green).toBe(false)
    expect(evaluateCiGreen(synStatus, sqlGreen).green).toBe(false)
  })

  it('builds trigger Branch from each contract ci.head', () => {
    const sqlParams = buildTriggerParams({
      branch: sqlView.contract.ci.head,
      tester: sqlView.username,
      testUrl: sqlView.baseUrl,
    })
    const synParams = buildTriggerParams({
      branch: synthetic.contract.ci.head,
      tester: synthetic.username,
      testUrl: synthetic.baseUrl,
    })
    expect(sqlParams.Branch).toBe(sqlView.contract.ci.head)
    expect(synParams.Branch).toBe(synthetic.contract.ci.head)
    expect(sqlParams.Tester).toBe('tqmsuser')
    expect(synParams.Tester).toBe('synuser')
    expect(sqlParams.TestURL).toBe(sqlView.baseUrl)
    expect(synParams.TestURL).toBe(synthetic.baseUrl)
    expect(sqlParams).not.toHaveProperty('ConfigFile')
    expect(synParams).not.toHaveProperty('tcList')
  })
})
