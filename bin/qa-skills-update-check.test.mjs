import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { spawnSync } from 'child_process'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join, resolve, dirname } from 'path'
import { fileURLToPath } from 'url'
import { NODE_TIMEOUT_MS, SMALL_BINARY_TIMEOUT_MS } from '../test-support/childTimeouts.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const SCRIPT = resolve(__dirname, 'qa-skills-update-check')

const git = (cwd, ...args) => {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', timeout: SMALL_BINARY_TIMEOUT_MS })
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`)
  return r.stdout.trim()
}

const commit = (repo, name) => {
  writeFileSync(join(repo, name), name)
  git(repo, 'add', name)
  git(repo, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', name)
  return git(repo, 'rev-parse', 'HEAD')
}

let work, upstream, install, home

const runCheck = (env = {}) =>
  spawnSync('bash', [SCRIPT], {
    timeout: NODE_TIMEOUT_MS,
    encoding: 'utf8',
    env: { ...process.env, QA_SKILLS_HOME: home, QA_SKILLS_INSTALL_ROOT: install, ...env },
  })

beforeEach(() => {
  work = mkdtempSync(join(tmpdir(), 'qa-upd-'))
  upstream = join(work, 'upstream')
  install = join(work, 'install')
  home = join(work, 'home')
  git(work, 'init', '-q', '-b', 'main', upstream)
  commit(upstream, 'a')
  git(work, 'clone', '-q', upstream, install)
})

afterEach(() => rmSync(work, { recursive: true, force: true }))

describe('bin/qa-skills-update-check (commit-based)', () => {
  it('TC-01: prints UPGRADE_AVAILABLE <local> <remote> <n> when behind origin/main', () => {
    const local = git(install, 'rev-parse', '--short', 'HEAD')
    commit(upstream, 'b')
    const remote = commit(upstream, 'c').slice(0, local.length)
    const r = runCheck()
    expect(r.stdout.trim()).toBe(`UPGRADE_AVAILABLE ${local} ${remote} 2`)
    expect(r.status).toBe(0)
  }, 65000)

  it('TC-02: silent when up to date', () => {
    const r = runCheck()
    expect(r.stdout.trim()).toBe('')
    expect(r.status).toBe(0)
  }, 65000)

  it('TC-03: silent when local is ahead of origin/main', () => {
    commit(install, 'local-only')
    expect(runCheck().stdout.trim()).toBe('')
  }, 65000)

  it('TC-04: prints UPDATE_CHECK_FAILED once per hour when origin is unreachable', () => {
    git(install, 'remote', 'set-url', 'origin', join(work, 'missing'))
    const first = runCheck()
    expect(first.stdout.trim()).toMatch(/^UPDATE_CHECK_FAILED /)
    expect(first.status).toBe(0)
    expect(runCheck().stdout.trim()).toBe('')
  }, 65000)

  it('TC-05: within the hour, reuses the fetched remote without touching the network', () => {
    commit(upstream, 'b')
    expect(runCheck().stdout).toMatch(/ 1\n?$/)
    git(install, 'remote', 'set-url', 'origin', join(work, 'missing'))
    expect(runCheck().stdout).toMatch(/^UPGRADE_AVAILABLE .* 1\n?$/)
  }, 65000)

  it('TC-06: prompt disappears right after the user upgrades, even inside the cache window', () => {
    commit(upstream, 'b')
    expect(runCheck().stdout).toMatch(/^UPGRADE_AVAILABLE/)
    git(install, 'pull', '-q', '--ff-only')
    expect(runCheck().stdout.trim()).toBe('')
  }, 65000)

  it('TC-07: silent (no crash) when the install root is not a git checkout', () => {
    const r = runCheck({ QA_SKILLS_INSTALL_ROOT: home })
    expect(r.status).toBe(0)
    expect(r.stdout.trim()).toMatch(/^(|UPDATE_CHECK_FAILED .*)$/)
  }, 65000)

  it('TC-08: records origin/main MIN_VERSION in QA_SKILLS_HOME so the run.sh gate sees upstream', () => {
    writeFileSync(join(upstream, 'MIN_VERSION'), '9.9.0\n')
    git(upstream, 'add', 'MIN_VERSION')
    git(upstream, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'raise min')
    runCheck()
    expect(readFileSync(join(home, 'remote-min-version'), 'utf8').trim()).toBe('9.9.0')
  }, 65000)

  it('TC-09: clears the recorded MIN_VERSION when origin/main has none', () => {
    runCheck()
    expect(existsSync(join(home, 'remote-min-version'))).toBe(false)
  }, 65000)

  it('TC-10: QA_SKILLS_UPDATE_OFFLINE=1 never fetches; it reuses the last fetched ref', () => {
    commit(upstream, 'b')
    git(install, 'remote', 'set-url', 'origin', join(work, 'missing'))
    const r = runCheck({ QA_SKILLS_UPDATE_OFFLINE: '1' })
    expect(r.stdout.trim()).toBe('')
    git(install, 'remote', 'set-url', 'origin', upstream)
    expect(runCheck().stdout).toMatch(/^UPGRADE_AVAILABLE .* 1\n?$/)
    git(install, 'remote', 'set-url', 'origin', join(work, 'missing'))
    expect(runCheck({ QA_SKILLS_UPDATE_OFFLINE: '1' }).stdout).toMatch(/^UPGRADE_AVAILABLE .* 1\n?$/)
  }, 95000)

  it('TC-11: leaves a user-set GIT_SSH_COMMAND / core.sshCommand untouched', () => {
    const fakeGit = join(work, 'fakebin')
    mkdirSync(fakeGit)
    writeFileSync(join(fakeGit, 'git'),
      `#!/usr/bin/env bash\necho "SSH=$GIT_SSH_COMMAND ARGS=$*" >> "${join(work, 'git.log')}"\nexec ${spawnSync('which', ['git'], { encoding: 'utf8', timeout: SMALL_BINARY_TIMEOUT_MS }).stdout.trim()} "$@"\n`,
      { mode: 0o755 })
    runCheck({ PATH: `${fakeGit}:${process.env.PATH}`, GIT_SSH_COMMAND: 'ssh -i /my/key' })
    const log = readFileSync(join(work, 'git.log'), 'utf8')
    expect(log).toContain('SSH=ssh -i /my/key')
    expect(log).not.toContain('core.sshCommand')
  }, 65000)
})
