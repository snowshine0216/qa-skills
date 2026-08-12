#!/usr/bin/env node
import { readFile, readdir, stat } from 'node:fs/promises'
import { isAbsolute, join, resolve } from 'node:path'
import { resolveMainWorktreeRoot } from '../../../lib/env.mjs'
import { reviewCenterAcceptanceEvidence } from './reviewCenterAcceptanceEvidence.mjs'
import { reviewCenterGeometryValid, reviewCenterInteractionValid } from './a11yValidation.mjs'
import { REVIEW_CENTER_EVIDENCE_PATHS, verifyVerificationReceipt } from './verificationReceipt.mjs'

const requiredArtifacts = Object.freeze(['review-summary.md', 'acceptance-evidence.json', 'results.json', 'unit-results.json', 'verification-receipt.json', 'console.txt', 'failed-requests.json', 'a11y.json', 'review-center-queue.png', 'review-center-snapshot.txt'])
const isNonemptyFile = async path => stat(path).then(item => item.isFile() && item.size > 0).catch(() => false)
const readJson = async path => JSON.parse(await readFile(path, 'utf8'))
const readFailure = ({ kind, path, cause }) => {
  const code = cause?.code ? ` [${cause.code}]` : ''
  const detail = cause instanceof Error ? cause.message : String(cause)
  return `${kind} failed at ${path}${code}: ${detail}`
}
const captureRead = async ({ kind, path, read }) => {
  try {
    return { value: await read(path), error: null }
  } catch (cause) {
    return { value: null, error: readFailure({ kind, path, cause }) }
  }
}
const sourceExists = async (proof, roots) => {
  if (!proof.source_file) return true
  return (await Promise.all(roots.map(root => isNonemptyFile(resolve(root, proof.source_file))))).some(Boolean)
}

const resultSourceMatches = (sourceFile, resultName, roots) => {
  const expected = roots.map(root => resolve(root, sourceFile))
  const actual = isAbsolute(resultName)
    ? [resolve(resultName)]
    : roots.map(root => resolve(root, resultName))
  return expected.some(path => actual.includes(path))
}
const unitProofPassed = (results, proof, roots) => Array.isArray(results?.testResults)
  && results.testResults.some(suite => resultSourceMatches(proof.source_file, suite.name ?? '', roots)
    && suite.status === 'passed' && Array.isArray(suite.assertionResults)
    && suite.assertionResults.some(test => test.title === proof.test_title && test.status === 'passed'))
const unitResultsValid = results => results?.success === true && results?.numFailedTests === 0
  && Number.isInteger(results?.numPassedTests) && results.numPassedTests > 0
  && Array.isArray(results?.testResults) && results.testResults.every(suite => suite.status === 'passed')

const acceptanceErrors = async (root, summary, evidence, unitResults, searchRoots) => {
  const expected = new Map(reviewCenterAcceptanceEvidence.map(item => [item.id, item]))
  const ids = evidence.map(item => item?.id)
  const errors = []
  if (ids.length !== 32 || new Set(ids).size !== 32 || ids.some(id => !expected.has(id))) errors.push('acceptance mappings must contain each ID 1-32 exactly once')
  for (const expectedItem of expected.values()) {
    const item = evidence.find(candidate => candidate?.id === expectedItem.id)
    if (!item || item.criterion !== expectedItem.criterion || !summary.includes(`Acceptance criterion ${expectedItem.id}: ${expectedItem.criterion}`)) {
      errors.push(`Acceptance criterion ${expectedItem.id} must include exact criterion text`)
      continue
    }
    const proofs = Array.isArray(item.proof) ? item.proof : [item.proof]
    if (!proofs.length || proofs.some(proof => !proof || typeof proof.assertion !== 'string' || proof.assertion.trim().length < 20 || /all action paths|and review-center-queue/i.test(proof.assertion))) {
      errors.push(`Acceptance criterion ${expectedItem.id} requires a specific falsifiable proof assertion`)
      continue
    }
    for (const proof of proofs) {
      if (proof.artifact && !(await isNonemptyFile(join(root, proof.artifact)))) errors.push(`Acceptance criterion ${expectedItem.id} references missing evidence artifact ${proof.artifact}`)
      if (!(await sourceExists(proof, searchRoots))) errors.push(`Acceptance criterion ${expectedItem.id} references missing source file ${proof.source_file}`)
      if (proof.source_file && !proof.source_file.endsWith('reviewCenter.browser.test.mjs') && !unitProofPassed(unitResults, proof, searchRoots)) {
        errors.push(`Acceptance criterion ${expectedItem.id} unit results do not contain passed test ${proof.source_file}: ${proof.test_title}`)
      }
    }
  }
  return errors
}

