import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const skillRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const read = (name) => readFileSync(resolve(skillRoot, 'references', name), 'utf8')

// Stored-Tester rule (BCVE-11350): a tracked shared Jenkinsfile resets the job
// Tester every run, so a spec that reads the run credentials runs as the wrong
// user on every normal build unless it pins its users.
describe('stored Tester rule in the references', () => {
  it('planner declares a pinned-user constants module when the Tester is not the automation user', () => {
    const planner = read('planner-task.md')
    expect(planner).toMatch(/tests\/wdio\/constants\//)
    expect(planner).toMatch(/default Tester/)
    expect(planner).toMatch(/cannot be confirmed|cannot confirm/)
    expect(planner).toMatch(/declared_changes/)
  })

  it('automation contract records the pinned-user module as a declared change', () => {
    const contract = read('automation-contract.md')
    expect(contract).toMatch(/Pinned users/)
    expect(contract).toMatch(/tests\/wdio\/constants\//)
    expect(contract).toMatch(/resets .*Tester.* every run/)
  })

  it('implementer reads the pinned module and never writes the primary password into run artifacts', () => {
    const implementer = read('implementer-task.md')
    expect(implementer).toMatch(/credentials helper/)
    expect(implementer).toMatch(/browsers\.params\.credentials/)
    expect(implementer).toMatch(/primary password/)
    expect(implementer).toMatch(/repo(sitory)? convention/)
  })

  it('ci-green says the proving run passes Tester explicitly, so ci_job checks the stored Tester', () => {
    const ciGreen = read('ci-green.md')
    expect(ciGreen).toMatch(/passes `Tester` explicitly/)
    expect(ciGreen).toMatch(/stored Tester/)
    expect(ciGreen).toMatch(/ci_job/)
  })

  it('halt.md lists the stored Tester check under ci-job-unconfirmed', () => {
    const halt = read('halt.md')
    expect(halt).not.toMatch(/stored Tester \/ TestURL \/\s+Password are \*\*not\*\* compared/)
    expect(halt).toMatch(/stored Tester/)
    expect(halt).toMatch(/TestURL \/ Password are \*\*not\*\* compared/)
  })
})
