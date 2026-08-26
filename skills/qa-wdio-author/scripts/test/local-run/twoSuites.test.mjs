import { describe, it, expect } from 'vitest'
import { buildLocalRunCommand } from '../../lib/local-run/buildLocalRunCommand.mjs'
import { evaluateLocalGreen } from '../../lib/local-run/evaluateLocalGreen.mjs'
import { validateContract } from '../../lib/contract/validate.mjs'
import { localRunSuites } from './fixtures/suites.mjs'

const WORKTREE = '/tmp/wt-local-run-a1'
const SQL_XML = '--xml=specs/regression/config/reportEditor/reportSqlView.config.xml'
const SYN_XML = '--xml=specs/regression/config/folderFilter/folderFilter.config.xml'

function commandFor(suite) {
  return buildLocalRunCommand({
    worktreePath: WORKTREE,
    configPath: suite.configPath,
    baseUrl: suite.baseUrl,
    username: suite.username,
  })
}

function marksFor(caseIds, title) {
  return caseIds.map((id) => `👉✅ [${id}] ${title}`).join('\n')
}

describe('two dynamic local suites', () => {
  const { sqlView, synthetic } = localRunSuites()

  it('loads fixtures that differ in config, spec, TC, base, and head', () => {
    expect(validateContract(sqlView.contract, { feature: 'BCIN-9122' }).ok).toBe(true)
    expect(validateContract(synthetic.contract, { feature: 'FEAT-SYN' }).ok).toBe(true)
    expect(sqlView.configPath).not.toBe(synthetic.configPath)
    expect(sqlView.specPath).not.toBe(synthetic.specPath)
    expect(sqlView.caseIds).not.toEqual(synthetic.caseIds)
    expect(sqlView.base).not.toBe(synthetic.base)
    expect(sqlView.head).not.toBe(synthetic.head)
    expect(sqlView.username).not.toBe(synthetic.username)
    expect(sqlView.baseUrl).not.toBe(synthetic.baseUrl)
    expect(sqlView.base).toBe('m2021')
    expect(synthetic.base).toBe('release')
  })

  it('builds different xml, baseUrl, and username from each contract', () => {
    const sqlCmd = commandFor(sqlView)
    const synCmd = commandFor(synthetic)
    expect(sqlCmd.argv).toContain(SQL_XML)
    expect(synCmd.argv).toContain(SYN_XML)
    expect(sqlCmd.argv).toContain(`--baseUrl=${sqlView.baseUrl}`)
    expect(synCmd.argv).toContain(`--baseUrl=${synthetic.baseUrl}`)
    expect(sqlCmd.argv).toContain(`--params.credentials.username=${sqlView.username}`)
    expect(synCmd.argv).toContain(`--params.credentials.username=${synthetic.username}`)
    expect(sqlCmd.argv.join(' ')).not.toBe(synCmd.argv.join(' '))
  })

  it('evaluates green on matching marks and red on the other suite’s marks', () => {
    const sqlMarks = marksFor(sqlView.caseIds, 'SQL View')
    const synMarks = marksFor(synthetic.caseIds, 'folder filter')
    expect(evaluateLocalGreen({
      exitCode: 0, stdout: sqlMarks, caseIds: sqlView.caseIds,
    }).green).toBe(true)
    expect(evaluateLocalGreen({
      exitCode: 0, stdout: synMarks, caseIds: synthetic.caseIds,
    }).green).toBe(true)
    expect(evaluateLocalGreen({
      exitCode: 0, stdout: synMarks, caseIds: sqlView.caseIds,
    }).green).toBe(false)
    expect(evaluateLocalGreen({
      exitCode: 0, stdout: sqlMarks, caseIds: synthetic.caseIds,
    }).green).toBe(false)
  })
})
