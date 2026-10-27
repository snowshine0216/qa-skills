import { describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gitFiles } from '../../repositoryScan/gitFiles.mjs'
import { SMALL_BINARY_TIMEOUT_MS } from '../../childTimeouts.mjs'

const git = (cwd, args) => {
  const start = performance.now()
  const result = execFileSync('git', args, { cwd, timeout: SMALL_BINARY_TIMEOUT_MS })
  console.info(`fixture git ${args[0]}: ${Math.ceil(performance.now() - start)}ms`)
  return result
}

const createFixture = (root, bulkTracked) => {
  git(root, ['init', '-q'])
  const tracked = ['.gitignore', 'tracked.test.mjs', 'tracked-ignored.test.mjs', 'deleted.test.mjs', 'line\nbreak-雪.test.mjs']
  for (const path of tracked) writeFileSync(join(root, path), '')
  writeFileSync(join(root, '.gitignore'), 'ignored/\ntracked-ignored.test.mjs\n')
  git(root, ['add', '-f', '--', ...tracked])
  rmSync(join(root, 'deleted.test.mjs'))
  const directory = `bulk-${'a'.repeat(160)}`
  mkdirSync(join(root, directory))
  const bulk = Array.from({ length: 5000 }, (_, index) =>
    `${directory}/${String(index).padStart(5, '0')}-${'b'.repeat(50)}.test.mjs`)
  const finalPath = 'zz-final-eligible.test.mjs'
  for (const path of [...bulk, finalPath]) writeFileSync(join(root, path), '')
  if (bulkTracked) git(root, ['add', '--', directory, finalPath])
  writeFileSync(join(root, 'untracked.test.mjs'), '')
  mkdirSync(join(root, 'ignored'))
  writeFileSync(join(root, 'ignored/nested.test.mjs'), '')
  return { tracked, bulk, finalPath }
}

describe('Git inventory for repository scan gates', () => {
  it.each([true, false])('returns complete >1MiB listings with bulk tracked=%s', (bulkTracked) => {
    const root = mkdtempSync(join(tmpdir(), 'repository-scan-'))
    try {
      const { tracked, bulk, finalPath } = createFixture(root, bulkTracked)
      const bytes = Buffer.byteLength(`${bulk.join('\0')}\0`)
      expect(bytes).toBeGreaterThan(1024 * 1024)
      console.info(`fixture pathname listing: ${bytes} bytes`)
      const indexed = gitFiles(root)
      expect(new Set(indexed)).toEqual(new Set(bulkTracked ? [...tracked, ...bulk, finalPath] : tracked))
      const complete = gitFiles(root, { includeUntracked: true })
      expect(complete).toContain(finalPath)
      expect(complete).toHaveLength(5007)
      expect(new Set(complete)).toEqual(new Set([...tracked, ...bulk, finalPath, 'untracked.test.mjs']))
      expect(complete).not.toContain('ignored/nested.test.mjs')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
