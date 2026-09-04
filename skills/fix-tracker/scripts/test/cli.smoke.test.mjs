// skills/fix-tracker/scripts/test/cli.smoke.test.mjs
import { describe, it, expect } from 'vitest'
import { spawnSync, spawn } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'

const SCRIPTS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..')
const CLI = join(SCRIPTS_DIR, 'cli.mjs')

function run(args, env = {}) {
  return spawnSync(process.execPath, [CLI, ...args], { cwd: SCRIPTS_DIR, encoding: 'utf8', env: { ...process.env, ...env }, timeout: NODE_TIMEOUT_MS })
}

describe('cli.mjs (subprocess smoke — main guard fires)', () => {
  it('prints usage and exits 2 on an unknown verb', () => {
    const r = run(['frobnicate'])
    expect(r.status).toBe(2)
    expect(`${r.stderr}`).toMatch(/usage/i)
  })
  it('list prints an empty registry as JSON and exits 0', () => {
    const r = run(['list'], { QA_SKILLS_REPO_ROOT: SCRIPTS_DIR })
    expect(r.status).toBe(0)
    expect(`${r.stdout}`).toContain('entries')
  })
  it('sweep loads the committed topology and exits 0 on an empty registry', () => {
    // Regression: loadTopology() must resolve config/topology.json at the SKILL
    // root (sibling of scripts/), not scripts/config/. sweep is the cheapest
    // verb that actually exercises loadTopology(); an empty registry makes no
    // network calls, so a clean exit 0 proves the topology path resolves.
    const repoRoot = mkdtempSync(join(tmpdir(), 'fix-tracker-cli-'))
    const r = run(['sweep'], { QA_SKILLS_REPO_ROOT: repoRoot })
    expect(`${r.stderr}`).not.toMatch(/ENOENT|topology\.json/)
    expect(r.status).toBe(0)
    expect(`${r.stdout}`).toMatch(/swept 0 fix/)
  })
  // B4 regression: github.com/([^/]+)/([^/]+)/pull/(\d+) happily matches an owner
  // component of literally `..` (it only excludes `/`, not `..`), which flows
  // unvalidated into stateKey -> stateFilePath -> a path escaping
  // output/fix-tracker/state/. `add` must reject a crafted traversal PR url.
  it('add rejects a PR url with a path-traversal owner component', () => {
    const repoRoot = mkdtempSync(join(tmpdir(), 'fix-tracker-cli-traversal-'))
    const r = run(['add', 'https://github.com/../foo/pull/1'], { QA_SKILLS_REPO_ROOT: repoRoot })
    expect(r.status).not.toBe(0)
    expect(`${r.stderr}`).toMatch(/invalid|traversal|reject|unparseable/i)
  })

  it('deduplicates a repeated configured PR URL by state key', () => {
    const repoRoot = mkdtempSync(join(tmpdir(), 'fix-tracker-cli-duplicate-'))
    const url = 'https://github.com/mstr-kiai/mojojs/pull/10126'
    expect(run(['add', url], { QA_SKILLS_REPO_ROOT: repoRoot }).status).toBe(0)
    expect(run(['add', url], { QA_SKILLS_REPO_ROOT: repoRoot }).status).toBe(0)
    const listed = run(['list'], { QA_SKILLS_REPO_ROOT: repoRoot })
    expect(JSON.parse(listed.stdout).entries).toHaveLength(1)
  }, 70_000)

  it('serve stays alive and answers GET / with 200 (must not exit immediately)', async () => {
    // Regression: the serve verb is long-running. main() returning a code let
    // the guard process.exit() and kill the viewer before it bound a socket.
    const repoRoot = mkdtempSync(join(tmpdir(), 'fix-tracker-serve-'))
    const port = 8793
    const child = spawn(process.execPath, [CLI, 'serve'], {
      cwd: SCRIPTS_DIR,
      env: { ...process.env, QA_SKILLS_REPO_ROOT: repoRoot, FIX_TRACKER_PORT: String(port) },
      stdio: 'ignore',
      // The serve verb is meant to run until the SIGTERM below, so this bound
      // never fires in a passing run — the test's own 25000ms budget is reached
      // first. What it does cap is a LEAKED server: without it an orphaned
      // `serve` holds port 8793 for as long as the machine is up, and the next
      // run of this file fails on a port it does not own.
      timeout: NODE_TIMEOUT_MS,
    })
    try {
      let status = 0
      for (let i = 0; i < 30; i++) {
        try { status = (await fetch(`http://127.0.0.1:${port}/`)).status; break }
        catch { await new Promise((r) => setTimeout(r, 100)) }
      }
      expect(status).toBe(200)
    } finally {
      child.kill('SIGTERM')
      await new Promise((r) => { child.on('exit', r); setTimeout(r, 1500) })
    }
  }, 25000)
})
