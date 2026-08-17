import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { afterEach, describe, expect, it } from 'vitest'
import { rmSync } from 'node:fs'
import { BASH_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const SCRIPT = fileURLToPath(
  new URL('../../lib/publish/attach-and-comment.sh', import.meta.url),
)
const SECRET = 'cda-dry-run-secret-token-do-not-print'
const temps = []

function makeWorkspace() {
  const dir = mkdtempSync(join(tmpdir(), 'cda-attach-'))
  temps.push(dir)
  writeFileSync(join(dir, 'root-cause.md'), '## Root cause\nUpgrade missed `UseInheritedLongName`.\n')
  writeFileSync(join(dir, 'shot1.png'), 'png')
  return dir
}

function runScript(args, envExtra, cwd) {
  return spawnSync('bash', [SCRIPT, ...args], {
    cwd,
    encoding: 'utf8',
    timeout: BASH_TIMEOUT_MS,
    env: {
      ...process.env,
      ...envExtra,
    },
  })
}

afterEach(() => {
  while (temps.length > 0) {
    rmSync(temps.pop(), { recursive: true, force: true })
  }
})

describe('attach-and-comment.sh', () => {
  it('dry-run prints both URLs and wiki, exits 0, and never prints the token', { timeout: 65000 }, () => {
    const cwd = makeWorkspace()
    const result = runScript(
      ['--issue', 'BCFR-5960', '--findings', 'root-cause.md', '--file', 'shot1.png', '--dry-run'],
      {
        JIRA_API_TOKEN: SECRET,
        JIRA_BASE_URL: 'https://example.atlassian.net',
        JIRA_USER_EMAIL: 'qa@example.com',
      },
      cwd,
    )
    const combined = `${result.stdout}${result.stderr}`
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('https://example.atlassian.net/rest/api/3/issue/BCFR-5960/attachments')
    expect(result.stdout).toContain('https://example.atlassian.net/rest/api/2/issue/BCFR-5960/comment')
    expect(result.stdout).toContain('h2. BCFR-5960')
    expect(result.stdout).toContain('h3. Root cause')
    expect(result.stdout).toContain('!shot1.png|thumbnail!')
    expect(combined).not.toContain(SECRET)
  })

  it('exits 2 when credentials are missing', { timeout: 65000 }, () => {
    const cwd = makeWorkspace()
    const emptyEnv = join(cwd, 'empty.env')
    writeFileSync(emptyEnv, '')
    const env = { ...process.env, JIRA_ENV_FILE: emptyEnv }
    delete env.JIRA_API_TOKEN
    delete env.JIRA_BASE_URL
    delete env.JIRA_USER_EMAIL
    delete env.JIRA_EMAIL
    delete env.JIRA_LOGIN
    const result = spawnSync(
      'bash',
      [SCRIPT, '--issue', 'BCFR-5960', '--findings', 'root-cause.md', '--file', 'shot1.png', '--dry-run'],
      { cwd, encoding: 'utf8', timeout: BASH_TIMEOUT_MS, env },
    )
    expect(result.status).toBe(2)
    expect(`${result.stdout}${result.stderr}`).not.toMatch(/JIRA_API_TOKEN=\S+/)
  })

  it('exits 1 on usage error', { timeout: 65000 }, () => {
    const cwd = makeWorkspace()
    const result = runScript(
      ['--findings', 'root-cause.md'],
      {
        JIRA_API_TOKEN: SECRET,
        JIRA_BASE_URL: 'https://example.atlassian.net',
        JIRA_USER_EMAIL: 'qa@example.com',
      },
      cwd,
    )
    expect(result.status).toBe(1)
  })

  it('exits 1 when --file is missing, including on dry-run', { timeout: 65000 }, () => {
    const cwd = makeWorkspace()
    const missing = 'missing-shot.png'
    const result = runScript(
      ['--issue', 'BCFR-5960', '--findings', 'root-cause.md', '--file', missing, '--dry-run'],
      {
        JIRA_API_TOKEN: SECRET,
        JIRA_BASE_URL: 'https://example.atlassian.net',
        JIRA_USER_EMAIL: 'qa@example.com',
      },
      cwd,
    )
    const combined = `${result.stdout}${result.stderr}`
    expect(result.status).toBe(1)
    expect(combined).toMatch(/not found/)
    expect(combined).toContain(missing)
    expect(combined).not.toContain(SECRET)
  })

  it('includes connect-timeout and max-time on both curl calls', () => {
    const source = readFileSync(SCRIPT, 'utf8')
    const connectMatches = source.match(/--connect-timeout 10/g) ?? []
    const maxTimeMatches = source.match(/--max-time 60/g) ?? []
    expect(connectMatches.length).toBeGreaterThanOrEqual(2)
    expect(maxTimeMatches.length).toBeGreaterThanOrEqual(2)
  })

  it('warns and exits non-zero when comment fails after a successful attach', { timeout: 65000 }, () => {
    const cwd = makeWorkspace()
    const mockCurl = join(cwd, 'mock-curl')
    writeFileSync(
      mockCurl,
      `#!/usr/bin/env bash
for arg in "$@"; do
  if [[ "$arg" == *"/attachments"* ]]; then
    exit 0
  fi
  if [[ "$arg" == *"/comment"* ]]; then
    exit 22
  fi
done
exit 0
`,
    )
    chmodSync(mockCurl, 0o755)
    const result = runScript(
      ['--issue', 'BCFR-5960', '--findings', 'root-cause.md', '--file', 'shot1.png'],
      {
        JIRA_API_TOKEN: SECRET,
        JIRA_BASE_URL: 'https://example.atlassian.net',
        JIRA_USER_EMAIL: 'qa@example.com',
        CDA_CURL: mockCurl,
      },
      cwd,
    )
    const combined = `${result.stdout}${result.stderr}`
    expect(result.status).not.toBe(0)
    expect(combined).toContain(
      'Attached 1 file(s); comment failed. Re-run will re-upload those files.',
    )
    expect(combined).not.toContain(SECRET)
  })
})
