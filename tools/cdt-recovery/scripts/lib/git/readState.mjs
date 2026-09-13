const text = value => String(value?.stdout ?? value ?? '')
const run = async (git, root, args) => text(await git(['-C', root, ...args]))
const bytes = value => {
  const output = value?.stdout ?? value ?? ''
  return Buffer.isBuffer(output) ? Buffer.from(output) : Buffer.from(String(output))
}

export const readState = async ({ git, readPr, root, prNumber }) => {
  const [headBranch, headSha, worktreeStatus, pr] = await Promise.all([
    run(git, root, ['branch', '--show-current']),
    run(git, root, ['rev-parse', 'HEAD']),
    run(git, root, ['status', '--porcelain=v1', '--untracked-files=all']),
    prNumber === null || prNumber === undefined ? null : readPr(prNumber),
  ])
  return {
    headBranch: headBranch.trim(),
    headSha: headSha.trim(),
    worktreeStatus,
    pr,
  }
}

export const readCommittedHandoff = async ({ git, root, commitSha, path }) => {
  const [commit, tree, content] = await Promise.all([
    git(['-C', root, 'rev-parse', `${commitSha}^{commit}`]),
    git(['-C', root, 'rev-parse', `${commitSha}^{tree}`]),
    git(['-C', root, 'show', `${commitSha}:${path}`]),
  ])
  return {
    commitSha: text(commit).trim(),
    treeSha: text(tree).trim(),
    contentBytes: bytes(content),
  }
}
