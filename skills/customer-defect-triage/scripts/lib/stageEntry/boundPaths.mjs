import { lstat, realpath } from 'node:fs/promises'
import { join, relative, resolve, sep } from 'node:path'
import { fail } from './fail.mjs'

export const isRelativeContract = (value) => typeof value === 'string'
  && value.length > 0 && !value.startsWith('/') && !value.split('/').includes('..')

export const assertInsideRoot = (root, target) => {
  const path = relative(resolve(root), resolve(target))
  if (path.startsWith(`..${sep}`) || path === '..') fail('PATH_OUTSIDE_ALLOWED_ROOT')
  return resolve(target)
}

export const assertNoSymlinkComponents = async (root, target) => {
  assertInsideRoot(root, target)
  const rel = relative(resolve(root), resolve(target))
  let current = resolve(root)
  for (const part of rel.split(sep).filter(Boolean)) {
    current = join(current, part)
    if ((await lstat(current)).isSymbolicLink()) fail('SYMLINKED_BOUND_PATH')
  }
}

export const resolveBoundAbsolute = async (root, target) => {
  await assertNoSymlinkComponents(root, target)
  const canonicalRoot = await realpath(root)
  const canonical = await realpath(target)
  const path = relative(canonicalRoot, canonical)
  if (path.startsWith(`..${sep}`) || path === '..') fail('PATH_OUTSIDE_ALLOWED_ROOT')
  return canonical
}

export const resolveBoundRelative = async (repositoryRoot, relativePath) => {
  if (!isRelativeContract(relativePath)) fail('PATH_OUTSIDE_ALLOWED_ROOT')
  return resolveBoundAbsolute(repositoryRoot, join(repositoryRoot, relativePath))
}
