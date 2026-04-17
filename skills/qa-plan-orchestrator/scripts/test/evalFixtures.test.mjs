import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  checkGeneratorCodeHash,
  computeCodeHash,
  copyFixtures,
  loadManifest,
  validateManifest,
} from '../lib/evalFixtures.mjs'

async function makeTmpDir() {
  return mkdtemp(join(tmpdir(), 'eval-fixtures-test-'))
}

function sha256(content) {
  return createHash('sha256').update(content, 'utf8').digest('hex')
}

// Track tmp dirs for cleanup
let tmpDirs = []
beforeEach(() => { tmpDirs = [] })
afterEach(async () => {
  const { rm } = await import('node:fs/promises')
  await Promise.all(tmpDirs.map((d) => rm(d, { recursive: true, force: true })))
})

async function newTmp() {
  const d = await makeTmpDir()
  tmpDirs.push(d)
  return d
}

// ─── loadManifest ────────────────────────────────────────────────────────────

describe('loadManifest', () => {
  it('parses valid evidence_manifest.json', async () => {
    const dir = await newTmp()
    const manifest = {
      generated_at: '2026-04-16T10:00:00Z',
      source_ticket: 'BCIN-7289',
      generator_version: '1.0.0',
      generator_code_hash: 'abc123',
      source_files_hashed: ['scripts/lib/runPhase.mjs'],
      files: [{ path: 'context/jira_issue_BCIN-7289.md', sha256: 'deadbeef' }],
    }
    await writeFile(join(dir, 'evidence_manifest.json'), JSON.stringify(manifest), 'utf8')
    const result = await loadManifest(dir)
    expect(result.source_ticket).toBe('BCIN-7289')
    expect(result.files).toHaveLength(1)
    expect(result.files[0].path).toBe('context/jira_issue_BCIN-7289.md')
  })

  it('throws when manifest file is missing', async () => {
    const dir = await newTmp()
    await expect(loadManifest(dir)).rejects.toThrow(/evidence_manifest\.json/)
  })

  it('throws when manifest JSON is corrupt', async () => {
    const dir = await newTmp()
    await writeFile(join(dir, 'evidence_manifest.json'), 'not json!!!', 'utf8')
    await expect(loadManifest(dir)).rejects.toThrow(/corrupt|parse|JSON/i)
  })

  it('throws when manifest is missing required fields', async () => {
    const dir = await newTmp()
    await writeFile(join(dir, 'evidence_manifest.json'), JSON.stringify({ source_ticket: 'X' }), 'utf8')
    await expect(loadManifest(dir)).rejects.toThrow(/files|missing/i)
  })
})

// ─── validateManifest ────────────────────────────────────────────────────────

describe('validateManifest', () => {
  it('passes when all files exist with correct checksums', async () => {
    const dir = await newTmp()
    const content1 = 'jira content'
    const content2 = 'run state'
    await mkdir(join(dir, 'context'))
    await writeFile(join(dir, 'context', 'jira_issue_BCIN-7289.md'), content1, 'utf8')
    await writeFile(join(dir, 'task.json'), content2, 'utf8')
    const manifest = {
      generated_at: '2026-04-16T10:00:00Z',
      source_ticket: 'BCIN-7289',
      generator_version: '1.0.0',
      generator_code_hash: 'abc',
      source_files_hashed: [],
      files: [
        { path: 'context/jira_issue_BCIN-7289.md', sha256: sha256(content1) },
        { path: 'task.json', sha256: sha256(content2) },
      ],
    }
    await writeFile(join(dir, 'evidence_manifest.json'), JSON.stringify(manifest), 'utf8')
    const result = await validateManifest(dir)
    expect(result.ok).toBe(true)
    expect(result.failures).toHaveLength(0)
  })

  it('fails when a manifest file is missing from fixture dir', async () => {
    const dir = await newTmp()
    const manifest = {
      generated_at: '2026-04-16T10:00:00Z',
      source_ticket: 'BCIN-7289',
      generator_version: '1.0.0',
      generator_code_hash: 'abc',
      source_files_hashed: [],
      files: [{ path: 'context/jira_issue_BCIN-7289.md', sha256: 'deadbeef' }],
    }
    await writeFile(join(dir, 'evidence_manifest.json'), JSON.stringify(manifest), 'utf8')
    const result = await validateManifest(dir)
    expect(result.ok).toBe(false)
    expect(result.failures.some((f) => /missing/i.test(f))).toBe(true)
  })

  it('fails when a file has a SHA256 mismatch', async () => {
    const dir = await newTmp()
    await mkdir(join(dir, 'context'))
    await writeFile(join(dir, 'context', 'jira.md'), 'real content', 'utf8')
    const manifest = {
      generated_at: '2026-04-16T10:00:00Z',
      source_ticket: 'BCIN-7289',
      generator_version: '1.0.0',
      generator_code_hash: 'abc',
      source_files_hashed: [],
      files: [{ path: 'context/jira.md', sha256: 'wrong-hash-value' }],
    }
    await writeFile(join(dir, 'evidence_manifest.json'), JSON.stringify(manifest), 'utf8')
    const result = await validateManifest(dir)
    expect(result.ok).toBe(false)
    expect(result.failures.some((f) => /sha256|checksum|mismatch/i.test(f))).toBe(true)
  })
})

