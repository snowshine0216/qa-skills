import { access, readFile } from 'node:fs/promises'
import { join } from 'node:path'

export const designVersion = '2026-08-04-v1'
export const matrixProjects = Object.freeze(Array.from({ length: 9 }, (_, index) => `MX-${String(index + 1).padStart(2, '0')}`))
export const expectedKnowledgeOpsIds = Object.freeze([
  'PW-A11Y-001', 'PW-A11Y-002', 'PW-A11Y-003', 'PW-A11Y-004', 'PW-ACT-001',
  'PW-DETAIL-001', 'PW-DETAIL-002', 'PW-DETAIL-003', 'PW-DETAIL-004', 'PW-DETAIL-005',
  'PW-DIAG-001', 'PW-ERR-001', 'PW-ERR-002',
  ...Array.from({ length: 14 }, (_, index) => `PW-EVAL-${String(index + 1).padStart(3, '0')}`),
  'PW-FEED-001', 'PW-FEED-002', 'PW-FEED-003', 'PW-FEED-INV-001', 'PW-FEED-INV-002',
  'PW-HELP-001', 'PW-HELP-002',
  ...Array.from({ length: 7 }, (_, index) => `PW-INV-${String(index + 1).padStart(3, '0')}`),
  'PW-MODAL-001', 'PW-MODAL-002', 'PW-REF-001', 'PW-REF-002', 'PW-REF-003',
  'PW-RESP-001', 'PW-RESP-002', 'PW-RESP-003',
  ...Array.from({ length: 4 }, (_, index) => `PW-RET-${String(index + 1).padStart(3, '0')}`),
  ...Array.from({ length: 9 }, (_, index) => `PW-REV-${String(index + 1).padStart(3, '0')}`),
  'PW-SEC-001', 'PW-SEC-002', 'PW-SHELL-001', 'PW-SHELL-002', 'PW-SHELL-003',
  ...Array.from({ length: 8 }, (_, index) => `PW-SYNC-${String(index + 1).padStart(3, '0')}`),
  'PW-SYSTEM-001', 'PW-SYSTEM-002', 'PW-SYSTEM-003', 'PW-THEME-001', 'PW-THEME-002',
].sort())

export const representativeScreenshots = Object.freeze([
  'production/stage-1-shell-MX-01.png',
  'production/stage-1-shell-MX-02.png',
  'production/stage-2-inventory-MX-04.png',
  'production/stage-2-exact-manifest-MX-01.png',
  'production/stage-3-active-request-MX-01.png',
  'production/stage-4-blocked-detail-MX-04.png',
  'production/stage-5-phase45-dossier-MX-07.png',
  'production/stage-5-exact-json-MX-09.png',
  'production/stage-6-retrieval-results-MX-06.png',
  'production/stage-6-feedback-success-MX-04.png',
  'production/stage-6-unified-activity-MX-08.png',
])

const unique = values => [...new Set(values)].sort()
const expectedPairs = () => expectedKnowledgeOpsIds.flatMap(id => matrixProjects.map(project => `${id}:${project}`))

export const summarizeEvidence = results => {
  const finalResults = results.filter(result => result.retry === 0)
  const passedPairs = new Set(finalResults.filter(result => result.status === 'passed').map(result => `${result.id}:${result.project}`))
  const observedIds = unique(finalResults.map(result => result.id).filter(Boolean))
  const observedProjects = unique(finalResults.map(result => result.project).filter(project => matrixProjects.includes(project)))
  const missingPairs = expectedPairs().filter(pair => !passedPairs.has(pair))
  const unexpectedIds = observedIds.filter(id => !expectedKnowledgeOpsIds.includes(id))
  const retries = results.filter(result => result.retry > 0)
  return Object.freeze({
    complete: missingPairs.length === 0 && unexpectedIds.length === 0 && retries.length === 0,
    expected_id_count: expectedKnowledgeOpsIds.length,
    observed_id_count: observedIds.length,
    expected_result_count: expectedKnowledgeOpsIds.length * matrixProjects.length,
    passed_result_count: passedPairs.size,
    projects: observedProjects,
    missing_pairs: missingPairs,
    unexpected_ids: unexpectedIds,
    retry_count: retries.length,
  })
}

const readable = async path => access(path).then(() => true, () => false)

export const verifyEvidenceDirectory = async root => {
  const results = JSON.parse(await readFile(join(root, 'results.json'), 'utf8'))
  const version = (await readFile(join(root, 'design-version.txt'), 'utf8')).trim()
  const consoleText = await readFile(join(root, 'console.txt'), 'utf8')
  const failedRequests = JSON.parse(await readFile(join(root, 'failed-requests.json'), 'utf8'))
  const review = await readFile(join(root, 'review-summary.md'), 'utf8')
  const missingScreenshots = []
  for (const path of representativeScreenshots) if (!await readable(join(root, path))) missingScreenshots.push(path)
  const errors = [
    ...(version === designVersion ? [] : [`design version is ${version}`]),
    ...(results.status === 'passed' && results.summary?.complete ? [] : ['matrix result is incomplete or failed']),
    ...(consoleText.includes('Unexpected console diagnostics: 0') ? [] : ['console diagnostics are not clean']),
    ...(failedRequests.length === 0 ? [] : ['failed requests were recorded']),
    ...(representativeScreenshots.every(path => review.includes(path)) ? [] : ['review summary omits representative screenshots']),
    ...missingScreenshots.map(path => `missing screenshot ${path}`),
  ]
  return Object.freeze({ valid: errors.length === 0, errors, results })
}
