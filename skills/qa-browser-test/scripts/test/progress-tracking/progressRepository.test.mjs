// I/O boundary tests for the progress repository seam. Since Task 12 the
// canonical branch is a REAL sharded read (progressStore.mjs) — assembled
// text + parsed scenarios — not a detection stub. See plan-shared-context.md
// Global Constraints: "If canonical and legacy forms coexist, ordinary reads
// fail closed; only migration/recovery code may compare and resolve them."

import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  readProgress,
  writeLegacyProgress,
  materializeProgressSnapshot,
} from '../../lib/progress-tracking/progressRepository.mjs'
import { initializeProgressStore } from '../../lib/progress-tracking/progressStore.mjs'
import { updateStatusSummary } from '../../lib/progress-tracking/progressMdWriter.mjs'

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

// Minimal v2 coverage manifest + context for real canonical (sharded) runs.
const V2_UNIT_ID = 'scenario-001--Library-Dashboard--view'
const V2_COVERAGE_MANIFEST = {
  coverage_contract_version: 2,
  source_scenarios: [{ id: 'scenario-001', title: 'Login flow', priority: 'P1' }],
  execution_units: [
    { id: V2_UNIT_ID, source_scenario_id: 'scenario-001', surface: 'Library-Dashboard', mode: 'view', kind: 'browser', coverage_depth: 'master' },
  ],
  checks: [
    { check_id: 'chk-001a', unit_id: V2_UNIT_ID, dimension: 'rows', value: '86', fixture_name: 'QA-Dash' },
  ],
  dependencies: [],
}
const V2_ENV_INFO = { project: 'BCIN-8194', envs: { library: { urls: { default: 'https://env/lib' }, users: { admin: 'ai-admin-1' } } } }

const dirs = []
function makeRunDir(prefix) {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  dirs.push(dir)
  return dir
}

async function makeCanonicalRun(prefix) {
  const runDir = makeRunDir(prefix)
  writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(V2_COVERAGE_MANIFEST, null, 2))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify(V2_ENV_INFO, null, 2))
  await initializeProgressStore(runDir, {})
  return runDir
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

  it('reads a canonical-only run as fully assembled sharded progress (Task 12 — no stub)', async () => {
    const canonicalRun = await makeCanonicalRun('progress-repo-canonical-')

    const result = await readProgress(canonicalRun)

    expect(result.format).toBe('sharded')
    expect(result.sourcePaths.canonicalDir).toBe(join(canonicalRun, 'test_progress'))
    expect(result.assembledText).toContain('# Test Progress — BCIN-8194')
    expect(result.assembledText).toContain('## Status Summary')
    expect(result.assembledText).toContain(`<!-- unit: ${V2_UNIT_ID} -->`)
    expect(result.parsed.scenarios).toHaveLength(1)
    expect(result.parsed.scenarios[0].id).toBe(V2_UNIT_ID)
  })

  it('a corrupt canonical directory throws — it NEVER silently falls back to anything', async () => {
    const canonicalRun = await makeCanonicalRun('progress-repo-corrupt-')
    rmSync(join(canonicalRun, 'test_progress', 'header.md'))

    await expect(readProgress(canonicalRun)).rejects.toMatchObject({ code: 'PROGRESS_DIRECTORY_INVALID' })
  })

  it('an empty canonical directory is invalid (the Increment-1 detection stub is gone)', async () => {
    const canonicalRun = makeRunDir('progress-repo-empty-canonical-')
    writeFileSync(join(canonicalRun, 'coverage_execution_manifest.json'), JSON.stringify(V2_COVERAGE_MANIFEST))
    mkdirSync(join(canonicalRun, 'test_progress'))

    await expect(readProgress(canonicalRun)).rejects.toMatchObject({ code: 'PROGRESS_DIRECTORY_INVALID' })
  })

  it('a canonical run missing its coverage manifest fails closed with PROGRESS_VALIDATION_CONTEXT_MISSING', async () => {
    const canonicalRun = await makeCanonicalRun('progress-repo-noctx-')
    rmSync(join(canonicalRun, 'coverage_execution_manifest.json'))

    await expect(readProgress(canonicalRun)).rejects.toMatchObject({ code: 'PROGRESS_VALIDATION_CONTEXT_MISSING' })
  })
})

describe('writeLegacyProgress', () => {
  it('overwrites test_progress.md with exactly the given text', async () => {
    const legacyRun = makeRunDir('progress-repo-write-')
    await writeLegacyProgress(legacyRun, LEGACY_FIXTURE)

    await writeLegacyProgress(legacyRun, '# Test Progress — changed\n')

    expect(await readFile(join(legacyRun, 'test_progress.md'), 'utf8')).toBe('# Test Progress — changed\n')
  })

  it('refuses to write a legacy monolith beside an existing canonical directory (fail closed)', async () => {
    const canonicalRun = await makeCanonicalRun('progress-repo-write-ambiguous-')

    await expect(writeLegacyProgress(canonicalRun, LEGACY_FIXTURE)).rejects.toMatchObject({ code: 'PROGRESS_LAYOUT_AMBIGUOUS' })
  })

  it('v1 progress remains on the monolithic repository path: pure transform + writeLegacyProgress round-trips', async () => {
    const legacyRun = makeRunDir('progress-repo-v1-path-')
    await writeLegacyProgress(legacyRun, LEGACY_FIXTURE)

    const { format, assembledText } = await readProgress(legacyRun)
    expect(format).toBe('legacy')

    const updated = updateStatusSummary(assembledText, { total: 1, completed: 1, failed: 0, blocked: 0, pending: 0 })
    await writeLegacyProgress(legacyRun, updated)

    const reread = await readProgress(legacyRun)
    expect(reread.assembledText).toContain('- Completed: 1')
    expect(reread.assembledText).toContain('- Pending: 0')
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

  it('snapshots a canonical (sharded) run — assembled bytes end with exactly one LF for digest stability', async () => {
    const canonicalRun = await makeCanonicalRun('progress-repo-snapshot-sharded-')

    const { path, sha256, bytes } = await materializeProgressSnapshot(canonicalRun)

    expect(bytes.endsWith('\n')).toBe(true)
    expect(bytes.endsWith('\n\n')).toBe(false)
    expect(path).toBe(join(canonicalRun, 'derived', `test_progress.${sha256}.md`))
    expect(await readFile(path, 'utf8')).toBe(bytes)
  })

  it('propagates the canonical validation error on a corrupt sharded run — never a raw crypto TypeError', async () => {
    const canonicalRun = await makeCanonicalRun('progress-repo-snapshot-canonical-')
    rmSync(join(canonicalRun, 'test_progress', 'manifest.json'))

    await expect(materializeProgressSnapshot(canonicalRun)).rejects.toMatchObject({
      code: 'PROGRESS_DIRECTORY_INVALID',
    })
  })
})
