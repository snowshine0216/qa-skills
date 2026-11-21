// The integrity of a fix worktree against the facts the worktree verb recorded (security audit D, Checkpoint F H2(a)),
// I/O edge. Checked before every scheduler-side git call or repository script (validate, candidate, publish), in
// local-run's preflight and after each local run:
//   - the worktree's .git file and the gitdir it names are the recorded ones (git would follow a rewritten pointer to a
//     gitdir whose config runs commands);
//   - tests/wdio/node_modules matches the recorded hash (the repository checker loads its parser from there).
import { readFile, realpath } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { treeDigest } from './nodeModulesIo.mjs'

/** The .git file of the worktree and the gitdir it names (realpath). */
export const gitPointer = async (worktree) => {
  const gitFile = await readFile(join(worktree, '.git'), 'utf8')
  const named = gitFile.match(/^gitdir: (.+)$/m)?.[1]?.trim()
  return { gitFile, gitdir: named ? await realpath(resolve(worktree, named)).catch(() => null) : null }
}

/** null when the worktree matches work/worktree.json (record), else the reason. */
export const integrityError = async (c, record) => {
  if (!record) return 'no work/worktree.json: run the worktree verb first'
  if (typeof record.gitdir !== 'string' || record.gitdir === '') return 'work/worktree.json names no gitdir'
  const pointer = await gitPointer(c.worktree).catch(() => ({ gitFile: null }))
  if (pointer.gitFile !== record.gitFile || pointer.gitdir !== record.gitdir) return 'the worktree .git file or its gitdir changed since the worktree verb'
  const modules = await treeDigest(join(c.worktree, 'tests', 'wdio', 'node_modules'))
  if (modules?.digest !== record.nodeModules?.digest) return 'tests/wdio/node_modules differs from the copy the worktree verb hashed'
  return null
}
