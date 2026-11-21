// How the scheduler runs git and the repository's own scripts against a fix worktree that sandboxed code has touched
// (ADR 0055, Checkpoint F H2(c)/(d)), pure. The worktree's .git pointer is writable by whatever ran in the worktree, so
// it is never followed: GIT_DIR / GIT_WORK_TREE come from the gitdir the worktree verb recorded (work/worktree.json,
// outside the sandbox's writes), and core.fsmonitor / core.hooksPath are neutralised on every call.
//   repoIsolation        { gitdir, worktree } → { args: the -c arguments, env: GIT_DIR / GIT_WORK_TREE }
//   isolatedGit          (isolation?, args, env) → { args, env } of one git call; no isolation → unchanged (human path)
//   repositoryScriptEnv  the environment of the repository's hook / checker scripts: the scrubbed runner environment
//                        (no credentials), the pinned gitdir and core.fsmonitor=false through GIT_CONFIG_* for their own
//                        git calls (not core.hooksPath: the hook installer reads it)
export const ISOLATING_CONFIG = Object.freeze([['core.fsmonitor', 'false'], ['core.hooksPath', '/dev/null']])
export const ISOLATING_ARGS = Object.freeze(ISOLATING_CONFIG.flatMap(([key, value]) => ['-c', `${key}=${value}`]))

export const repoIsolation = ({ gitdir, worktree }) => ({
  args: [...ISOLATING_ARGS],
  env: { GIT_DIR: gitdir, GIT_WORK_TREE: worktree },
})

export const isolatedGit = (isolation, args, env) => (isolation
  ? { args: [...isolation.args, ...args], env: { ...env, ...isolation.env } }
  : { args, env })

export const repositoryScriptEnv = (isolation, scrubbed) => ({
  ...scrubbed, ...isolation.env, GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'core.fsmonitor', GIT_CONFIG_VALUE_0: 'false',
})
