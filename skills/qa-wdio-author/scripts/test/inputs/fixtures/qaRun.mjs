import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export function seedQaRun(root, { approve = 'yes' } = {}) {
  const feature = 'BCIN-8171'
  const featureDir = join(root, feature)
  const qaRun = join(featureDir, 'runs', 'run-1')
  mkdirSync(qaRun, { recursive: true })
  const plan = readFileSync('lib/qa-plans/tests/fixtures/detailed.test-plan.md', 'utf8')
    .replace('Status: detailed', 'Status: approved')
  const original = readFileSync('lib/qa-plans/tests/fixtures/run-golden/test-results.md', 'utf8')
  const results = original.replace('| Browse metadata, add an object, apply and run the report | | |',
    `| Browse metadata, add an object, apply and run the report | ${approve} | |`)
  const planPath = join(featureDir, 'test-plan.md')
  const resultsPath = join(qaRun, 'test-results.md')
  writeFileSync(planPath, plan)
  writeFileSync(resultsPath, results)
  return { feature, featureDir, qaRun, planPath, resultsPath, plan, results }
}
