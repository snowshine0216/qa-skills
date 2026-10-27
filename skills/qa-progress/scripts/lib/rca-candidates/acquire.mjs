import { mkdirSync } from 'node:fs'
import { withStoreLockAsync } from '../../../../../lib/q4-workflow/evidence/atomic.mjs'
import { candidateRequest } from './request.mjs'
import { candidateRoot, captureDirectory, capturePaths } from './storage.mjs'
import { captureCandidates } from './capture.mjs'
import { registerCapture } from './intake.mjs'
export async function acquireCandidates(input, options = {}, dependencies = {}) {
  const parsed = candidateRequest(input), root = candidateRoot(options)
  const directory = captureDirectory(root, parsed.request.captureId), paths = capturePaths(root, directory)
  const deps = { clock: () => new Date().toISOString(), ...dependencies }
  mkdirSync(directory, { recursive: true })
  return withStoreLockAsync(directory, async () => {
    const capture = await captureCandidates(root, paths, parsed, options, deps)
    const intake = await registerCapture(root, paths, capture, parsed, deps)
    return { schema: 'qa-progress-rca-result/v1', exitCode: capture.receipt.status === 'complete' && intake.status === 'indexed' ? 0 : 3,
      captureStatus: capture.receipt.status, intakeStatus: intake.status, replay: capture.replay,
      capturePath: paths.capturePath, snapshot: capture.receipt.snapshot,
      receiptPath: paths.receiptPath, manifest: intake.manifest, intakeReceipt: intake.attempt,
      dbPath: intake.dbPath, qualification: 'Current-selector snapshot; RCA work and posted totals are unrecorded.' }
  })
}
