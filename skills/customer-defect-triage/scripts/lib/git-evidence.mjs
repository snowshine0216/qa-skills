import { execFileSync } from 'node:child_process'

const runGit = (repositoryRoot, args) => execFileSync('git', args, {
  cwd: repositoryRoot, encoding: 'utf8', timeout: 10_000,
}).trim()

const lines = (text) => text ? text.split('\n').filter(Boolean) : []

export const createGitEvidence = (repositoryRoot) => ({
  commitTree: async (commit) => runGit(repositoryRoot, ['rev-parse', `${commit}^{tree}`]),
  commitParent: async (commit) => runGit(repositoryRoot, ['rev-parse', `${commit}^`]),
  changedPaths: async (commit) => lines(runGit(repositoryRoot, ['diff-tree', '--no-commit-id', '--name-only', '-r', `${commit}^`, commit])),
  entryAtCommit: async (commit, path) => {
    const line = runGit(repositoryRoot, ['ls-tree', commit, '--', path])
    const match = /^(\d+) (\w+) ([a-f0-9]{40})\t/.exec(line)
    return match ? { mode: match[1], type: match[2], oid: match[3] } : null
  },
  blobAtCommit: async (commit, path) => runGit(repositoryRoot, ['rev-parse', `${commit}:${path}`]),
  isFirstParentAncestor: async (ancestor, head) => {
    const history = lines(runGit(repositoryRoot, ['rev-list', '--first-parent', head]))
    return history.includes(ancestor)
  },
  closeoutCommits: async (squash, beforeBootstrap) => lines(runGit(repositoryRoot, ['rev-list', '--reverse', '--first-parent', `${squash}..${beforeBootstrap}`])),
  currentHead: async () => runGit(repositoryRoot, ['rev-parse', 'HEAD']),
  worktreeStatus: async () => runGit(repositoryRoot, ['status', '--porcelain']),
})
