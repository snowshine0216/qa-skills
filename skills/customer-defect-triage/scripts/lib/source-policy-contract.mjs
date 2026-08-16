import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { evaluateSourceMembership } from './source-policy.mjs'
import { EXACT_SOURCE_PROJECTS } from './source-scope.mjs'

const REQUIRED_ASSERTIONS = Object.freeze([
  'evaluateSourceMembership [A1-policy-unavailable] fails closed when its policy boundary is unavailable',
  'evaluateSourceMembership [A1-unscheduled-support-only] includes an untouched unscheduled customer defect with support-only comments',
  'evaluateSourceMembership [A1-escalation] lets escalation bypass zero comments and support approval',
  'evaluateSourceMembership [A1-reject-BCEN] rejects BCEN from source and triage membership',
  'evaluateSourceMembership [A1-reject-BHDE] rejects BHDE from source and triage membership',
  'evaluateSupportOnly [A1-support-only] accepts non-empty comments written only by approved active account IDs',
])

const assertionNames = (vitest) => (vitest.testResults ?? [])
  .flatMap((suite) => suite.assertionResults ?? [])
  .filter(({ status }) => status === 'passed')
  .map(({ fullName }) => fullName)

const policy = Object.freeze({
  issueType: 'Defect', projects: EXACT_SOURCE_PROJECTS,
  affectedCustomersField: 'customers', executiveEscalationField: 'escalation', releaseField: 'release',
})

const excludedIssue = (projectKey) => ({ fields: {
  issuetype: { name: 'Defect' }, status: { statusCategory: { key: 'new' } }, project: { key: projectKey },
  customers: { type: 'doc' }, escalation: { value: 'Yes' }, release: null,
} })

export const deriveExcludedProjectAcceptedCount = () => ['BCEN', 'BHDE', 'BCXX']
  .filter((projectKey) => evaluateSourceMembership({ issue: excludedIssue(projectKey), comments: [], policy }).inTriage)
  .length

export async function verifySourcePolicyContract(options, overrides = {}) {
  const deps = { readFile, mkdir, writeFile, rename, nonce: randomUUID, currentCommit: () => 'unbound', ...overrides }
  const vitest = JSON.parse(await deps.readFile(options.vitestJsonPath, 'utf8'))
  const passed = assertionNames(vitest)
  const missingAssertionIds = REQUIRED_ASSERTIONS.filter((id) => !passed.includes(id))
  const excludedProjectAcceptedCount = deriveExcludedProjectAcceptedCount()
  if (vitest.numFailedTests !== 0 || missingAssertionIds.length > 0 || excludedProjectAcceptedCount !== 0) {
    throw new Error('Vitest source policy contract is incomplete or failed')
  }
  await deps.mkdir(options.outputDir, { recursive: true })
  const reportPath = join(options.outputDir, 'result.json')
  const content = `${JSON.stringify({ schemaVersion: 1, commit: deps.currentCommit(), failedTestCount: 0, excludedProjectAcceptedCount, requiredAssertionIds: REQUIRED_ASSERTIONS }, null, 2)}\n`
  const temporaryPath = `${reportPath}.${deps.nonce()}.tmp`
  await deps.writeFile(temporaryPath, content, 'utf8')
  await deps.rename(temporaryPath, reportPath)
  return { reportPath, excludedProjectAcceptedCount: 0, requiredAssertionIds: REQUIRED_ASSERTIONS }
}
