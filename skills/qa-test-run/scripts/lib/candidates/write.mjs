import { readFile, realpath, lstat } from 'node:fs/promises'
import { resolve, relative, dirname, basename } from 'node:path'
import { createProcessMutex } from '../../../../../lib/processMutex.mjs'
import { writeFileAtomic } from '../../../../../lib/json-io.mjs'
import { assertNoLinks } from '../../../../../lib/q4-workflow/evidence/safety.mjs'
import { assertSafeMutexStorage } from '../../../../../lib/qa-plans/results/mutexStorage.mjs'
import { lintIssueReport } from '../../../../../lib/qa-plans/results/issueReport.mjs'
import { editCandidate } from './edit.mjs'
import { featureFolderKey } from '../../../../../lib/qa-plans/featureFolder.mjs'
// A candidate run lives at <feature folder>/runs/<run id> directly under the root.
const isCandidateRun = location => {
  const [feature, runs, id, ...rest] = location.split('/')
  return !rest.length && runs === 'runs' && featureFolderKey(feature) != null && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(id ?? '')
}
const findingTarget = finding => /^\[I-\d+\]\((findings\/issues\/I-\d+\.md)\)$/.exec(finding)?.[1]
async function validatedTarget({ root, runDir, finding }) {
  const boundary = await realpath(root), directory = resolve(runDir), path = resolve(directory, 'test-results.md')
  assertNoLinks(directory); assertNoLinks(path)
  const location = relative(boundary, directory)
  if (!isCandidateRun(location)) throw new Error('CANDIDATE_RUN_REQUIRED')
  const stat = await lstat(path)
  if (!stat.isFile() || stat.nlink !== 1) throw new Error('CANDIDATE_UNSAFE_TARGET')
  const target = findingTarget(finding)
  if (!target) throw new Error('CANDIDATE_FINDING_REQUIRED')
  const reportPath = assertNoLinks(resolve(directory, target)), report = await readFile(reportPath, 'utf8')
  const parsed = lintIssueReport({ text: report, filePath: reportPath })
  if (parsed.kind !== 'product (confirmed)' || parsed.seen?.n !== 3 || parsed.seen?.m !== 3) throw new Error('CANDIDATE_REPRODUCTION_REQUIRED')
  return { path, run: location.replace('/runs/', '/'), report, reportPath }
}
export async function writeCandidate(input, io = {}) {
  const target = await validatedTarget(input)
  const mutex = createProcessMutex(dirname(target.path), `${basename(target.path)}.writeback`, {
    busyLabel: 'Candidate writer active; retry', beforeAcquireAttempt: () => assertSafeMutexStorage(mutex.path),
  })
  return mutex.run(async () => {
    const text = await readFile(target.path, 'utf8')
    if (input.expectedText != null && input.expectedText !== text) throw new Error('CANDIDATE_STALE_WRITE')
    const next = editCandidate({ ...input, text, run: target.run, now: (io.clock ?? (() => new Date().toISOString()))() })
    const rechecked = await validatedTarget(input)
    if (rechecked.report !== target.report || await readFile(target.path, 'utf8') !== text) throw new Error('CANDIDATE_STALE_WRITE')
    await (io.writeFileAtomic ?? writeFileAtomic)(target.path, next)
    return { written: next !== text }
  })
}
