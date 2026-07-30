// Stage 4 / check 4.2: every shared-artifact declaration is grounded in a module
// that really reads the file, so the table cannot drift into fiction.
//
// A declaration nothing reads is the guessed path phaseDeclaredIo.mjs exists to
// refuse — worse than no declaration, because the trace then asserts a read that
// never happens and an operator reading the dashboard has no way to tell. This
// test walks each entry's cited read site on disk: either the module holds the
// path literal itself, or it calls the named loader and THAT module holds it.
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { SHARED_ARTIFACT_READS } from '../../lib/cli/sharedArtifactInputs.mjs'

const LIB_DIR = fileURLToPath(new URL('../../lib/', import.meta.url))

const entries = Object.entries(SHARED_ARTIFACT_READS)
  .flatMap(([phaseId, rows]) => rows.map((row) => ({ phaseId, ...row })))

const sourceOf = (relative) => readFileSync(join(LIB_DIR, relative), 'utf8')

// The named-import bindings a module pulls from `specifier`, resolved against
// the importing module's own directory so the table's `viaModule` is compared
// to a real resolved path rather than to a string that merely looks similar.
function importedFrom(source, importerRelative) {
  const importerDir = dirname(join(LIB_DIR, importerRelative))
  const found = new Map()
  for (const match of source.matchAll(/import\s*\{([^}]+)\}\s*from\s*'([^']+)'/g)) {
    const names = match[1].split(',').map((name) => name.trim().split(/\s+as\s+/)[0].trim())
    for (const name of names) found.set(name, resolve(importerDir, match[2]))
  }
  return found
}

describe('every shared-artifact declaration names a read site that exists', () => {
  it('declares at least one entry to check', () => {
    expect(entries.length).toBeGreaterThanOrEqual(10)
  })

  for (const entry of entries) {
    const label = `${entry.phaseId} -> ${entry.file}`

    it(`${label}: the cited read site is a real module`, () => {
      expect(() => sourceOf(entry.readSite)).not.toThrow()
    })

    it(`${label}: the read site really reaches the file`, () => {
      const source = sourceOf(entry.readSite)
      if (!entry.via) {
        expect(source).toContain(entry.file)
        return
      }
      // Cited through a loader: the read site must CALL it, the call must be
      // the import from the cited module, and that module must hold the path.
      expect(source).toContain(`${entry.via}(`)
      expect(importedFrom(source, entry.readSite).get(entry.via))
        .toBe(join(LIB_DIR, entry.viaModule))
      expect(sourceOf(entry.viaModule)).toContain(entry.file)
    })
  }
})

describe('the table itself stays well-formed', () => {
  it('gives every entry a file, a declared flag and a read site', () => {
    for (const entry of entries) {
      expect(typeof entry.file).toBe('string')
      expect(typeof entry.declared).toBe('boolean')
      expect(typeof entry.readSite).toBe('string')
    }
  })

  it('pairs `via` with the module that defines it, and neither alone', () => {
    for (const entry of entries) {
      expect(Boolean(entry.via)).toBe(Boolean(entry.viaModule))
    }
  })

  it('declares each file at most once per phase', () => {
    for (const [phaseId, rows] of Object.entries(SHARED_ARTIFACT_READS)) {
      const files = rows.map((row) => row.file)
      expect(new Set(files).size, phaseId).toBe(files.length)
    }
  })
})
