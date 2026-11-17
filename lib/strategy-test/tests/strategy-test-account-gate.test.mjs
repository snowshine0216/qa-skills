// lib/strategy-test/tests/strategy-test-account-gate.test.mjs
// Subprocess smoke test for bin/strategy-test-account-gate against a local
// fake Library server.
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const REPO = join(__dirname, '..', '..', '..')
const CLI = join(REPO, 'bin', 'strategy-test-account-gate')
const SPAWN_TIMEOUT_MS = 30000
const PRIVS = {
  bypass: [{ id: '16', name: 'Bypass all object security access checks', projects: [{ id: 'P', isAllowed: true }] }],
  clean: [{ id: '1', name: 'Create application objects', projects: [{ id: 'P', isAllowed: true }] }],
}

function startServer() {
  const server = createServer((req, res) => {
    let body = ''
    req.on('data', (c) => { body += c })
    req.on('end', () => {
      if (req.url.endsWith('/api/auth/login')) {
        const { username } = JSON.parse(body)
        res.writeHead(204, { 'x-mstr-authtoken': username, 'set-cookie': 'JSESSIONID=1' })
        return res.end()
      }
      if (req.url.endsWith('/api/sessions/privileges')) {
        res.writeHead(200, { 'content-type': 'application/json' })
        return res.end(JSON.stringify({ privileges: PRIVS[req.headers['x-mstr-authtoken']] }))
      }
      res.writeHead(204); res.end()
    })
  })
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r(server)))
}

function runCli(args, env) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [CLI, ...args], {
      cwd: REPO,
      // QA_SKILLS_HOME points at an empty dir so no real .env leaks in.
      env: { PATH: process.env.PATH, QA_SKILLS_HOME: mkdtempSync(join(tmpdir(), 'gate-home-')), QA_SKILLS_MAIN_ROOT: mkdtempSync(join(tmpdir(), 'gate-root-')), ...env },
      timeout: SPAWN_TIMEOUT_MS,
    })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (d) => { stdout += d })
    child.stderr.on('data', (d) => { stderr += d })
    child.on('close', (code) => resolve({ code, stdout, stderr }))
  })
}

describe('bin/strategy-test-account-gate', () => {
  let server
  let url
  beforeAll(async () => {
    server = await startServer()
    url = `http://127.0.0.1:${server.address().port}/MicroStrategyLibrary`
  })
  afterAll(() => new Promise((r) => server.close(r)))

  it('exits 2 and names the bypass privilege when any account holds it', async () => {
    const r = await runCli(['--account', 'QA_LANE_1', '--account', 'QA_LANE_2', '--url', url], {
      QA_LANE_1_USER: 'bypass', QA_LANE_1_PASS: 'secret-one',
      QA_LANE_2_USER: 'clean', QA_LANE_2_PASS: 'secret-two',
    })
    expect(r.code).toBe(2)
    expect(r.stdout).toMatch(/REJECTED QA_LANE_1 \(bypass\): 16 Bypass all object security access checks/)
    expect(r.stdout).toMatch(/ALLOWED QA_LANE_2 \(clean\)/)
    expect(r.stdout + r.stderr).not.toMatch(/secret-/)
  }, SPAWN_TIMEOUT_MS * 2)

  it('exits 0 when every account is clean, with --json output', async () => {
    const r = await runCli(['--account', 'QA_LANE_2', '--url', url, '--json'], {
      QA_LANE_2_USER: 'clean', QA_LANE_2_PASS: 'secret-two',
    })
    expect(r.code).toBe(0)
    const parsed = JSON.parse(r.stdout)
    expect(parsed.ok).toBe(true)
    expect(parsed.results[0]).toMatchObject({ account: 'QA_LANE_2', verdict: 'allowed' })
  }, SPAWN_TIMEOUT_MS * 2)

  it('exits 1 on missing credentials without contacting the server', async () => {
    const r = await runCli(['--account', 'QA_LANE_7', '--url', url], {})
    expect(r.code).toBe(1)
    expect(r.stderr).toMatch(/QA_LANE_7_USER/)
  }, SPAWN_TIMEOUT_MS * 2)

  it('exits 0 for a declared --allow-bypass account and prints the reason', async () => {
    const r = await runCli(['--account', 'QA_LANE_1', '--account', 'QA_LANE_2', '--url', url,
      '--allow-bypass', 'QA_LANE_1', '--reason', 'BCFR-6784 TC-04 bypass control'], {
      QA_LANE_1_USER: 'bypass', QA_LANE_1_PASS: 'secret-one',
      QA_LANE_2_USER: 'clean', QA_LANE_2_PASS: 'secret-two',
    })
    expect(r.code).toBe(0)
    expect(r.stdout).toMatch(/ALLOWED-BYPASS QA_LANE_1 \(bypass\): 16 Bypass all object security access checks; reason: BCFR-6784 TC-04 bypass control/)
    expect(r.stdout).toMatch(/ALLOWED QA_LANE_2 \(clean\)/)
    expect(r.stdout).toMatch(/account gate: PASS/)
  }, SPAWN_TIMEOUT_MS * 2)

  it('still exits 2 for a bypass account that was not declared', async () => {
    const r = await runCli(['--account', 'QA_LANE_1', '--account', 'QA_LANE_3', '--url', url,
      '--allow-bypass', 'QA_LANE_3', '--reason', 'r', '--json'], {
      QA_LANE_1_USER: 'bypass', QA_LANE_1_PASS: 'a', QA_LANE_3_USER: 'bypass', QA_LANE_3_PASS: 'b',
    })
    expect(r.code).toBe(2)
    const parsed = JSON.parse(r.stdout)
    expect(parsed.results.map((x) => x.verdict)).toEqual(['rejected', 'allowed-bypass'])
    expect(parsed.results[1].reason).toBe('r')
  }, SPAWN_TIMEOUT_MS * 2)

  it('exits 1 when --allow-bypass is given without --reason', async () => {
    const r = await runCli(['--account', 'QA_LANE_1', '--url', url, '--allow-bypass', 'QA_LANE_1'], {
      QA_LANE_1_USER: 'bypass', QA_LANE_1_PASS: 'a',
    })
    expect(r.code).toBe(1)
    expect(r.stderr).toMatch(/--reason/)
  }, SPAWN_TIMEOUT_MS * 2)

  it('exits 1 when --allow-bypass names a prefix that is not an --account', async () => {
    const r = await runCli(['--account', 'QA_LANE_1', '--url', url, '--allow-bypass', 'QA_LANE_9', '--reason', 'r'], {
      QA_LANE_1_USER: 'bypass', QA_LANE_1_PASS: 'a',
    })
    expect(r.code).toBe(1)
    expect(r.stderr).toMatch(/QA_LANE_9/)
  }, SPAWN_TIMEOUT_MS * 2)

  it('signs in with a blank password when <PREFIX>_PASS is declared empty', async () => {
    const r = await runCli(['--account', 'QA_LANE_2', '--url', url], { QA_LANE_2_USER: 'clean', QA_LANE_2_PASS: '' })
    expect(r.code).toBe(0)
    expect(r.stdout).toMatch(/ALLOWED QA_LANE_2 \(clean\)/)
  }, SPAWN_TIMEOUT_MS * 2)

  it('exits 1 with usage when no --account is given', async () => {
    const r = await runCli([], {})
    expect(r.code).toBe(1)
    expect(r.stderr).toMatch(/usage/i)
  }, SPAWN_TIMEOUT_MS * 2)
})
