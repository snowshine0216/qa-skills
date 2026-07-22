import { describe, it, expect, afterEach, vi } from 'vitest'
import { createHash } from 'node:crypto'
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, rmSync, chmodSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildRefineEvidenceManifest } from '../lib/final/refineEvidenceManifest.mjs'

// Task 5.2 hardening: Task 4.6's reviewer flagged that buildRefineEvidenceManifest
// utf8-decodes file contents before hashing and has no guard against
// subdirectories (deferred to Milestone ⑤ / this task — progress.md Task 4.6
// minor-finding). These tests pin both fixes directly against the exported
// I/O helper using real temp dirs — no mocking the module under test.
describe('buildRefineEvidenceManifest (raw-bytes + subdirectory hardening)', () => {
  let runDir

  afterEach(() => {
    if (runDir) {
      rmSync(runDir, { recursive: true, force: true })
      runDir = undefined
    }
  })

  it('hashes context/ files as raw bytes, not a lossy utf8-decoded string', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'refine-manifest-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    // Invalid-as-utf8 byte sequence (lone continuation/start bytes) — a
    // string round-trip (readFile(..., 'utf8') then re-encode) replaces
    // these with U+FFFD and changes the hash. Stands in for a figma capture
    // binary output.
    const rawBytes = Buffer.from([0xff, 0xfe, 0x80, 0x01, 0x00, 0xc0])
    writeFileSync(join(runDir, 'context', 'figma_capture.bin'), rawBytes)

    const manifest = await buildRefineEvidenceManifest(runDir)

    const expectedHash = createHash('sha256').update(rawBytes).digest('hex')
    expect(manifest.hashes[join('context', 'figma_capture.bin')]).toBe(expectedHash)
  })

  it('guards against subdirectories under context/ — skips them without crashing', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'refine-manifest-'))
    mkdirSync(join(runDir, 'context', 'nested'), { recursive: true })
    writeFileSync(join(runDir, 'context', 'nested', 'inner.md'), 'nested content')
    writeFileSync(join(runDir, 'context', 'top.md'), 'top content')

    const manifest = await buildRefineEvidenceManifest(runDir)

    expect(manifest.hashes[join('context', 'top.md')]).toMatch(/^[a-f0-9]{64}$/)
    expect(Object.keys(manifest.hashes)).not.toContain(join('context', 'nested'))
    expect(Object.keys(manifest.hashes)).not.toContain(join('context', 'nested', 'inner.md'))
  })

  it('skips a symlinked evidence file (not isFile()) but warns instead of silently dropping it', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'refine-manifest-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'context', 'real.md'), 'real content')
    // Dirent.isFile() is false for symlinks even when the target is a
    // regular file — the current .filter((e) => e.isFile()) guard drops
    // this evidence file from the manifest with no signal, which would
    // produce a FALSE REFINE_NOOP if only the symlinked file changed.
    symlinkSync(join(runDir, 'context', 'real.md'), join(runDir, 'context', 'linked.md'))

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const manifest = await buildRefineEvidenceManifest(runDir)

      expect(Object.keys(manifest.hashes)).not.toContain(join('context', 'linked.md'))
      expect(warnSpy).toHaveBeenCalledWith(
        expect.stringContaining('skipping non-regular entry context/linked.md')
      )
    } finally {
      warnSpy.mockRestore()
    }
  })

  it('still skips a subdirectory silently — no warning for the guard\'s intended case', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'refine-manifest-'))
    mkdirSync(join(runDir, 'context', 'nested'), { recursive: true })
    writeFileSync(join(runDir, 'context', 'nested', 'inner.md'), 'nested content')

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      await buildRefineEvidenceManifest(runDir)

      expect(warnSpy).not.toHaveBeenCalled()
    } finally {
      warnSpy.mockRestore()
    }
  })

  it('still hashes coverage_spine.json when present, keyed unqualified', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'refine-manifest-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'coverage_spine.json'), JSON.stringify({ dimensions: [] }))

    const manifest = await buildRefineEvidenceManifest(runDir)

    expect(manifest.hashes['coverage_spine.json']).toMatch(/^[a-f0-9]{64}$/)
  })

  // P1c pre-landing finding: `.catch(() => [])` on the context/ readdir treated an
  // unreadable directory (EACCES) exactly like an absent one (ENOENT) — both silently
  // resolved to an empty evidence set. An unreadable-but-populated context/ (e.g. a
  // permissions mistake, or a mount gone stale mid-run) would then produce a false
  // REFINE_NOOP: --refine believes nothing changed and leaves the baseline untouched,
  // even though real new evidence sits right there, unreadable. ENOENT must still
  // resolve to [] silently; any other error must warn loudly AND propagate (runRefine's
  // main guard at the bottom of refine.mjs already surfaces a thrown error visibly with
  // a non-zero exit — swallowing it here would just trade one silent failure for
  // another).
  it('propagates a non-ENOENT readdir error (EACCES) as a loud failure instead of a false empty manifest', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'refine-manifest-'))
    const contextDir = join(runDir, 'context')
    mkdirSync(contextDir, { recursive: true })
    writeFileSync(join(contextDir, 'evidence.md'), 'evidence content')
    chmodSync(contextDir, 0o000)

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      await expect(buildRefineEvidenceManifest(runDir)).rejects.toThrow(/EACCES/)
      expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('EACCES'))
    } finally {
      chmodSync(contextDir, 0o755) // restore so afterEach's rmSync can clean up
      warnSpy.mockRestore()
    }
  })

  it('still resolves ENOENT (absent context/ dir) to an empty manifest silently', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'refine-manifest-'))
    // Deliberately no context/ dir created at all.
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const manifest = await buildRefineEvidenceManifest(runDir)
      expect(manifest.hashes).toEqual({})
      expect(warnSpy).not.toHaveBeenCalled()
    } finally {
      warnSpy.mockRestore()
    }
  })
})
