import { mkdtemp, mkdir, readFile, readdir, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { publishImmutableArchive } from '../../lib/reviewReplay/safeArchive.mjs'

const leaf = 'a'.repeat(64)
const files = [
  { path: 'first.json', bytes: 'first\n' },
  { path: 'derived/second.json', bytes: 'second\n' },
  { path: 'third.json', bytes: 'third\n' },
]

async function root(prefix) {
  return mkdtemp(join(tmpdir(), prefix))
}

describe('safe immutable archives', () => {
  it.each(['afterPartialTemp', 'afterTempFsync'])(
    'resumes after a process-like failure at %s', async (hookName) => {
      const outputDir = await root('safe-archive-temp-crash-')
      const single = [files[0]]
      await expect(publishImmutableArchive(outputDir, 'history', leaf, single, { [hookName]() {
        throw new Error(`INJECTED_TEMP_CRASH: ${hookName}`)
      } })).rejects.toThrow(`INJECTED_TEMP_CRASH: ${hookName}`)
      const archive = join(outputDir, 'history', leaf)
      const partialNames = await readdir(archive)
      expect(partialNames).toHaveLength(1)
      expect(partialNames[0]).toMatch(/^\.archive-tmp-[0-9a-f-]{36}-[0-9a-f]{64}$/)
      await expect(readFile(join(archive, 'first.json'))).rejects.toThrow()

      await publishImmutableArchive(outputDir, 'history', leaf, single)

      expect(await readFile(join(archive, 'first.json'), 'utf8')).toBe('first\n')
      expect(await readdir(archive)).toEqual(['first.json'])
    },
  )

  it('does not overwrite a conflicting final created before atomic installation', async () => {
    const outputDir = await root('safe-archive-final-race-')
    const single = [files[0]]
    await expect(publishImmutableArchive(outputDir, 'history', leaf, single, { async afterTempFsync({ target }) {
      await writeFile(target, 'competing\n')
    } })).rejects.toThrow(/ARCHIVE_CONFLICT/)
    const archive = join(outputDir, 'history', leaf)
    expect(await readFile(join(archive, 'first.json'), 'utf8')).toBe('competing\n')
    expect((await readdir(archive)).filter((name) => name.startsWith('.archive-tmp-'))).toEqual([])
  })

  it('does not follow a competing final symlink created before atomic installation', async () => {
    const outputDir = await root('safe-archive-final-symlink-race-')
    const external = await root('safe-archive-final-symlink-external-')
    const sentinel = join(external, 'sentinel')
    await writeFile(sentinel, 'untouched')
    await expect(publishImmutableArchive(outputDir, 'history', leaf, [files[0]], { async afterTempFsync({ target }) {
      await symlink(sentinel, target)
    } })).rejects.toThrow(/UNSAFE_ARCHIVE_FILE/)
    expect(await readFile(sentinel, 'utf8')).toBe('untouched')
    const archive = join(outputDir, 'history', leaf)
    expect((await readdir(archive)).filter((name) => name.startsWith('.archive-tmp-'))).toEqual([])
  })

  it.each(['symlink', 'directory', 'unknown'])(
    'fails closed on a %s orphan temp without touching its target', async (mode) => {
      const outputDir = await root('safe-archive-hostile-temp-')
      const archive = join(outputDir, 'history', leaf)
      const external = await root('safe-archive-temp-external-')
      const sentinel = join(external, 'sentinel')
      await writeFile(sentinel, 'untouched')
      await mkdir(archive, { recursive: true })
      const name = mode === 'symlink'
        ? `.archive-tmp-00000000-0000-4000-8000-000000000000-${'a'.repeat(64)}`
        : mode === 'directory'
          ? `.archive-tmp-11111111-1111-4111-8111-111111111111-${'b'.repeat(64)}`
          : '.archive-tmp-unknown'
      if (mode === 'symlink') await symlink(sentinel, join(archive, name))
      else if (mode === 'directory') await mkdir(join(archive, name))
      else await writeFile(join(archive, name), 'unknown')

      await expect(publishImmutableArchive(outputDir, 'history', leaf, [files[0]])).rejects.toThrow(/UNSAFE_ARCHIVE|ARCHIVE_UNEXPECTED/)
      expect(await readFile(sentinel, 'utf8')).toBe('untouched')
    },
  )

  it.each(files.map(({ path }) => path))('resumes after a crash following row %s', async (failedAfter) => {
    const outputDir = await root('safe-archive-crash-')
    await expect(publishImmutableArchive(outputDir, 'history', leaf, files, { afterRow(path) {
      if (path === failedAfter) throw new Error(`INJECTED_ARCHIVE_CRASH: ${path}`)
    } })).rejects.toThrow(`INJECTED_ARCHIVE_CRASH: ${failedAfter}`)

    const archive = await publishImmutableArchive(outputDir, 'history', leaf, files)
    expect(await readFile(join(archive, 'first.json'), 'utf8')).toBe('first\n')
    expect(await readFile(join(archive, 'derived', 'second.json'), 'utf8')).toBe('second\n')
    expect(await readFile(join(archive, 'third.json'), 'utf8')).toBe('third\n')
  })

  it('completes a manually created partial leaf with matching bytes', async () => {
    const outputDir = await root('safe-archive-partial-')
    const archive = join(outputDir, 'history', leaf)
    await mkdir(archive, { recursive: true })
    await writeFile(join(archive, 'first.json'), 'first\n')

    await publishImmutableArchive(outputDir, 'history', leaf, files)

    expect((await readdir(archive)).sort()).toEqual(['derived', 'first.json', 'third.json'])
    expect(await readFile(join(archive, 'derived', 'second.json'), 'utf8')).toBe('second\n')
  })

  it('never overwrites conflicting partial bytes or fills later rows', async () => {
    const outputDir = await root('safe-archive-conflict-')
    const archive = join(outputDir, 'history', leaf)
    await mkdir(archive, { recursive: true })
    await writeFile(join(archive, 'first.json'), 'forged\n')

    await expect(publishImmutableArchive(outputDir, 'history', leaf, files)).rejects.toThrow(/ARCHIVE_CONFLICT/)
    expect(await readFile(join(archive, 'first.json'), 'utf8')).toBe('forged\n')
    await expect(readFile(join(archive, 'third.json'))).rejects.toThrow()
  })

  it('rejects unexpected partial entries before filling missing rows', async () => {
    const outputDir = await root('safe-archive-unexpected-')
    const archive = join(outputDir, 'history', leaf)
    await mkdir(archive, { recursive: true })
    await writeFile(join(archive, 'first.json'), 'first\n')
    await writeFile(join(archive, 'rogue'), 'unexpected\n')

    await expect(publishImmutableArchive(outputDir, 'history', leaf, files)).rejects.toThrow(/ARCHIVE_UNEXPECTED_ENTRY/)
    await expect(readFile(join(archive, 'third.json'))).rejects.toThrow()
  })
})