const browserProofTitles = reviewCenterAcceptanceEvidence.flatMap(item => (Array.isArray(item.proof) ? item.proof : [item.proof]))
  .filter(proof => proof.source_file?.endsWith('reviewCenter.browser.test.mjs')).map(proof => proof.test_title)
const browserResultsValid = results => {
  const tests = results?.tests
  const counts = Array.isArray(tests) ? tests.reduce((all, test) => ({ ...all, [test.title]: (all[test.title] ?? 0) + 1 }), {}) : {}
  return results?.status === 'passed' && results?.summary?.complete === true
    && browserProofTitles.every(title => counts[title] === 1 && tests.find(test => test.title === title)?.status === 'passed')
}

const requiredViewports = Object.freeze(['desktop', 'tablet', 'mobile'])
const requiredThemes = Object.freeze(['dark', 'light'])
const requiredStates = Object.freeze(['Inventory', 'Review Center', 'Sync', 'Evaluations', 'Golden Plans', 'Retrieval lab', 'Glossary', 'Activity', 'Artifact detail', 'Review action', 'Evaluation detail', 'Golden Plan detail', 'Golden exact component'])
const identity = result => `${result.viewport}\u0000${result.theme}\u0000${result.state}`
const targetsValid = targets => Array.isArray(targets) && targets.every(target => target?.valid === true && target.width >= 44 && target.height >= 44)
const a11yEvidenceValid = report => {
  const results = report?.results
  const reviewCenterResults = Array.isArray(results) ? results.filter(result => result?.state === 'Review Center') : []
  const expectedIdentities = requiredViewports.flatMap(viewport => requiredThemes.flatMap(theme => requiredStates.map(state => `${viewport}\u0000${theme}\u0000${state}`))).sort()
  const actualIdentities = Array.isArray(results) ? results.map(identity).sort() : []
  const requiredReviewCenterTargets = requiredViewports.every(viewport => requiredThemes.every(theme => reviewCenterResults.some(result => (
    result.viewport === viewport && result.theme === theme && Array.isArray(result.targets) && result.targets.length > 0 && targetsValid(result.targets)
  ))))
  return report?.schema_version === 6
    && report.checked_states === 78
    && Array.isArray(results) && results.length === report.checked_states
    && report.serious_or_critical === 0
    && report.total_violations === 0
    && report.maximum_horizontal_overflow_px <= 1
    && report.undersized_target_count === 0
    && actualIdentities.length === expectedIdentities.length && actualIdentities.every((value, index) => value === expectedIdentities[index])
    && results.every(result => Array.isArray(result?.violations) && result.violations.length === 0 && Array.isArray(result?.serious_or_critical) && result.serious_or_critical.length === 0 && result.horizontal_overflow_px <= 1 && targetsValid(result.targets ?? []))
    && requiredReviewCenterTargets
    && report.interaction_valid === true
    && reviewCenterInteractionValid(report.review_center_interactions)
    && reviewCenterGeometryValid(report.review_center_geometry)
    && report.valid === true
}

const receiptValid = ({ receipt, commit, unitResults, evidenceFiles }) => (
  /^[a-f0-9]{40}$/.test(commit ?? '')
  && receipt?.exit_status === 0 && receipt.counts?.failed === 0
  && receipt.counts?.passed === unitResults?.numPassedTests
  && verifyVerificationReceipt(receipt, { commit, evidenceFiles })
)

