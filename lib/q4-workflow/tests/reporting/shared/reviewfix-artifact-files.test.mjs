import { expect, test } from 'vitest'
import { mkdtempSync, realpathSync, rmSync, readFileSync, writeFileSync, statSync, symlinkSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { digestBytes } from '../../../evidence/codec.mjs'
import * as weekly from '../../../../../skills/weekly-alignment/scripts/lib/cli/io.mjs'
import * as monthly from '../../../../../skills/monthly-scorecard/scripts/lib/cli/io.mjs'

const directory = () => realpathSync(mkdtempSync(join(tmpdir(), 'q4-reviewfix-artifacts-')))
test.each([['weekly', weekly], ['monthly', monthly]])('%s publication preserves literal bytes, modes and immutable conflict', async (kind, api) => {
  const root = directory(), markdown = 'Supplied prose: 中文 café �\n'
  const snapshot = { phase: 'draft', documents: { [kind]: { markdown }, detail: { markdown: 'Shared detail\n' } } }
  const result = { id: kind + '-report', revisionId: 'head', resultRevisionId: 'result', snapshot }
  const before = structuredClone(result)
  try {
    const published = await api.publishArtifacts(result, root)
    expect(Object.keys(published)).toEqual(['context', kind, 'detail'])
    expect(published[kind]).toBe(join(root, result.id, 'result', kind + '.md'))
    expect(readFileSync(published[kind]).equals(Buffer.from(markdown))).toBe(true)
    expect(readFileSync(published.context).equals(Buffer.from(JSON.stringify(snapshot, null, 2) + '\n'))).toBe(true)
    expect(statSync(published[kind]).mode & 0o777).toBe(0o600)
    expect(statSync(join(root, result.id, 'result')).mode & 0o777).toBe(0o700)
    expect(await api.publishArtifacts(result, root)).toEqual(published)
    const corrupt = Buffer.from(markdown); corrupt[corrupt.indexOf(Buffer.from('�'))] = 0xff
    writeFileSync(published[kind], corrupt)
    await expect(api.publishArtifacts(result, root)).rejects.toThrow('ARTIFACT_CONFLICT')
    expect(readFileSync(published[kind]).equals(corrupt)).toBe(true)
    expect(result).toEqual(before)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test.each([['weekly', weekly], ['monthly', monthly]])('%s authored-file loading binds raw bytes and blocks escapes/links', async (kind, api) => {
  const root = directory(), markdown = 'Supplied Unicode � 中文\n', bytes = Buffer.from(markdown)
  const authored = { [kind]: { path: 'main.md', sha256: digestBytes(bytes) }, detail: { markdown: 'inline' }, origin: { kind: 'supplied' } }
  const before = structuredClone(authored)
  try {
    writeFileSync(join(root, 'main.md'), bytes)
    expect(await api.loadAuthoredFiles(authored, root)).toEqual({ ...authored, [kind]: { ...authored[kind], markdown } })
    expect(authored).toEqual(before)
    await expect(api.loadAuthoredFiles({ ...authored, [kind]: { ...authored[kind], path: '../escape.md' } }, root)).rejects.toThrow('UNSAFE_AUTHORING_PATH')
    symlinkSync(join(root, 'main.md'), join(root, 'link.md'))
    await expect(api.loadAuthoredFiles({ ...authored, [kind]: { ...authored[kind], path: 'link.md' } }, root)).rejects.toThrow('UNSAFE_SYMLINK')
    writeFileSync(join(root, 'main.md'), Buffer.from([0xff]))
    await expect(api.loadAuthoredFiles(authored, root)).rejects.toThrow('INVALID_DOCUMENT_DIGEST')
    expect(await api.publishArtifacts({}, root)).toEqual({})
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('weekly accepts absent authored value; monthly preserves required authored object', async () => {
  expect(await weekly.loadAuthoredFiles(undefined, '/unused')).toBeUndefined()
  await expect(monthly.loadAuthoredFiles(undefined, '/unused')).rejects.toThrow(TypeError)
})
