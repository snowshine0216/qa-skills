import { describe, expect, it } from 'vitest'
import { join } from 'node:path'
import {
  applyWikiTransition,
  defaultWikiGeneration,
  isPendingWikiResume,
  isTerminalWikiStatus,
  mapLegacyWikiFields,
  migrateLegacyWikiGeneration,
  pendingWikiCompileCoords,
  resolveWikiLlmOutputFile,
  resolveWikiManifestPath,
  sanitizePersistedError,
} from '../../lib/final/wikiGenerationState.mjs'

const now = '2026-08-13T12:00:00.000Z'
const runDir = '/tmp/wiki-gen-run'

const pendingPaths = {
  manifest_path: '.staging/wiki/qa-plan-orchestrator/BCIN-1/spawn_manifest_compile.json',
  llm_output_path: '.staging/wiki/qa-plan-orchestrator/BCIN-1/llm_compile_output.md',
}

describe('defaultWikiGeneration', () => {
  it('starts as not_started with empty confined fields', () => {
    expect(defaultWikiGeneration()).toMatchObject({
      status: 'not_started',
      reason: null,
      error: null,
      manifest_path: null,
      llm_output_path: null,
      article_snapshot_path: null,
      article_sha256: null,
      article_title: null,
      canonical_article_path: null,
      recovered_from_legacy_pending: false,
    })
  })
})

describe('wiki generation transitions', () => {
  it('not_started -> pending -> compiled', () => {
    const pending = applyWikiTransition(defaultWikiGeneration(), {
      status: 'pending',
      ...pendingPaths,
      now,
    })
    expect(pending.status).toBe('pending')
    expect(pending.pending_at).toBe(now)
    expect(pending.started_at).toBe(now)
    expect(pending.manifest_path).toBe(pendingPaths.manifest_path)

    const compiled = applyWikiTransition(pending, {
      status: 'compiled',
      article_snapshot_path: 'context/wiki_article_BCIN-1.md',
      article_sha256: 'abc',
      article_title: 'Library SQL View',
      canonical_article_path: '/knowledge/operational/x.md',
      now: '2026-08-13T12:01:00.000Z',
    })
    expect(compiled.status).toBe('compiled')
    expect(compiled.completed_at).toBe('2026-08-13T12:01:00.000Z')
    expect(compiled.article_snapshot_path).toBe('context/wiki_article_BCIN-1.md')
  })

  it('not_started -> skipped', () => {
    const skipped = applyWikiTransition(defaultWikiGeneration(), {
      status: 'skipped',
      reason: 'article_already_current: lessons-BCIN-1',
      canonical_article_path: 'operational/lessons-BCIN-1.md',
      now,
    })
    expect(skipped.status).toBe('skipped')
    expect(skipped.reason).toContain('article_already_current')
    expect(skipped.completed_at).toBe(now)
  })

  it('not_started -> failed', () => {
    const failed = applyWikiTransition(defaultWikiGeneration(), {
      status: 'failed',
      error: 'compile refused: missing frontmatter',
      now,
    })
    expect(failed.status).toBe('failed')
    expect(failed.error).toBe('compile refused: missing frontmatter')
    expect(failed.completed_at).toBe(now)
  })

  it('repeated resume after a terminal state is a no-op', () => {
    const compiled = applyWikiTransition(defaultWikiGeneration(), {
      status: 'compiled',
      article_snapshot_path: 'context/wiki_article_BCIN-1.md',
      now,
    })
    const again = applyWikiTransition(compiled, {
      status: 'pending',
      ...pendingPaths,
      now: '2026-08-13T13:00:00.000Z',
    })
    expect(again).toEqual(compiled)
    expect(isTerminalWikiStatus(again.status)).toBe(true)
  })

  it('allows leaving failed toward pending and clears the prior error', () => {
    const failed = applyWikiTransition(defaultWikiGeneration(), {
      status: 'failed',
      error: 'compile refused: missing frontmatter',
      reason: 'retry compile',
      now,
    })
    const pending = applyWikiTransition(failed, {
      status: 'pending',
      ...pendingPaths,
      now: '2026-08-13T13:00:00.000Z',
    })
    expect(pending.status).toBe('pending')
    expect(pending.error).toBeNull()
    expect(pending.reason).toBeNull()
    expect(pending.manifest_path).toBe(pendingPaths.manifest_path)
    expect(pending.pending_at).toBe('2026-08-13T13:00:00.000Z')
  })

  it('allows leaving skipped toward compiled', () => {
    const skipped = applyWikiTransition(defaultWikiGeneration(), {
      status: 'skipped',
      reason: 'article_already_current: lessons-BCIN-1',
      now,
    })
    const compiled = applyWikiTransition(skipped, {
      status: 'compiled',
      reason: 'compiled',
      error: null,
      article_snapshot_path: 'context/wiki_article_BCIN-1.md',
      now: '2026-08-13T13:00:00.000Z',
    })
    expect(compiled.status).toBe('compiled')
    expect(compiled.reason).toBe('compiled')
    expect(compiled.completed_at).toBe('2026-08-13T13:00:00.000Z')
  })

  it('keeps compiled sticky without force', () => {
    const compiled = applyWikiTransition(defaultWikiGeneration(), {
      status: 'compiled',
      article_snapshot_path: 'context/wiki_article_BCIN-1.md',
      now,
    })
    expect(applyWikiTransition(compiled, {
      status: 'failed',
      error: 'stale',
      now: '2026-08-13T13:00:00.000Z',
    })).toEqual(compiled)
  })

  it('resets compiled when patch.force is true', () => {
    const compiled = applyWikiTransition(defaultWikiGeneration(), {
      status: 'compiled',
      article_snapshot_path: 'context/wiki_article_BCIN-1.md',
      now,
    })
    const pending = applyWikiTransition(compiled, {
      status: 'pending',
      force: true,
      ...pendingPaths,
      now: '2026-08-13T13:00:00.000Z',
    })
    expect(pending.status).toBe('pending')
    expect(pending.manifest_path).toBe(pendingPaths.manifest_path)
    expect(pending.pending_at).toBe('2026-08-13T13:00:00.000Z')
  })
})

