import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../..')
const readRepositoryFile = path => readFileSync(resolve(repositoryRoot, path), 'utf8')

describe('adaptive execution protocol', () => {
  it('documents the same active-policy control protocol in classic and v3 dispatch', () => {
    const skill = readRepositoryFile('skills/qa-browser-test/SKILL.md')
    const reference = readRepositoryFile('skills/qa-browser-test/references/adaptive-execution.md')
    for (const text of [skill, reference]) {
      expect(text).toContain('advance-dispatch-pool')
      expect(text).toContain('record-checkpoint')
      expect(text).toContain('ack-control')
      expect(text).toContain('30 seconds')
    }
    const classic = readRepositoryFile('skills/qa-browser-test/scripts/lib/scenario-execution/executionRequests.mjs')
    const v3 = readRepositoryFile('skills/qa-browser-test/scripts/lib/coverage-contract/v3DispatchEntries.mjs')
    expect(classic).toContain('executionControl')
    expect(v3).toContain('executionControl')
  })

  it('keeps auxiliary and planned output and screenshot instructions consistent across three executor roles', () => {
    for (const path of ['.claude/agents/qa-scenario-executor.agent.md',
      '.github/agents/qa-scenario-executor.agent.md', '.codex/agents/qa-scenario-executor.toml']) {
      const role = readRepositoryFile(path)
      expect(role).toContain('QA_BROWSER_WORK_KIND')
      expect(role).toMatch(/auxiliary.*outcome\/container/is)
      expect(role).toMatch(/planned scenario.*screenshot/is)
    }
  })
})
