import { mkdir, mkdtemp, readFile, writeFile as fsWriteFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { publishGeneration } from '../lib/source-publication.mjs'

describe('publishGeneration', () => {
  it('keeps the last-known-good manifest when a crash occurs before the manifest rename', async () => {
    const root = await mkdtemp(join(tmpdir(), 'source-publication-'))
    await fsWriteFile(join(root, 'manifest.json'), '{"generation":"generations/good"}\n')
    await expect(publishGeneration({ outputDir: root, generation: 'generations/candidate', files: { 'ok.json': '{"ok":true}\n' } }, {
      beforeManifestRename: async () => { throw new Error('crash before rename') },
    })).rejects.toThrow('crash before rename')
    expect(await readFile(join(root, 'manifest.json'), 'utf8')).toBe('{"generation":"generations/good"}\n')
    expect(await readFile(join(root, 'generations/candidate', 'ok.json'), 'utf8')).toBe('{"ok":true}\n')
  })

  it('does not expose a partially-written candidate when generation rename crashes', async () => {
    const root = await mkdtemp(join(tmpdir(), 'source-generation-crash-'))
    await fsWriteFile(join(root, 'manifest.json'), '{"generation":"generations/good"}\n')
    await expect(publishGeneration({ outputDir: root, generation: 'generations/candidate', files: { 'ok.json': '{"ok":true}\n' } }, {
      beforeGenerationRename: async () => { throw new Error('crash before generation rename') },
    })).rejects.toThrow('crash before generation rename')
    expect(await readFile(join(root, 'manifest.json'), 'utf8')).toBe('{"generation":"generations/good"}\n')
    expect(await readFile(join(root, 'generations', 'candidate', 'ok.json'), 'utf8').catch(() => null)).toBeNull()
  })

  it('rejects a staged artifact whose write dependency drops bytes before generation rename', async () => {
    const root = await mkdtemp(join(tmpdir(), 'source-write-fault-'))
    await fsWriteFile(join(root, 'manifest.json'), '{"generation":"generations/good"}\n')
    await expect(publishGeneration({ outputDir: root, generation: 'generations/candidate', files: { 'ok.json': '{"ok":true}\n' } }, {
      writeFile: async (path, content) => path.endsWith('ok.json') ? undefined : fsWriteFile(path, content),
    })).rejects.toThrow('Staged generation is incomplete')
    expect(await readFile(join(root, 'manifest.json'), 'utf8')).toBe('{"generation":"generations/good"}\n')
  })

  it('rejects a staged artifact whose write dependency corrupts bytes before generation rename', async () => {
    const root = await mkdtemp(join(tmpdir(), 'source-write-corruption-'))
    await fsWriteFile(join(root, 'manifest.json'), '{"generation":"generations/good"}\n')
    await expect(publishGeneration({ outputDir: root, generation: 'generations/candidate', files: { 'ok.json': '{"ok":true}\n' } }, {
      writeFile: async (path, content) => path.endsWith('ok.json') ? fsWriteFile(path, '{"ok":false}\n') : fsWriteFile(path, content),
    })).rejects.toThrow('Staged generation differs')
    expect(await readFile(join(root, 'manifest.json'), 'utf8')).toBe('{"generation":"generations/good"}\n')
  })

  it('rejects an incomplete pre-existing generation instead of replacing it', async () => {
    const root = await mkdtemp(join(tmpdir(), 'source-existing-generation-'))
    await fsWriteFile(join(root, 'manifest.json'), '{"generation":"generations/good"}\n')
    await mkdir(join(root, 'generations', 'candidate'), { recursive: true })
    await expect(publishGeneration({ outputDir: root, generation: 'generations/candidate', files: { 'ok.json': '{"ok":true}\n' } }))
      .rejects.toThrow('Existing generation is incomplete')
    expect(await readFile(join(root, 'manifest.json'), 'utf8')).toBe('{"generation":"generations/good"}\n')
  })
})