// ─── copyFixtures ────────────────────────────────────────────────────────────

describe('copyFixtures', () => {
  it('copies listed files from fixtureDir to runDir', async () => {
    const src = await newTmp()
    const dst = await newTmp()
    await mkdir(join(src, 'context'))
    await writeFile(join(src, 'context', 'jira.md'), 'jira content', 'utf8')
    await writeFile(join(src, 'task.json'), '{"feature_id":"X"}', 'utf8')

    await copyFixtures(src, dst, ['context/jira.md', 'task.json'])

    const jira = await readFile(join(dst, 'context', 'jira.md'), 'utf8')
    const task = await readFile(join(dst, 'task.json'), 'utf8')
    expect(jira).toBe('jira content')
    expect(task).toBe('{"feature_id":"X"}')
  })

  it('creates intermediate directories in runDir', async () => {
    const src = await newTmp()
    const dst = await newTmp()
    await mkdir(join(src, 'context', 'nested'), { recursive: true })
    await writeFile(join(src, 'context', 'nested', 'artifact.md'), 'data', 'utf8')

    await copyFixtures(src, dst, ['context/nested/artifact.md'])

    const content = await readFile(join(dst, 'context', 'nested', 'artifact.md'), 'utf8')
    expect(content).toBe('data')
  })

  it('throws when a source file does not exist', async () => {
    const src = await newTmp()
    const dst = await newTmp()
    await expect(copyFixtures(src, dst, ['nonexistent.md'])).rejects.toThrow()
  })
})

// ─── computeCodeHash ─────────────────────────────────────────────────────────

describe('computeCodeHash', () => {
  it('returns a hex SHA256 string', async () => {
    const dir = await newTmp()
    await writeFile(join(dir, 'foo.mjs'), 'export const x = 1', 'utf8')
    const hash = await computeCodeHash(dir, ['foo.mjs'])
    expect(hash).toMatch(/^[0-9a-f]{64}$/)
  })

  it('returns the same hash for the same files', async () => {
    const dir = await newTmp()
    await writeFile(join(dir, 'a.mjs'), 'hello', 'utf8')
    const h1 = await computeCodeHash(dir, ['a.mjs'])
    const h2 = await computeCodeHash(dir, ['a.mjs'])
    expect(h1).toBe(h2)
  })

  it('returns different hashes when file content changes', async () => {
    const dir = await newTmp()
    await writeFile(join(dir, 'a.mjs'), 'version 1', 'utf8')
    const h1 = await computeCodeHash(dir, ['a.mjs'])
    await writeFile(join(dir, 'a.mjs'), 'version 2', 'utf8')
    const h2 = await computeCodeHash(dir, ['a.mjs'])
    expect(h1).not.toBe(h2)
  })

  it('returns different hashes for different file lists', async () => {
    const dir = await newTmp()
    await writeFile(join(dir, 'a.mjs'), 'aaa', 'utf8')
    await writeFile(join(dir, 'b.mjs'), 'bbb', 'utf8')
    const h1 = await computeCodeHash(dir, ['a.mjs'])
    const h2 = await computeCodeHash(dir, ['b.mjs'])
    expect(h1).not.toBe(h2)
  })

  it('throws when a source file is missing', async () => {
    const dir = await newTmp()
    await expect(computeCodeHash(dir, ['missing.mjs'])).rejects.toThrow()
  })
})

// ─── checkGeneratorCodeHash ──────────────────────────────────────────────────

