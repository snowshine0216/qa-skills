// The integrity of the fix worktree's copied tests/wdio/node_modules (security audit D), I/O edge: one sha256 over
// every entry (relative path, type, content hash or link target), in path order. The worktree verb records it;
// local-run refuses when the tree differs (an edited dependency would run as the user).
import { createHash } from 'node:crypto'
import { lstat, readdir, readFile, readlink } from 'node:fs/promises'
import { join } from 'node:path'

const sha256 = (data) => createHash('sha256').update(data).digest('hex')

const entries = async (root, rel = '') => {
  const names = (await readdir(join(root, rel))).toSorted()
  const nested = await Promise.all(names.map(async (name) => {
    const path = rel ? `${rel}/${name}` : name
    const stat = await lstat(join(root, path))
    if (stat.isSymbolicLink()) return [`${path}\0link\0${await readlink(join(root, path))}`]
    if (stat.isDirectory()) return entries(root, path)
    return [`${path}\0file\0${sha256(await readFile(join(root, path)))}`]
  }))
  return nested.flat()
}

/** @returns {Promise<{ files: number, digest: string } | null>} null when the folder is missing */
export const treeDigest = async (dir) => {
  try {
    const list = await entries(dir)
    return { files: list.length, digest: `sha256:${sha256(list.join('\n'))}` }
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}
