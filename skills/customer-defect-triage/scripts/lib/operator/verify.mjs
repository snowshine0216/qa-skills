import { join } from 'node:path'
import { sha256 } from '../sha256.mjs'
import { required } from '../stage4/options.mjs'
import { writeJson } from '../stage4/persist.mjs'
import { bindApprovedDirectory } from './approval.mjs'
import { loadDirectoryBytes } from './review.mjs'
import { replayOperatorTransitions } from './transitions.mjs'

const requireValue = (value, label, path) => {
  if (value == null) throw new Error(`${label} not found: ${path}`)
  return value
}

const bindOrCount = ({ directory, approval, directoryBytes }) => {
  try {
    bindApprovedDirectory({ directory, approval, directoryBytes })
    return { directoryApproved: true, approvalHashMismatchCount: 0 }
  } catch {
    return { directoryApproved: false, approvalHashMismatchCount: 1 }
  }
}

const verificationDocument = (runtime, bound, replayed, hashes) => {
  const residualFindingCount = replayed.residualFindingCount
    + bound.approvalHashMismatchCount
    + replayed.newCommandBypassCount
    + replayed.sameCommandSubstitutionCount
    + replayed.routineChannelNameCount
  return {
    schemaVersion: 'customer-defect-triage/operator-directory-verification/v1',
    candidateCommit: runtime.currentCommit(),
    candidateTree: runtime.currentTree(),
    status: residualFindingCount === 0 ? 'green' : 'red',
    residualFindingCount,
    metrics: { caseCount: hashes.caseCount },
    approvalHashMismatchCount: bound.approvalHashMismatchCount,
    newCommandBypassCount: replayed.newCommandBypassCount,
    sameCommandSubstitutionCount: replayed.sameCommandSubstitutionCount,
    routineChannelNameCount: replayed.routineChannelNameCount,
    directoryApproved: bound.directoryApproved,
    directorySha256: hashes.directorySha256,
    approvalSha256: hashes.approvalSha256,
  }
}

export const runOperatorVerify = async (args, runtime) => {
  const options = required(args, ['--directory', '--approval', '--fixture', '--output-dir'],
    'verify-operator-directory requires --directory <path> --approval <path> --fixture <path> --output-dir <dir>')
  const [{ bytes, document }, approvalBytes, fixture] = await Promise.all([
    loadDirectoryBytes(runtime, options['--directory']),
    runtime.readText(options['--approval']),
    runtime.readJson(options['--fixture']),
  ])
  requireValue(approvalBytes, 'Operator approval', options['--approval'])
  requireValue(fixture, 'Fixture', options['--fixture'])
  const approval = JSON.parse(approvalBytes)
  const bound = bindOrCount({ directory: document, approval, directoryBytes: bytes })
  const replayed = replayOperatorTransitions({
    directory: document, approval, directoryBytes: bytes, fixture,
  })
  const result = verificationDocument(runtime, bound, replayed, {
    directorySha256: sha256(bytes),
    approvalSha256: sha256(approvalBytes),
    caseCount: (fixture.cases ?? []).length,
  })
  if (result.status !== 'green') throw new Error('operator directory verification is not green')
  const path = join(options['--output-dir'], 'result.json')
  await writeJson(path, result)
  return { path, document: result }
}
