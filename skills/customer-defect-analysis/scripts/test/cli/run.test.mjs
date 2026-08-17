import { mkdtempSync, rmSync, existsSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { afterEach, describe, expect, it } from 'vitest'
import { BASH_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const SCRIPT = fileURLToPath(new URL('../../run.sh', import.meta.url))
const temps = []

function tempDir() {
  const dir = mkdtempSync(join(tmpdir(), 'cda-run-'))
  temps.push(dir)
  return dir
}

function run(args, envExtra = {}) {
  return spawnSync('bash', [SCRIPT, ...args], {
    encoding: 'utf8',
    timeout: BASH_TIMEOUT_MS,
    env: { ...process.env, ...envExtra },
  })
}

afterEach(() => {
  while (temps.length > 0) {
    rmSync(temps.pop(), { recursive: true, force: true })
  }
})

describe('run.sh', () => {
  it('prints skill name and init/publish usage on --help and exits 0', { timeout: 65000 }, () => {
    const result = run(['--help'])
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('customer-defect-analysis')
    expect(result.stdout).toMatch(/init <ISSUE_KEY>/)
    expect(result.stdout).toMatch(/publish/)
  })

  it('prints usage and exits 1 when given no args', { timeout: 65000 }, () => {
    const result = run([])
    expect(result.status).toBe(1)
    expect(`${result.stdout}${result.stderr}`).toContain('customer-defect-analysis')
  })

  it('init creates the four workspace directories and prints the path', { timeout: 65000 }, () => {
    const outputRoot = tempDir()
    const result = run(['init', 'BCFR-5960'], { CDA_OUTPUT_ROOT: outputRoot })
    const workspace = join(outputRoot, 'BCFR-5960')
    expect(result.status).toBe(0)
    expect(result.stdout).toContain(workspace)
    expect(existsSync(join(workspace, 'customer-env'))).toBe(true)
    expect(existsSync(join(workspace, 'inhouse'))).toBe(true)
    expect(existsSync(join(workspace, 'analysis'))).toBe(true)
    expect(existsSync(join(workspace, 'jira-upload'))).toBe(true)
  })

  it('init rejects a key that is not ABC-123', { timeout: 65000 }, () => {
    const outputRoot = tempDir()
    const result = run(['init', 'not-a-key'], { CDA_OUTPUT_ROOT: outputRoot })
    expect(result.status).toBe(1)
    expect(existsSync(join(outputRoot, 'not-a-key'))).toBe(false)
  })

  it('publish --dry-run delegates to attach-and-comment.sh', { timeout: 65000 }, () => {
    const workspace = tempDir()
    writeFileSync(join(workspace, 'root-cause.md'), '## Root cause\nLooks like an upgrade miss.\n')
    writeFileSync(join(workspace, 'shot1.png'), 'png')
    const result = spawnSync(
      'bash',
      [SCRIPT, 'publish', '--issue', 'BCFR-5960', '--findings', 'root-cause.md', '--file', 'shot1.png', '--dry-run'],
      {
        cwd: workspace,
        encoding: 'utf8',
        timeout: BASH_TIMEOUT_MS,
        env: {
          ...process.env,
          JIRA_API_TOKEN: 'cda-run-secret-token-do-not-print',
          JIRA_BASE_URL: 'https://example.atlassian.net',
          JIRA_USER_EMAIL: 'qa@example.com',
        },
      },
    )
    const combined = `${result.stdout}${result.stderr}`
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('h2. BCFR-5960')
    expect(result.stdout).toContain('!shot1.png|thumbnail!')
    expect(combined).not.toContain('cda-run-secret-token-do-not-print')
  })
})