describe('checkGeneratorCodeHash', () => {
  it('returns stale=false when hash matches', async () => {
    const skillRoot = await newTmp()
    const fixtureDir = await newTmp()
    await writeFile(join(skillRoot, 'runPhase.mjs'), 'export const x = 1', 'utf8')
    const hash = await computeCodeHash(skillRoot, ['runPhase.mjs'])
    const manifest = {
      generated_at: '2026-04-16T10:00:00Z',
      source_ticket: 'BCIN-7289',
      generator_version: '1.0.0',
      generator_code_hash: hash,
      source_files_hashed: ['runPhase.mjs'],
      files: [],
    }
    await writeFile(join(fixtureDir, 'evidence_manifest.json'), JSON.stringify(manifest), 'utf8')
    const result = await checkGeneratorCodeHash(fixtureDir, skillRoot)
    expect(result.stale).toBe(false)
  })

  it('returns stale=true when hash does not match', async () => {
    const skillRoot = await newTmp()
    const fixtureDir = await newTmp()
    await writeFile(join(skillRoot, 'runPhase.mjs'), 'export const x = 1', 'utf8')
    const manifest = {
      generated_at: '2026-04-16T10:00:00Z',
      source_ticket: 'BCIN-7289',
      generator_version: '1.0.0',
      generator_code_hash: 'stale-old-hash',
      source_files_hashed: ['runPhase.mjs'],
      files: [],
    }
    await writeFile(join(fixtureDir, 'evidence_manifest.json'), JSON.stringify(manifest), 'utf8')
    const result = await checkGeneratorCodeHash(fixtureDir, skillRoot)
    expect(result.stale).toBe(true)
    expect(result.stored).toBe('stale-old-hash')
    expect(result.current).toMatch(/^[0-9a-f]{64}$/)
  })

  it('returns stale=false when source_files_hashed is empty', async () => {
    const skillRoot = await newTmp()
    const fixtureDir = await newTmp()
    const manifest = {
      generated_at: '2026-04-16T10:00:00Z',
      source_ticket: 'BCIN-7289',
      generator_version: '1.0.0',
      generator_code_hash: '',
      source_files_hashed: [],
      files: [],
    }
    await writeFile(join(fixtureDir, 'evidence_manifest.json'), JSON.stringify(manifest), 'utf8')
    const result = await checkGeneratorCodeHash(fixtureDir, skillRoot)
    expect(result.stale).toBe(false)
  })
})

// ─── adversarial regression tests ────────────────────────────────────────────

describe('computeCodeHash path-traversal guard', () => {
  it('throws when a source file path contains a traversal sequence', async () => {
    const skillRoot = await makeTmpDir()
    await expect(computeCodeHash(skillRoot, ['../../etc/passwd'])).rejects.toThrow(/Unsafe path|Path traversal/)
  })

  it('throws when a source file path is absolute', async () => {
    const skillRoot = await makeTmpDir()
    await expect(computeCodeHash(skillRoot, ['/etc/passwd'])).rejects.toThrow(/Unsafe path|Path traversal/)
  })

  it('accepts a filename that contains ".." as literal text (e.g. archive..v2.json)', async () => {
    // Filenames may legitimately contain ".." — only path SEGMENTS equal to ".."
    // should trigger traversal rejection. A permissive `.includes("..")` check
    // is over-broad.
    const skillRoot = await makeTmpDir()
    await writeFile(join(skillRoot, 'archive..v2.mjs'), 'export const x = 1', 'utf8')
    const hash = await computeCodeHash(skillRoot, ['archive..v2.mjs'])
    expect(hash).toMatch(/^[0-9a-f]{64}$/)
  })

  it('throws when a traversal segment appears after a legitimate ".." filename segment', async () => {
    const skillRoot = await makeTmpDir()
    await expect(computeCodeHash(skillRoot, ['archive..v2/../../etc/passwd'])).rejects.toThrow(/Unsafe path|Path traversal/)
  })
})

describe('validateManifest null-field guard', () => {
  it('records a failure (not a throw) when a manifest entry has a null path', async () => {
    const fixtureDir = await makeTmpDir()
    const manifest = {
      generated_at: '2026-04-16T10:00:00Z',
      source_ticket: 'TEST-1',
      generator_version: '1.0.0',
      generator_code_hash: 'abc',
      source_files_hashed: [],
      files: [{ path: null, sha256: 'abc123' }],
    }
    await writeFile(join(fixtureDir, 'evidence_manifest.json'), JSON.stringify(manifest), 'utf8')
    const result = await validateManifest(fixtureDir)
    expect(result.ok).toBe(false)
    expect(result.failures[0]).toMatch(/INVALID/)
  })

  it('records a failure (not a throw) when a manifest entry has a missing sha256', async () => {
    const fixtureDir = await makeTmpDir()
    await mkdir(join(fixtureDir, 'context'), { recursive: true })
    await writeFile(join(fixtureDir, 'context', 'valid.md'), 'content')
    const manifest = {
      generated_at: '2026-04-16T10:00:00Z',
      source_ticket: 'TEST-1',
      generator_version: '1.0.0',
      generator_code_hash: 'abc',
      source_files_hashed: [],
      files: [{ path: 'context/valid.md' }],
    }
    await writeFile(join(fixtureDir, 'evidence_manifest.json'), JSON.stringify(manifest), 'utf8')
    const result = await validateManifest(fixtureDir)
    expect(result.ok).toBe(false)
    expect(result.failures[0]).toMatch(/INVALID/)
  })
})
