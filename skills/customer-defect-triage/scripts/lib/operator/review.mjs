import { chmod, lstat, mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'
import { clock, required } from '../stage4/options.mjs'
import { writeExclusiveFile } from '../stageEntry/persist.mjs'
import { PRODUCTION_APPROVER } from '../stageTrust/contract.mjs'
import { buildOperatorApproval } from './approval.mjs'
import { requireProductionDirectory, validateOperatorDirectory } from './directory.mjs'

export const loadDirectoryBytes = async (runtime, path) => {
  const bytes = await runtime.readText(path)
  if (bytes == null) throw new Error(`Operator directory not found: ${path}`)
  return { bytes, document: validateOperatorDirectory(JSON.parse(bytes)) }
}

const protectParent = async (path) => {
  const directory = dirname(path)
  await mkdir(directory, { recursive: true, mode: 0o700 })
  await chmod(directory, 0o700)
  const stat = await lstat(directory)
  if ((stat.mode & 0o777) !== 0o700) throw new Error('Operator approval parent must be 0700')
}

export const runOperatorReview = async (args, runtime) => {
  const options = required(args, ['--directory', '--approval', '--approved-by'],
    'review-operator-directory requires --directory <path> --approval <path> --approved-by xuyin')
  if (options['--approved-by'] !== PRODUCTION_APPROVER) {
    throw new Error(`review-operator-directory --approved-by must be ${PRODUCTION_APPROVER}`)
  }
  const { bytes, document } = await loadDirectoryBytes(runtime, options['--directory'])
  requireProductionDirectory(document)
  const approval = buildOperatorApproval({
    directory: document,
    directoryBytes: bytes,
    candidateCommit: runtime.currentCommit(),
    candidateTree: runtime.currentTree(),
    approvedAt: clock(runtime),
  })
  await protectParent(options['--approval'])
  await writeExclusiveFile(options['--approval'], `${JSON.stringify(approval, null, 2)}\n`, 0o400)
  return { path: options['--approval'], document: approval }
}
