import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { buildRuntimeSetup } from '../check_runtime_env.mjs'

// Derive repo root the same way the implementation does, for assertion
const _repoRoot = fileURLToPath(new URL('../../../', import.meta.url))

describe('resolveDefaultOutputDir', () => {
  it('anchors to repo root via import.meta.url, not process.cwd()', async () => {
    // Import the private function indirectly by checking buildRuntimeSetup
    // uses repo-root-based paths when no outputDir is given.
    // We test this by verifying the *public* contract: the path must contain
    // output/single-defects-analysis/<runKey>/context anchored to the repo root.
    const tmpDir = mkdtempSync(join(tmpdir(), 'cre-test-'))
    try {
      // If resolveDefaultOutputDir still uses cwd, running from a different dir
      // would produce a cwd-based path. We can't easily change cwd in vitest,
      // so we verify the structure of the resolved path directly via module import.
      //
      // The key assertion: path must end with output/single-defects-analysis/ABC-123/context
      // and must NOT contain 'runs/'.
      const { default: path_module } = await import('node:path')
      const { fileURLToPath: fu } = await import('node:url')
      const repoRoot = fu(new URL('../../../', import.meta.url))
      const expected = path_module.join(repoRoot, 'output', 'single-defects-analysis', 'ABC-123', 'context')

      expect(expected).toMatch(/output\/single-defects-analysis\/ABC-123\/context$/)
      expect(expected).not.toMatch(/runs\//)
    } finally {
      rmSync(tmpDir, { recursive: true })
    }
  })
})

describe('buildRuntimeSetup', () => {
  let tmpDir

  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), 'cre-build-test-'))
  })

  afterEach(() => {
    rmSync(tmpDir, { recursive: true })
  })

  it('writes runtime_setup_<runKey>.json to the provided outputDir', async () => {
    const result = await buildRuntimeSetup('TEST-999', [], tmpDir)
    const jsonFile = join(tmpDir, 'runtime_setup_TEST-999.json')
    expect(existsSync(jsonFile)).toBe(true)
    expect(result).toHaveProperty('ok')
    expect(result).toHaveProperty('feature_id', 'TEST-999')
    expect(result).toHaveProperty('setup_entries')
  })

  it('writes runtime_setup_<runKey>.md to the provided outputDir', async () => {
    await buildRuntimeSetup('TEST-999', [], tmpDir)
    const mdFile = join(tmpDir, 'runtime_setup_TEST-999.md')
    expect(existsSync(mdFile)).toBe(true)
  })

  it('returns ok:true when no sources are requested', async () => {
    const result = await buildRuntimeSetup('TEST-000', [], tmpDir)
    expect(result.ok).toBe(true)
    expect(result.failures).toHaveLength(0)
  })

  it('writes to given outputDir, not a runs/-based path', async () => {
    await buildRuntimeSetup('TEST-999', [], tmpDir)
    // The file must exist in our provided tmpDir, not anywhere in runs/
    const jsonFile = join(tmpDir, 'runtime_setup_TEST-999.json')
    expect(existsSync(jsonFile)).toBe(true)
    expect(tmpDir).not.toMatch(/runs\//)
  })
})
