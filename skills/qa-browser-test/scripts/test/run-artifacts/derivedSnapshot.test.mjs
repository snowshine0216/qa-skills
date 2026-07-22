// I/O boundary tests for the generic content-addressed derived/ snapshot
// primitive. Every run-artifact family that publishes an immutable
// aggregate snapshot (test_progress, objects_to_create — see
// plan-shared-context.md "Approved On-Disk Contracts") routes through this
// one function, so these tests exercise it directly with arbitrary
// stem/extension pairs rather than any one family's shape.

import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, rmSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { materializeDerivedSnapshot } from '../../lib/run-artifacts/derivedSnapshot.mjs'
import { sha256Bytes } from '../../../../../lib/canonical-json.mjs'

const dirs = []
function makeRunDir() {
  const dir = mkdtempSync(join(tmpdir(), 'derived-snapshot-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  while (dirs.length > 0) {
    rmSync(dirs.pop(), { recursive: true, force: true })
  }
})

describe('materializeDerivedSnapshot', () => {
  it('creates derived/<stem>.<full-sha256>.<extension> containing the full digest in the filename', async () => {
    const runDir = makeRunDir()
    const bytes = '# Test Progress — X\n'
    const expectedSha = sha256Bytes(bytes)

    const result = await materializeDerivedSnapshot({ runDir, stem: 'test_progress', extension: 'md', bytes })

    expect(result.sha256).toBe(expectedSha)
    expect(result.path).toBe(join(runDir, 'derived', `test_progress.${expectedSha}.md`))
    expect(result.bytes).toBe(bytes)
    expect(readFileSync(result.path, 'utf8')).toBe(bytes)
  })

  it('a second materialization of the SAME bytes returns the same path and does not rewrite the file', async () => {
    const runDir = makeRunDir()
    const bytes = '{"a":1}\n'

    const first = await materializeDerivedSnapshot({ runDir, stem: 'objects_to_create', extension: 'json', bytes })
    const inoBefore = statSync(first.path).ino

    const second = await materializeDerivedSnapshot({ runDir, stem: 'objects_to_create', extension: 'json', bytes })

    expect(second.path).toBe(first.path)
    expect(second.sha256).toBe(first.sha256)
    // Same inode proves the second call never replaced the file on disk —
    // it verified the existing bytes instead of overwriting them.
    expect(statSync(second.path).ino).toBe(inoBefore)
    expect(readFileSync(second.path, 'utf8')).toBe(bytes)
  })

  it('distinct content for the same stem/extension produces a distinct immutable path', async () => {
    const runDir = makeRunDir()

    const a = await materializeDerivedSnapshot({ runDir, stem: 'test_progress', extension: 'md', bytes: 'A\n' })
    const b = await materializeDerivedSnapshot({ runDir, stem: 'test_progress', extension: 'md', bytes: 'B\n' })

    expect(a.path).not.toBe(b.path)
    expect(a.sha256).not.toBe(b.sha256)
    expect(readFileSync(a.path, 'utf8')).toBe('A\n')
    expect(readFileSync(b.path, 'utf8')).toBe('B\n')
  })

  it('rejects with DERIVED_SNAPSHOT_CORRUPT when the on-disk file no longer matches its own content-addressed name', async () => {
    const runDir = makeRunDir()
    const bytes = 'original\n'

    const first = await materializeDerivedSnapshot({ runDir, stem: 'test_progress', extension: 'md', bytes })
    // Simulate on-disk corruption: overwrite the SAME path (still named after
    // the original digest) with different bytes via a raw write, bypassing
    // materializeDerivedSnapshot entirely.
    writeFileSync(first.path, 'tampered\n', 'utf8')

    // Re-materializing the ORIGINAL bytes hits the EEXIST branch, re-reads
    // the file, finds it no longer matches its own name, and must reject
    // rather than silently accepting the tampered file or overwriting it.
    await expect(
      materializeDerivedSnapshot({ runDir, stem: 'test_progress', extension: 'md', bytes }),
    ).rejects.toMatchObject({ code: 'DERIVED_SNAPSHOT_CORRUPT', path: first.path })

    // The tampered bytes are left untouched — this function never overwrites.
    expect(readFileSync(first.path, 'utf8')).toBe('tampered\n')
  })
})
