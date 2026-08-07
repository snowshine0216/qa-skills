#!/usr/bin/env node
import { readFile, readdir, stat } from 'node:fs/promises'
import { isAbsolute, join, resolve } from 'node:path'
import { resolveMainWorktreeRoot } from '../../../lib/env.mjs'
import { reviewCenterAcceptanceEvidence } from './reviewCenterAcceptanceEvidence.mjs'
import { reviewCenterInteractionValid } from './a11yValidation.mjs'

const requiredArtifacts = Object.freeze(['review-summary.md', 'acceptance-evidence.json', 'results.json', 'console.txt', 'failed-requests.json', 'a11y.json', 'review-center-queue.png', 'review-center-snapshot.txt'])
const isNonemptyFile = async path => stat(path).then(item => item.isFile() && item.size > 0).catch(() => false)
const readJson = async path => JSON.parse(await readFile(path, 'utf8'))
const sourceExists = async proof => {
  if (!proof.source_file || !proof.test_title) return true
  const roots = [resolveMainWorktreeRoot({ allowFallback: true }), process.cwd()]
  for (const root of roots) {
    const source = resolve(root, proof.source_file)
    if ((await isNonemptyFile(source)) && (await readFile(source, 'utf8')).includes(proof.test_title)) return true
  }
  return false
}

const acceptanceErrors = async (root, summary, evidence) => {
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
      if (!(await sourceExists(proof))) errors.push(`Acceptance criterion ${expectedItem.id} references missing source test ${proof.source_file}: ${proof.test_title}`)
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
const targetsValid = targets => Array.isArray(targets) && targets.every(target => target?.valid === true && target.width >= 44 && target.height >= 44)
const a11yEvidenceValid = report => {
  const results = report?.results
  const reviewCenterResults = Array.isArray(results) ? results.filter(result => result?.state === 'Review Center') : []
  const requiredReviewCenterTargets = requiredViewports.every(viewport => requiredThemes.every(theme => reviewCenterResults.some(result => (
    result.viewport === viewport && result.theme === theme && Array.isArray(result.targets) && result.targets.length > 0 && targetsValid(result.targets)
  ))))
  return report?.schema_version === 6
    && report.checked_states === 78
    && Array.isArray(results) && results.length === report.checked_states
    && report.serious_or_critical === 0
    && report.maximum_horizontal_overflow_px <= 1
    && report.undersized_target_count === 0
    && results.every(result => Array.isArray(result?.serious_or_critical) && result.serious_or_critical.length === 0 && result.horizontal_overflow_px <= 1 && targetsValid(result.targets ?? []))
    && requiredReviewCenterTargets
    && report.interaction_valid === true
    && reviewCenterInteractionValid(report.review_center_interactions)
    && report.valid === true
}

export const verifyReviewCenterEvidence = async rootPath => {
  const parts = rootPath.split('/').filter(Boolean)
  const relativeParts = parts[0] === 'output' ? parts.slice(1) : parts
  const root = isAbsolute(rootPath)
    ? resolve(rootPath)
    : resolve(resolveMainWorktreeRoot({ allowFallback: true }), 'output', ...relativeParts)
  const missing = []
  for (const name of requiredArtifacts) {
    if (!(await isNonemptyFile(join(root, name)))) missing.push(name)
  }
  if (missing.length) return { ok: false, errors: missing.map(name => `missing ${name}`) }
  const summary = await readFile(join(root, 'review-summary.md'), 'utf8')
  const evidence = await readJson(join(root, 'acceptance-evidence.json')).catch(() => null)
  const results = await readJson(join(root, 'results.json')).catch(() => null)
  const a11y = await readJson(join(root, 'a11y.json')).catch(() => null)
  const diagnostics = await readFile(join(root, 'console.txt'), 'utf8')
  const failedRequests = await readJson(join(root, 'failed-requests.json')).catch(() => null)
  const contactSheets = await readdir(join(root, 'contact-sheets')).catch(() => [])
  const nonemptySheets = await Promise.all(contactSheets.map(name => isNonemptyFile(join(root, 'contact-sheets', name))))
  const unique = Array.isArray(evidence) ? [...new Set(evidence.map(item => item?.id))].sort((a, b) => a - b) : []
  const errors = [
    ...(Array.isArray(evidence) ? await acceptanceErrors(root, summary, evidence) : ['acceptance evidence must be valid JSON']),
    ...(browserResultsValid(results) ? [] : ['browser results contain failed, duplicate, missing, or incomplete tests']),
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
  const result = await verifyReviewCenterEvidence(argument('--root') ?? 'output/playwright/knowledge-review-center/stage-6')
  console.log(JSON.stringify(result, null, 2))
  if (!result.ok) process.exitCode = 1
}
