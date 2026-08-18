import { lstat, mkdir, realpath } from 'node:fs/promises'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { execFile as execFileCallback } from 'node:child_process'
import { promisify } from 'node:util'
import { isManagedCheckout } from '../../../../../../lib/run-trace/managedCheckout.mjs'

const execFile = promisify(execFileCallback)
const pathParts = path => path.split(sep).filter(Boolean)
const childPath = (root, path) => {
  const child = relative(root, path)
  return child && !child.startsWith('..') && !child.startsWith(sep) ? child : null
}
const worktreePaths = output => output.split('\n').filter(line => line.startsWith('worktree ')).map(line => resolve(line.slice('worktree '.length)))
const command = ({ runGit, repoRoot }, args) => runGit ? runGit(args) : execFile('git', ['-C', repoRoot, ...args]).then(result => result.stdout)
const failure = message => { throw new Error(`PRODUCTION_OUTPUT_ROOT: ${message}`) }

const regularDirectory = async ({ fs, path }) => {
  const entry = await fs.lstat(path)
  return entry.isDirectory() && !entry.isSymbolicLink()
}

const assertDirectoryChain = async ({ fs, primaryRoot, outputRoot }) => {
  const child = childPath(primaryRoot, outputRoot)
  if (!child) failure('campaign output root must be below the primary checkout')
  if (!await regularDirectory({ fs, path: primaryRoot })) failure('primary checkout is not a regular directory')
  let current = primaryRoot
  for (const part of pathParts(child)) {
    current = join(current, part)
    try {
      if (!await regularDirectory({ fs, path: current })) failure(`output root contains a symlink or non-directory: ${current}`)
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error
      await fs.mkdir(current, { recursive: false })
      if (!await regularDirectory({ fs, path: current })) failure(`output root changed while creating: ${current}`)
    }
  }
}

const resolvePrimaryRoot = async ({ repoRoot, runGit, fs }) => {
  const [listing, commonDir] = await Promise.all([
    command({ repoRoot, runGit }, ['worktree', 'list', '--porcelain']),
    command({ repoRoot, runGit }, ['rev-parse', '--path-format=absolute', '--git-common-dir']),
  ])
  const primaryRoot = dirname(resolve(commonDir.trim()))
  const matches = worktreePaths(listing).filter(path => path === primaryRoot)
  if (matches.length !== 1) failure('primary worktree layout is ambiguous')
  if (isManagedCheckout(primaryRoot)) failure('primary worktree cannot be a managed checkout')
  if (!await regularDirectory({ fs, path: primaryRoot })) failure('primary checkout is not a regular directory')
  return primaryRoot
}

export const createProductionOutputPolicy = async ({ repoRoot, campaign, requestedOutputRoot, fixtureOutputRoot, runGit, fs = { lstat, mkdir, realpath } }) => {
  if (fixtureOutputRoot) {
    const outputRoot = await fs.realpath(fixtureOutputRoot)
    return Object.freeze({ outputRoot, assertSafe: async () => { if (!await regularDirectory({ fs, path: outputRoot })) failure('fixture output root is not a regular directory') } })
  }
  if (!/^[a-z0-9][a-z0-9-]*$/i.test(campaign ?? '')) failure('campaign identifier is invalid')
  const primaryRoot = await resolvePrimaryRoot({ repoRoot, runGit, fs })
  const outputRoot = join(primaryRoot, 'output', 'plan-quality', campaign)
  if (requestedOutputRoot && resolve(requestedOutputRoot) !== outputRoot) failure('output root override must equal the primary campaign root')
  await assertDirectoryChain({ fs, primaryRoot, outputRoot })
  return Object.freeze({ outputRoot, assertSafe: () => assertDirectoryChain({ fs, primaryRoot, outputRoot }) })
}
