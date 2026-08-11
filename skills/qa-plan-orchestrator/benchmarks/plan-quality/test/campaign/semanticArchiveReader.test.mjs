import { createHash } from 'node:crypto'
import { cp, link, lstat, mkdir, mkdtemp, readFile, readdir, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createSemanticArchiveReader } from '../../lib/campaign/semanticArchiveReader.mjs'

const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const identity = Object.freeze({ campaign: 'golden-backtest-v1', case_id: 'BCVE-6124', lane: 'cutoff_clean', trial: 1, attempt: 1 })
const judge = 'generated-vs-golden'
const role = 'qa-plan-comparator'

const fixture = async () => {
  const root = await mkdtemp(join(tmpdir(), 'semantic-archive-reader-'))
  const destination = join(root, 'archive')
  await mkdir(join(destination, 'nested'), { recursive: true })
  const result = `${JSON.stringify({ role, verdicts: { 'golden-1': 'covered' } })}\n`
  await writeFile(join(destination, 'result.json'), result)
  await writeFile(join(destination, 'nested', 'manifest.json'), '{"status":"complete"}\n')
  const files = [
    { relativePath: 'nested/manifest.json', bytes: await readFile(join(destination, 'nested', 'manifest.json')) },
    { relativePath: 'result.json', bytes: Buffer.from(result) },
  ]
  const directoryDigest = hash(files.map(file => `${file.relativePath}\0${file.bytes.toString('base64')}\0`).join(''))
  const receipt = { schema_version: 1, issuer: 'plan-quality-semantic-archive', status: 'issued', identity, judge, run: 1, role, source: '/canonical/source', destination, source_digest: directoryDigest, destination_digest: directoryDigest, created: true, no_replace: true, artifact: { path: join(destination, 'result.json'), digest: hash(result) } }
  return { root, destination, receipt }
}

const reader = () => createSemanticArchiveReader({
  fs: { readdir: (path, options) => import('node:fs/promises').then(fs => fs.readdir(path, options)), readFile, lstat: path => import('node:fs/promises').then(fs => fs.lstat(path)), realpath: path => import('node:fs/promises').then(fs => fs.realpath(path)) },
  hashBytes: hash,
  hashDirectorySnapshot: files => hash(files.map(file => `${file.relativePath}\0${file.bytes.toString('base64')}\0`).join('')),
})