export const verifyReviewCenterEvidence = async (rootPath, {
  commit,
  resolveMainRoot = resolveMainWorktreeRoot,
} = {}) => {
  const mainRoot = resolveMainRoot({ allowFallback: true })
  const searchRoots = [...new Set([mainRoot, process.cwd()])]
  const parts = rootPath.split('/').filter(Boolean)
  const relativeParts = parts[0] === 'output' ? parts.slice(1) : parts
  const root = isAbsolute(rootPath)
    ? resolve(rootPath)
    : resolve(mainRoot, 'output', ...relativeParts)
  const requiredChecks = await Promise.all(requiredArtifacts.map(async name => ({
    name, path: join(root, name), result: await captureRead({
      kind: 'Required evidence stat', path: join(root, name), read: stat,
    }),
  })))
  const missing = requiredChecks.filter(({ result }) => (
    result.error || !result.value.isFile() || result.value.size === 0
  ))
  if (missing.length) return { ok: false, errors: missing.map(({ name, path, result }) => (
    result.error ? `missing ${name}: ${result.error}` : `missing ${name}: expected a nonempty file at ${path}`
  )) }
  const summary = await readFile(join(root, 'review-summary.md'), 'utf8')
  const jsonPaths = ['acceptance-evidence.json', 'results.json', 'unit-results.json', 'verification-receipt.json', 'a11y.json', 'failed-requests.json']
  const jsonReads = await Promise.all(jsonPaths.map(name => captureRead({
    kind: 'JSON evidence read', path: join(root, name), read: readJson,
  })))
  const [evidenceRead, resultsRead, unitResultsRead, receiptRead, a11yRead, failedRequestsRead] = jsonReads
  const evidence = evidenceRead.value
  const results = resultsRead.value
  const unitResults = unitResultsRead.value
  const receipt = receiptRead.value
  const a11y = a11yRead.value
  const diagnostics = await readFile(join(root, 'console.txt'), 'utf8')
  const failedRequests = failedRequestsRead.value
  const contactSheetRead = await captureRead({
    kind: 'Contact-sheet directory read', path: join(root, 'contact-sheets'), read: readdir,
  })
  const contactSheets = contactSheetRead.value ?? []
  const contactSheetStats = await Promise.all(contactSheets.map(async name => ({
    name, result: await captureRead({
      kind: 'Contact-sheet stat', path: join(root, 'contact-sheets', name), read: stat,
    }),
  })))
  const nonemptySheets = contactSheetStats.map(({ result }) => (
    !result.error && result.value.isFile() && result.value.size > 0
  ))
  const evidenceFileReads = await Promise.all(REVIEW_CENTER_EVIDENCE_PATHS.map(async path => ({
    path, result: await captureRead({ kind: 'Evidence file read', path: join(root, path), read: readFile }),
  })))
  const evidenceFiles = evidenceFileReads.some(({ result }) => result.error)
    ? null
    : Object.fromEntries(evidenceFileReads.map(({ path, result }) => [path, result.value]))
  const unique = Array.isArray(evidence) ? [...new Set(evidence.map(item => item?.id))].sort((a, b) => a - b) : []
  const errors = [
    ...jsonReads.flatMap(result => result.error ? [result.error] : []),
    ...(contactSheetRead.error ? [contactSheetRead.error] : []),
    ...contactSheetStats.flatMap(({ result }) => result.error ? [result.error] : []),
    ...evidenceFileReads.flatMap(({ result }) => result.error ? [result.error] : []),
    ...(Array.isArray(evidence) ? await acceptanceErrors(root, summary, evidence, unitResults, searchRoots) : ['acceptance evidence must be valid JSON']),
    ...(browserResultsValid(results) ? [] : ['browser results contain failed, duplicate, missing, or incomplete tests']),
    ...(unitResultsValid(unitResults) ? [] : ['unit results contain failed or incomplete tests']),
    ...(receiptValid({ receipt, commit, unitResults, evidenceFiles }) ? [] : ['verification receipt is invalid, unbound, or does not match evidence']),
    ...(diagnostics.trim() === 'Unexpected console diagnostics: 0' ? [] : ['console diagnostics are nonempty']),
    ...(Array.isArray(failedRequests) && failedRequests.length === 0 ? [] : ['failed request diagnostics are nonempty']),
    ...(a11yEvidenceValid(a11y) ? [] : ['a11y evidence is invalid or incomplete']),
    ...(contactSheets.length === 6 && nonemptySheets.every(Boolean) ? [] : ['exactly six nonempty contact sheets are required']),
  ]
  return { ok: errors.length === 0, acceptanceIds: unique, errors }
}

const argument = name => {
  const index = process.argv.indexOf(name)
  return index === -1 ? null : process.argv[index + 1]
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const result = await verifyReviewCenterEvidence(
    argument('--root') ?? 'output/playwright/knowledge-review-center/stage-6',
    { commit: argument('--commit') },
  )
  console.log(JSON.stringify(result, null, 2))
  if (!result.ok) process.exitCode = 1
}
