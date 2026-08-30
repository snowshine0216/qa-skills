import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const RUN_PHASE_URL = pathToFileURL(
  fileURLToPath(new URL('../../lib/runPhase.mjs', import.meta.url)),
).href

function importWithJszipBlocked(moduleUrl) {
  const dir = mkdtempSync(join(tmpdir(), 'jszip-block-phase0-'))
  writeFileSync(join(dir, 'blocker.mjs'), `export async function resolve(specifier, context, nextResolve) {
  if (specifier === 'jszip') {
    const error = new Error("Cannot find package 'jszip'")
    error.code = 'ERR_MODULE_NOT_FOUND'
    throw error
  }
  return nextResolve(specifier, context)
}
`)
  writeFileSync(join(dir, 'register.mjs'), `import { register } from 'node:module'
register('./blocker.mjs', import.meta.url)
`)
  try {
    return spawnSync(process.execPath, [
      '--import', pathToFileURL(join(dir, 'register.mjs')).href,
      '--input-type=module',
      '--eval',
      `await import(${JSON.stringify(moduleUrl)})`,
    ], { encoding: 'utf8', timeout: 60_000 })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

describe('phase0 CLI graph without jszip', () => {
  it('imports runPhase.mjs when jszip is not resolvable', { timeout: 70_000 }, () => {
    const result = importWithJszipBlocked(RUN_PHASE_URL)
    expect(result.stderr).not.toMatch(/ERR_MODULE_NOT_FOUND/)
    expect(result.status).toBe(0)
  })
})
