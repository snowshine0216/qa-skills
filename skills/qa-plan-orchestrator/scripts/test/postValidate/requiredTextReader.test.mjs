// Mirrored leaf test for scripts/lib/postValidate/requiredTextReader.mjs —
// the shared "read this artifact, or fail loud" primitive every
// postValidatePhaseN function depends on to load a draft or context
// artifact. A silent-empty-string fallback here (instead of throwing) would
// let every downstream validator run against blank content and pass
// vacuously — this pins the fail-loud contract directly.
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readRequiredText } from '../../lib/postValidate/requiredTextReader.mjs'

describe('readRequiredText', () => {
  let dir
  afterEach(() => {
    if (dir) { rmSync(dir, { recursive: true, force: true }); dir = undefined }
  })

  it('returns the file content when the path exists', async () => {
    dir = mkdtempSync(join(tmpdir(), 'required-text-'))
    const path = join(dir, 'present.md')
    writeFileSync(path, '# hello\n')
    await expect(readRequiredText(path)).resolves.toBe('# hello\n')
  })

  it('throws "Missing required file: <path>" when the path does not exist', async () => {
    dir = mkdtempSync(join(tmpdir(), 'required-text-'))
    const path = join(dir, 'absent.md')
    await expect(readRequiredText(path)).rejects.toThrow(`Missing required file: ${path}`)
  })
})
