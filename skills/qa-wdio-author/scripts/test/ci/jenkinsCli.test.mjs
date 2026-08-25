import { describe, it, expect } from 'vitest'
import { CiError } from '../../lib/ci/ciError.mjs'
import { resolveJenkinsBin, runJenkins } from '../../lib/ci/jenkinsCli.mjs'

const blankVitest = { ...process.env, VITEST: 'true', QA_WDIO_JENKINS: '' }

describe('jenkinsCli', () => {
  it('throws CiError under VITEST when QA_WDIO_JENKINS is blank', () => {
    expect(() => resolveJenkinsBin(blankVitest)).toThrow(CiError)
    expect(() => resolveJenkinsBin(blankVitest)).toThrow(/tests must inject QA_WDIO_JENKINS/)
    expect(() => runJenkins(blankVitest, ['job', '--job', 'x'])).toThrow(CiError)
    expect(() => runJenkins(blankVitest, ['job', '--job', 'x'])).toThrow(/tests must inject QA_WDIO_JENKINS/)
  })
})
