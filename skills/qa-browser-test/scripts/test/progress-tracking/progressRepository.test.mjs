// I/O boundary tests for the progress repository seam (Increment 1 — runs
// stay legacy on disk; this module only proves the read/write boundary and
// fail-closed ambiguity detection). See plan-shared-context.md Global
// Constraints: "If canonical and legacy forms coexist, ordinary reads fail
// closed; only migration/recovery code may compare and resolve them."

import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  readProgress,
  writeLegacyProgress,
  materializeProgressSnapshot,
} from '../../lib/progress-tracking/progressRepository.mjs'

// A minimal-but-valid v1 test_progress.md — parseTestProgress must be able to
// read it without throwing (a recognized status glyph, one scenario).
const LEGACY_FIXTURE = `# Test Progress — BCIN-TEST

## Status Summary
- Total: 1
- Completed: 0
- Failed: 0
- Pending: 1

## Scenarios

### scenario-01 — Login (P1)
**Status:** ⏳ Pending
**Uses:** library.default
**Steps:**
1. [ ] Navigate to {library.default.url}
2. [ ] Sign in as {library.admin.user}

**Expected:** User lands on dashboard.
**Notes:** none
`

const dirs = []
function makeRunDir(prefix) {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  while (dirs.length > 0) {
    rmSync(dirs.pop(), { recursive: true, force: true })
  }
})

describe('readProgress — layout detection', () => {
  it('detects a legacy-only run and returns assembled text + parsed scenarios', async () => {
    const legacyRun = makeRunDir('progress-repo-legacy-')
    await writeLegacyProgress(legacyRun, LEGACY_FIXTURE)

    const result = await readProgress(legacyRun)

    expect(result.format).toBe('legacy')
    expect(result.assembledText).toBe(LEGACY_FIXTURE)
    expect(result.parsed.scenarios).toHaveLength(1)
    expect(result.parsed.scenarios[0].id).toBe('scenario-01')
    expect(result.sourcePaths.legacyPath).toBe(join(legacyRun, 'test_progress.md'))
  })

  it('throws PROGRESS_MISSING when neither legacy file nor canonical dir exists', async () => {
    const emptyRun = makeRunDir('progress-repo-empty-')

    await expect(readProgress(emptyRun)).rejects.toMatchObject({ code: 'PROGRESS_MISSING' })
  })

  it('throws PROGRESS_LAYOUT_AMBIGUOUS when both legacy file and canonical dir exist (fail closed)', async () => {
    const ambiguousRun = makeRunDir('progress-repo-ambiguous-')
    await writeLegacyProgress(ambiguousRun, LEGACY_FIXTURE)
    mkdirSync(join(ambiguousRun, 'test_progress'))

    await expect(readProgress(ambiguousRun)).rejects.toMatchObject({ code: 'PROGRESS_LAYOUT_AMBIGUOUS' })
  })

  it('detects a canonical-only run as sharded (detection stub — full shard assembly is Task 12)', async () => {
    const canonicalRun = makeRunDir('progress-repo-canonical-')
    mkdirSync(join(canonicalRun, 'test_progress'))

    const result = await readProgress(canonicalRun)

    expect(result.format).toBe('sharded')
    expect(result.sourcePaths.canonicalDir).toBe(join(canonicalRun, 'test_progress'))
  })
})

describe('writeLegacyProgress', () => {
  it('overwrites test_progress.md with exactly the given text', async () => {
    const legacyRun = makeRunDir('progress-repo-write-')
    await writeLegacyProgress(legacyRun, LEGACY_FIXTURE)

    await writeLegacyProgress(legacyRun, '# Test Progress — changed\n')

    expect(await readFile(join(legacyRun, 'test_progress.md'), 'utf8')).toBe('# Test Progress — changed\n')
  })
})

describe('materializeProgressSnapshot', () => {
  it('snapshots the repository aggregate bytes under derived/test_progress.<sha256>.md', async () => {
    const runDir = makeRunDir('progress-repo-snapshot-')
    await writeLegacyProgress(runDir, LEGACY_FIXTURE)

    const { path, sha256, bytes } = await materializeProgressSnapshot(runDir)

    expect(bytes).toBe(LEGACY_FIXTURE)
    expect(path).toBe(join(runDir, 'derived', `test_progress.${sha256}.md`))
    expect(await readFile(path, 'utf8')).toBe(LEGACY_FIXTURE)
  })

  it('is idempotent — a second materialization of unchanged content returns the same path', async () => {
    const runDir = makeRunDir('progress-repo-snapshot-idem-')
    await writeLegacyProgress(runDir, LEGACY_FIXTURE)

    const first = await materializeProgressSnapshot(runDir)
    const second = await materializeProgressSnapshot(runDir)

    expect(second.path).toBe(first.path)
    expect(second.sha256).toBe(first.sha256)
  })

  it('rejects with a named PROGRESS_SNAPSHOT_UNAVAILABLE error on a canonical-only (stub) run — never a raw crypto TypeError', async () => {
    const canonicalRun = makeRunDir('progress-repo-snapshot-canonical-')
    mkdirSync(join(canonicalRun, 'test_progress'))

    await expect(materializeProgressSnapshot(canonicalRun)).rejects.toMatchObject({
      code: 'PROGRESS_SNAPSHOT_UNAVAILABLE',
    })
  })
})
