import { expect, test } from 'vitest'
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { BASH_TIMEOUT_MS, NODE_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { createEvidenceStore } from '../../../../../../lib/q4-workflow/evidence/store.mjs'
import { startFixture } from './fixtures/server.mjs'
import { fixtureBundle } from './fixtures/bundle.mjs'
import { digestBytes } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'

const dispatcher = fileURLToPath(new URL('../../../../../../bin/qa-skills', import.meta.url))
const invoke = (args, cwd, env = {}) => new Promise(resolve => {
  const child = spawn('bash', [dispatcher, 'run', 'fix-confirmation', ...args], {
    cwd, env: { ...process.env, QA_SKILLS_TELEMETRY: 'off', ...env }, timeout: BASH_TIMEOUT_MS })
  const output = { stdout: '', stderr: '' }
  child.stdout.on('data', bytes => { output.stdout += bytes })
  child.stderr.on('data', bytes => { output.stderr += bytes })
  child.on('close', (code, signal) => resolve({ ...output, code, signal }))
})

test('public Library invocation from another cwd observes three real checks and saves pending closeout', async () => {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'fc-library-dispatch-'))
  const fixture = await startFixture()
  try {
    const path = join(root, 'library input.json')
    writeFileSync(path, JSON.stringify(fixtureBundle(fixture)))
    const result = await invoke(['library', '--input', path, '--fixture-root', root, '--capture-root', join(root, 'captures')], root)
    expect(result.code, result.stderr + result.stdout).toBe(0)
    const card = JSON.parse(result.stdout.trim().split('\n').at(-1))
    expect(card).toMatchObject({ verdict: 'confirmed', review: { state: 'pending' }, save: { verified: true } })
    const saved = await createEvidenceStore({ fixtureRoot: join(root, 'records') }).read(card.workId)
    expect(saved.snapshot.observations.map(item => [item.checkId, item.observed])).toEqual([
      ['repro', 'Prompt accepted: North'], ['regression-1', 'Rows: North'], ['regression-2', 'Rows: North, South'] ])
    for (const observation of saved.snapshot.observations) {
      const manifest = JSON.parse(observation.evidence[0].content)
      expect(readFileSync(join(root, 'captures', manifest.image.path)).subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
      expect(manifest).toMatchObject({ synthetic: true, viewport: { width: 1440, height: 900 } })
    }
  } finally { await fixture.close(); rmSync(root, { recursive: true, force: true }) }
}, BASH_TIMEOUT_MS + 5000)

const suppliedBundle = () => {
  const bundle = fixtureBundle({ url: 'http://127.0.0.1:43210/', target: {
    artifact: 'supplied-build', environment: 'supplied-environment', configuration: 'supplied-config' } })
  return { input: bundle.input, observations: Object.fromEntries(bundle.input.checks.map(check => {
    const content = 'Explicit supplied observation: ' + check.id
    return [check.id, { status: 'pass', observed: check.oracle, target: bundle.input.target,
      evidence: [{ content, sha256: digestBytes(content), target: bundle.input.target, sanitized: true }] }]
  })) }
}

test('legacy public dispatcher preserves supplied observations and usage exits outside repository cwd', async () => {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'fc-library-legacy-'))
  try {
    const path = join(root, 'supplied input.json')
    writeFileSync(path, JSON.stringify(suppliedBundle()))
    const result = await invoke(['--input', path, '--fixture-root', root], root)
    expect(result.code, result.stdout + result.stderr).toBe(0)
    expect(JSON.parse(result.stdout.trim().split('\n').at(-1))).toMatchObject({ verdict: 'confirmed', review: { state: 'pending' } })
    const usage = await invoke(['library', '--unknown'], root)
    expect(usage.code).toBe(1)
    expect(JSON.parse(usage.stdout.trim().split('\n').at(-1))).toMatchObject({ exitCode: 1, verdict: null })
  } finally { rmSync(root, { recursive: true, force: true }) }
}, BASH_TIMEOUT_MS * 2 + 5000)

test('default entry works when the optional Library module is physically absent', async () => {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'fc-library-lazy-'))
  try {
    const scripts = join(root, 'scripts')
    mkdirSync(join(scripts, 'lib', 'domains'), { recursive: true })
    const entry = join(scripts, 'run.mjs')
    writeFileSync(entry, readFileSync(fileURLToPath(new URL('../../../run.mjs', import.meta.url))))
    symlinkSync(fileURLToPath(new URL('../../../lib/domains/confirmation', import.meta.url)), join(scripts, 'lib', 'domains', 'confirmation'))
    const input = join(root, 'supplied.json')
    writeFileSync(input, JSON.stringify(suppliedBundle()))
    const result = await new Promise(resolve => {
      const child = spawn(process.execPath, [entry, '--input', input, '--fixture-root', root], { cwd: root, timeout: NODE_TIMEOUT_MS })
      let stdout = '', stderr = ''
      child.stdout.on('data', bytes => { stdout += bytes })
      child.stderr.on('data', bytes => { stderr += bytes })
      child.on('close', code => resolve({ code, stdout, stderr }))
    })
    expect(result.code, result.stderr).toBe(0)
    expect(JSON.parse(result.stdout)).toMatchObject({ verdict: 'confirmed', save: { verified: true } })
  } finally { rmSync(root, { recursive: true, force: true }) }
}, NODE_TIMEOUT_MS + 5000)

test('public Library dependency absence retains blocked closeout with exit two and no fallback', async () => {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'fc-library-missing-browser-'))
  const fixture = await startFixture()
  try {
    const path = join(root, 'input.json')
    writeFileSync(path, JSON.stringify(fixtureBundle(fixture)))
    const result = await invoke(['library', '--input', path, '--fixture-root', root, '--capture-root', join(root, 'captures')], root,
      { PLAYWRIGHT_BROWSERS_PATH: join(root, 'absent-browser-cache') })
    expect(result.code, result.stdout + result.stderr).toBe(2)
    const card = JSON.parse(result.stdout.trim().split('\n').at(-1))
    expect(card).toMatchObject({ verdict: 'blocked', review: { state: 'pending' }, save: { verified: true } })
    expect((await createEvidenceStore({ fixtureRoot: join(root, 'records') }).read(card.workId)).snapshot.observations).toHaveLength(3)
  } finally { await fixture.close(); rmSync(root, { recursive: true, force: true }) }
}, BASH_TIMEOUT_MS + 5000)
