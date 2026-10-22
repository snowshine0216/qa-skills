import { afterEach, expect, it } from 'vitest'
import { chmod, mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { writeFileAtomic } from '../json-io.mjs'

const roots = []
afterEach(async () => Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))))
async function directory() {
  const root = await mkdtemp(join(tmpdir(), 'private-atomic-'))
  roots.push(root)
  return root
}
it('creates and replaces private text without widening access or leaving temporary bytes', async () => {
  const root = await directory()
  const target = join(root, 'record.md')
  await writeFileAtomic(target, 'First observation.', 'utf8', { mode: 0o600 })
  expect((await stat(target)).mode & 0o777).toBe(0o600)
  await chmod(target, 0o644)
  await writeFileAtomic(target, 'Second observation.', 'utf8', { mode: 0o600 })
  expect((await stat(target)).mode & 0o777).toBe(0o600)
  expect(await readFile(target, 'utf8')).toBe('Second observation.')
  expect(await readdir(root)).toEqual(['record.md'])
})
it('cleans private temporary bytes when atomic publication fails, preserving existing content', async () => {
  const root = await directory()
  const target = join(root, 'record.md')
  await mkdir(target)
  await writeFile(join(target, 'keep.txt'), 'Earlier observation.')
  await expect(writeFileAtomic(target, 'Unpublished observation.', 'utf8', { mode: 0o600 })).rejects.toThrow()
  expect(await readFile(join(target, 'keep.txt'), 'utf8')).toBe('Earlier observation.')
  expect(await readdir(root)).toEqual(['record.md'])
})