describe('legacy pending-field migration', () => {
  it('promotes the three legacy path fields into wiki_generation and marks recovery', () => {
    const run = {
      wiki_pending_llm_output_file: join(runDir, '.staging/wiki/qa-plan-orchestrator/BCIN-9122/llm_compile_output.md'),
      wiki_pending_manifest_path: join(runDir, '.staging/wiki/qa-plan-orchestrator/BCIN-9122/spawn_manifest_compile.json'),
      wiki_compiled_article_path: null,
    }
    const migrated = migrateLegacyWikiGeneration(run, runDir)
    expect(migrated.status).toBe('pending')
    expect(migrated.recovered_from_legacy_pending).toBe(true)
    expect(migrated.llm_output_path).toBe('.staging/wiki/qa-plan-orchestrator/BCIN-9122/llm_compile_output.md')
    expect(migrated.manifest_path).toBe('.staging/wiki/qa-plan-orchestrator/BCIN-9122/spawn_manifest_compile.json')
    expect(isPendingWikiResume({ ...run, wiki_generation: migrated })).toBe(true)
  })

  it('keeps an unconfined legacy llm path reachable via the read-only mapper', () => {
    const run = {
      wiki_pending_llm_output_file: '/other/worktree/knowledge/raw/qa-plan-orchestrator/BCIN-9122/llm_compile_output.md',
      wiki_pending_manifest_path: '/other/worktree/knowledge/raw/qa-plan-orchestrator/BCIN-9122/spawn_manifest_compile.json',
    }
    const migrated = migrateLegacyWikiGeneration(run, runDir)
    const mapped = mapLegacyWikiFields({ ...run, wiki_generation: migrated })
    expect(migrated.recovered_from_legacy_pending).toBe(true)
    expect(migrated.llm_output_path).toBeNull()
    expect(mapped.wiki_pending_llm_output_file).toBe(run.wiki_pending_llm_output_file)
    expect(resolveWikiLlmOutputFile({ ...run, wiki_generation: migrated }, runDir))
      .toBe(run.wiki_pending_llm_output_file)
  })

  it('exposes compiled snapshot metadata through the legacy article field', () => {
    const gen = applyWikiTransition(defaultWikiGeneration(), {
      status: 'compiled',
      canonical_article_path: 'operational/library-sql-view.md',
      now,
    })
    expect(mapLegacyWikiFields({ wiki_generation: gen })).toMatchObject({
      wiki_pending_llm_output_file: null,
      wiki_pending_manifest_path: null,
      wiki_compiled_article_path: 'operational/library-sql-view.md',
    })
  })
})

describe('pending wiki compile coords', () => {
  it('resolves confined-only pending paths as absolute joins under runDir', () => {
    const run = {
      wiki_generation: {
        status: 'pending',
        ...pendingPaths,
      },
    }
    expect(resolveWikiManifestPath(run, runDir)).toBe(join(runDir, pendingPaths.manifest_path))
    expect(resolveWikiLlmOutputFile(run, runDir)).toBe(join(runDir, pendingPaths.llm_output_path))
    expect(pendingWikiCompileCoords(run, runDir)).toEqual({
      manifestPath: join(runDir, pendingPaths.manifest_path),
      outputFile: join(runDir, pendingPaths.llm_output_path),
    })
  })

  it('falls back to legacy wiki_pending_* when confined paths are absent', () => {
    const run = {
      wiki_pending_manifest_path: join(runDir, 'legacy-manifest.json'),
      wiki_pending_llm_output_file: join(runDir, 'legacy-llm.md'),
    }
    expect(resolveWikiManifestPath(run, runDir)).toBe(run.wiki_pending_manifest_path)
    expect(resolveWikiLlmOutputFile(run, runDir)).toBe(run.wiki_pending_llm_output_file)
    expect(pendingWikiCompileCoords(run, runDir)).toEqual({
      manifestPath: run.wiki_pending_manifest_path,
      outputFile: run.wiki_pending_llm_output_file,
    })
  })

  it('returns null coords when run is missing', () => {
    expect(resolveWikiManifestPath(undefined, runDir)).toBeNull()
    expect(resolveWikiLlmOutputFile(undefined, runDir)).toBeNull()
    expect(pendingWikiCompileCoords(null, runDir)).toEqual({
      manifestPath: null,
      outputFile: null,
    })
  })
})

describe('sanitizePersistedError', () => {
  it('never persists credentials, headers, or axios config', () => {
    const sanitized = sanitizePersistedError({
      message: 'Request failed',
      code: 'ERR_BAD_REQUEST',
      config: {
        headers: { Authorization: 'Bearer SENTINEL_APP_SECRET_abc' },
        data: { app_secret: 'SENTINEL_APP_SECRET_abc' },
        auth: { password: 'SENTINEL_APP_SECRET_abc' },
      },
    })
    expect(sanitized).toContain('ERR_BAD_REQUEST')
    expect(sanitized).not.toContain('SENTINEL_APP_SECRET_abc')
    expect(sanitized).not.toContain('Authorization')
  })
})