describe('semantic archive reader', () => {
  it('captures, validates, and deeply freezes one byte-backed archive snapshot', async () => {
    const sample = await fixture()
    try {
      const snapshot = await reader().readSemanticArchive({ destination: sample.destination, receipt: sample.receipt, identity, judge, run: 1, expectedVerdictIds: ['golden-1'] })
      expect(snapshot.results.verdicts['golden-1']).toBe('covered')
      expect(snapshot.files).toHaveLength(2)
      expect(Object.isFrozen(snapshot)).toBe(true)
      expect(Object.isFrozen(snapshot.files[0])).toBe(true)
      expect(Object.isFrozen(snapshot.results.verdicts)).toBe(true)
    } finally { await rm(sample.root, { recursive: true, force: true }) }
  })

  it.each([
    ['removed', async sample => rm(join(sample.destination, 'nested', 'manifest.json'))],
    ['added', async sample => writeFile(join(sample.destination, 'added.json'), '{}')],
    ['modified', async sample => writeFile(join(sample.destination, 'nested', 'manifest.json'), '{"changed":true}')],
  ])('rejects %s archive bytes against its issued digest', async (_label, mutate) => {
    const sample = await fixture()
    try {
      await mutate(sample)
      await expect(reader().readSemanticArchive({ destination: sample.destination, receipt: sample.receipt, identity, judge, run: 1, expectedVerdictIds: ['golden-1'] })).rejects.toThrow(/digest|archive/i)
    } finally { await rm(sample.root, { recursive: true, force: true }) }
  })

  it('rejects a changed result artifact digest and wrong semantic coordinates', async () => {
    const sample = await fixture()
    try {
      await expect(reader().readSemanticArchive({ destination: sample.destination, receipt: { ...sample.receipt, artifact: { ...sample.receipt.artifact, digest: 'b'.repeat(64) } }, identity, judge, run: 1, expectedVerdictIds: ['golden-1'] })).rejects.toThrow(/artifact/i)
      await expect(reader().readSemanticArchive({ destination: sample.destination, receipt: sample.receipt, identity: { ...identity, attempt: 2 }, judge, run: 1, expectedVerdictIds: ['golden-1'] })).rejects.toThrow(/identity/i)
      await expect(reader().readSemanticArchive({ destination: sample.destination, receipt: { ...sample.receipt, role: 'qa-gap-analyzer' }, identity, judge, run: 1, expectedVerdictIds: ['golden-1'] })).rejects.toThrow(/role/i)
    } finally { await rm(sample.root, { recursive: true, force: true }) }
  })

  it('rejects unexpected, missing, or duplicate expected verdict IDs', async () => {
    const sample = await fixture()
    try {
      await expect(reader().readSemanticArchive({ destination: sample.destination, receipt: sample.receipt, identity, judge, run: 1, expectedVerdictIds: ['golden-1', 'missing'] })).rejects.toThrow(/verdict/i)
      await expect(reader().readSemanticArchive({ destination: sample.destination, receipt: sample.receipt, identity, judge, run: 1, expectedVerdictIds: ['golden-1', 'golden-1'] })).rejects.toThrow(/verdict/i)
    } finally { await rm(sample.root, { recursive: true, force: true }) }
  })

  it.each([
    ['hard links', async sample => link(join(sample.destination, 'result.json'), join(sample.destination, 'result-copy.json'))],
    ['ancestor symlinks', async sample => symlink(sample.destination, join(sample.root, 'redirect'))],
  ])('rejects %s before snapshot trust', async (_label, mutate) => {
    const sample = await fixture()
    try {
      await mutate(sample)
      const destination = _label === 'ancestor symlinks' ? join(sample.root, 'redirect') : sample.destination
      await expect(reader().readSemanticArchive({ destination, receipt: { ...sample.receipt, destination }, identity, judge, run: 1, expectedVerdictIds: ['golden-1'] })).rejects.toThrow(/symlink|hard.link|redirected/i)
    } finally { await rm(sample.root, { recursive: true, force: true }) }
  })

  it('reads each archive file once and rejects same-name mutation between traversals', async () => {
    const sample = await fixture(); const reads = new Map()
    const fs = {
      readdir,
      lstat: path => lstat(path, { bigint: true }),
      realpath,
      readFile: async path => {
        reads.set(path, (reads.get(path) ?? 0) + 1)
        const bytes = await readFile(path)
        if (path.endsWith('result.json')) await writeFile(join(sample.destination, 'nested', 'manifest.json'), '{"changed":true}\n')
        return bytes
      },
    }
    const injected = createSemanticArchiveReader({ fs, hashBytes: hash, hashDirectorySnapshot: files => hash(files.map(file => `${file.relativePath}\0${file.bytes.toString('base64')}\0`).join('')) })
    try {
      await expect(injected.readSemanticArchive({ destination: sample.destination, receipt: sample.receipt, identity, judge, run: 1, expectedVerdictIds: ['golden-1'] })).rejects.toThrow(/changed/i)
      expect([...reads.values()]).toEqual([1, 1])
    } finally { await rm(sample.root, { recursive: true, force: true }) }
  })

  it.each([
    ['missing identity', args => ({ ...args, identity: null })],
    ['missing judge', args => ({ ...args, judge: null })],
    ['missing run', args => ({ ...args, run: null })],
    ['missing role', args => ({ ...args, receipt: { ...args.receipt, role: undefined } })],
    ['redundant artifact alias', args => ({ ...args, receipt: { ...args.receipt, artifact: { ...args.receipt.artifact, path: `${args.destination}/nested/../result.json` } } })],
  ])('rejects %s semantic coordinates', async (_label, mutate) => {
    const sample = await fixture()
    try {
      const args = mutate({ destination: sample.destination, receipt: sample.receipt, identity, judge, run: 1, expectedVerdictIds: ['golden-1'] })
      await expect(reader().readSemanticArchive(args)).rejects.toThrow(/identity|judge|role|artifact|match/i)
    } finally { await rm(sample.root, { recursive: true, force: true }) }
  })
})
