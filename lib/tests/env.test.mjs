import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { writeFileSync, mkdirSync, realpathSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { mergeConfig, requireConfig, loadDotenv, resolveMainWorktreeRoot, getTeamsConfig, getFeishuConfig, getJiraConfig, getJenkinsConfig } from '../env.mjs'

describe('mergeConfig', () => {
  it('env vars take precedence over dotenv', () => {
    const result = mergeConfig(
      { FEISHU_APP_ID: 'env-id' },
      { FEISHU_APP_ID: 'dotenv-id', FEISHU_APP_SECRET: 'dotenv-secret' }
    )
    expect(result.FEISHU_APP_ID).toBe('env-id')
    expect(result.FEISHU_APP_SECRET).toBe('dotenv-secret')
  })

  it('treats empty string as absent', () => {
    const result = mergeConfig(
      { FEISHU_APP_ID: '' },
      { FEISHU_APP_ID: 'dotenv-id' }
    )
    // empty env var should not shadow the dotenv value
    expect(result.FEISHU_APP_ID).toBe('dotenv-id')
  })

  it('treats undefined as absent', () => {
    const result = mergeConfig(
      { FEISHU_APP_ID: undefined },
      { FEISHU_APP_ID: 'dotenv-id' }
    )
    expect(result.FEISHU_APP_ID).toBe('dotenv-id')
  })

  it('treats null as absent', () => {
    const result = mergeConfig(
      { FEISHU_APP_ID: null },
      { FEISHU_APP_ID: 'dotenv-id' }
    )
    expect(result.FEISHU_APP_ID).toBe('dotenv-id')
  })

  it('is deterministic — same input produces same output', () => {
    const a = mergeConfig({ FOO: 'a' }, { BAR: 'b' })
    const b = mergeConfig({ FOO: 'a' }, { BAR: 'b' })
    expect(a).toEqual(b)
  })
})

describe('requireConfig', () => {
  it('returns value when key is present', () => {
    expect(requireConfig({ MY_KEY: 'hello' }, 'MY_KEY')).toBe('hello')
  })

  it('throws when key is missing', () => {
    expect(() => requireConfig({}, 'TEAMS_WEBHOOK_URL')).toThrow('TEAMS_WEBHOOK_URL')
  })

  it('throws when value is empty string', () => {
    expect(() => requireConfig({ TEAMS_WEBHOOK_URL: '' }, 'TEAMS_WEBHOOK_URL')).toThrow('TEAMS_WEBHOOK_URL')
  })

  it('throws when value is undefined', () => {
    expect(() => requireConfig({ TEAMS_WEBHOOK_URL: undefined }, 'TEAMS_WEBHOOK_URL')).toThrow('TEAMS_WEBHOOK_URL')
  })

  it('error message includes setup hint', () => {
    try {
      requireConfig({}, 'TEAMS_WEBHOOK_URL')
    } catch (e) {
      expect(e.message).toMatch(/\.env/)
    }
  })
})

describe('getTeamsConfig', () => {
  beforeEach(() => {
    process.env.TEAMS_WEBHOOK_URL = 'https://test.webhook.office.com/xxx'
  })

  afterEach(() => {
    delete process.env.TEAMS_WEBHOOK_URL
  })

  it('returns webhookUrl from env', () => {
    const config = getTeamsConfig()
    expect(config.webhookUrl).toBe('https://test.webhook.office.com/xxx')
  })

  it('returns default timeout and maxRetries', () => {
    const config = getTeamsConfig()
    expect(config.timeout).toBeGreaterThan(0)
    expect(config.maxRetries).toBeGreaterThan(0)
  })

  it('throws when TEAMS_WEBHOOK_URL is missing', () => {
    expect(() => getTeamsConfig({})).toThrow('TEAMS_WEBHOOK_URL')
  })
})

describe('getFeishuConfig', () => {
  beforeEach(() => {
    process.env.FEISHU_APP_ID = 'cli_test'
    process.env.FEISHU_APP_SECRET = 'secret_test'
    process.env.FEISHU_CHAT_ID = 'oc_test'
  })

  afterEach(() => {
    delete process.env.FEISHU_APP_ID
    delete process.env.FEISHU_APP_SECRET
    delete process.env.FEISHU_CHAT_ID
  })

  it('returns feishu credentials from env', () => {
    const config = getFeishuConfig()
    expect(config.appId).toBe('cli_test')
    expect(config.appSecret).toBe('secret_test')
    expect(config.defaultChatId).toBe('oc_test')
  })

  it('throws when FEISHU_APP_ID is missing', () => {
    expect(() => getFeishuConfig({})).toThrow('FEISHU_APP_ID')
  })
})

describe('getJiraConfig', () => {
  beforeEach(() => {
    delete process.env.JIRA_BASE_URL
    delete process.env.JIRA_EMAIL
    delete process.env.JIRA_API_TOKEN
  })

  afterEach(() => {
    delete process.env.JIRA_BASE_URL
    delete process.env.JIRA_EMAIL
    delete process.env.JIRA_API_TOKEN
  })

  it('throws when JIRA_BASE_URL is missing', () => {
    expect(() => getJiraConfig({ JIRA_EMAIL: 'u@example.com', JIRA_API_TOKEN: 'tok' })).toThrow('JIRA_BASE_URL')
  })

  it('throws when JIRA_EMAIL is missing', () => {
    expect(() => getJiraConfig({ JIRA_BASE_URL: 'https://jira.example.com', JIRA_API_TOKEN: 'tok' })).toThrow('JIRA_EMAIL')
  })

  it('throws when JIRA_API_TOKEN is missing', () => {
    expect(() => getJiraConfig({ JIRA_BASE_URL: 'https://jira.example.com', JIRA_EMAIL: 'u@example.com' })).toThrow('JIRA_API_TOKEN')
  })

  it('returns correct shape when all vars present', () => {
    process.env.JIRA_BASE_URL = 'https://jira.example.com'
    process.env.JIRA_EMAIL = 'u@example.com'
    process.env.JIRA_API_TOKEN = 'tok'
    expect(getJiraConfig()).toEqual({
      baseUrl: 'https://jira.example.com',
      email: 'u@example.com',
      token: 'tok',
    })
  })
})

describe('getJenkinsConfig', () => {
  it('returns url/user/token for a given label', () => {
    const config = {
      JENKINS_ANDROID_CI_URL: 'http://ci.example.com:8011',
      JENKINS_ANDROID_CI_USER: 'alice',
      JENKINS_ANDROID_CI_TOKEN: 'token123',
    }
    expect(getJenkinsConfig(config, 'android_ci')).toEqual({
      url: 'http://ci.example.com:8011',
      user: 'alice',
      token: 'token123',
    })
  })

  it('normalizes label to uppercase prefix', () => {
    const config = {
      JENKINS_WEB_DOSSIER_CI_URL: 'http://ci2.example.com:8080',
      JENKINS_WEB_DOSSIER_CI_USER: 'bob',
      JENKINS_WEB_DOSSIER_CI_TOKEN: 'tok2',
    }
    expect(getJenkinsConfig(config, 'web_dossier_ci')).toEqual({
      url: 'http://ci2.example.com:8080',
      user: 'bob',
      token: 'tok2',
    })
  })

  it('converts hyphens to underscores in label', () => {
    const config = {
      JENKINS_MY_CI_URL: 'http://ci3.example.com',
      JENKINS_MY_CI_USER: 'carol',
      JENKINS_MY_CI_TOKEN: 'tok3',
    }
    expect(getJenkinsConfig(config, 'my-ci')).toEqual({
      url: 'http://ci3.example.com',
      user: 'carol',
      token: 'tok3',
    })
  })

  it('throws when URL is missing', () => {
    const config = { JENKINS_ANDROID_CI_USER: 'u', JENKINS_ANDROID_CI_TOKEN: 't' }
    expect(() => getJenkinsConfig(config, 'android_ci')).toThrow('JENKINS_ANDROID_CI_URL')
  })

  it('throws when USER is missing', () => {
    const config = { JENKINS_ANDROID_CI_URL: 'http://x', JENKINS_ANDROID_CI_TOKEN: 't' }
    expect(() => getJenkinsConfig(config, 'android_ci')).toThrow('JENKINS_ANDROID_CI_USER')
  })

  it('throws when TOKEN is missing', () => {
    const config = { JENKINS_ANDROID_CI_URL: 'http://x', JENKINS_ANDROID_CI_USER: 'u' }
    expect(() => getJenkinsConfig(config, 'android_ci')).toThrow('JENKINS_ANDROID_CI_TOKEN')
  })
})

describe('loadDotenv — global fallback', () => {
  let tmpBase
  const savedQaSkillsHome = process.env.QA_SKILLS_HOME

  beforeEach(() => {
    tmpBase = join(tmpdir(), `qa-skills-test-${process.pid}-${Date.now()}`)
    mkdirSync(tmpBase, { recursive: true })
  })

  afterEach(() => {
    rmSync(tmpBase, { recursive: true, force: true })
    if (savedQaSkillsHome === undefined) {
      delete process.env.QA_SKILLS_HOME
    } else {
      process.env.QA_SKILLS_HOME = savedQaSkillsHome
    }
  })

  it('loads from global ~/.qa-skills/.env when local .env absent', () => {
    const globalHome = join(tmpBase, 'qa-skills-home')
    mkdirSync(globalHome, { recursive: true })
    writeFileSync(join(globalHome, '.env'), 'GLOBAL_VAR=global-value\n')
    process.env.QA_SKILLS_HOME = globalHome

    const nonExistentLocal = join(tmpBase, 'no-such-file.env')
    const result = loadDotenv(nonExistentLocal)
    expect(result.GLOBAL_VAR).toBe('global-value')
  })

  it('local .env wins over global when both exist', () => {
    const globalHome = join(tmpBase, 'qa-skills-home')
    mkdirSync(globalHome, { recursive: true })
    writeFileSync(join(globalHome, '.env'), 'MY_VAR=global-value\n')
    process.env.QA_SKILLS_HOME = globalHome

    const localEnv = join(tmpBase, 'local.env')
    writeFileSync(localEnv, 'MY_VAR=local-value\n')

    const result = loadDotenv(localEnv)
    expect(result.MY_VAR).toBe('local-value')
  })

  it('returns {} when neither local nor global .env exists', () => {
    const globalHome = join(tmpBase, 'empty-qa-skills-home')
    mkdirSync(globalHome, { recursive: true })
    process.env.QA_SKILLS_HOME = globalHome

    const nonExistentLocal = join(tmpBase, 'no-such-file.env')
    const result = loadDotenv(nonExistentLocal)
    expect(result).toEqual({})
  })
})

// Issue #366: in a linked git worktree the gitignored `.env` lives only at the
// MAIN worktree root, so a CWD-relative `resolve('.env')` never finds it. The
// base is now `git rev-parse --git-common-dir` (dirname) — deterministic across
// every worktree. `run` is injected so these stay pure/offline.
describe('resolveMainWorktreeRoot', () => {
  it('returns the dirname of the absolute git-common-dir', () => {
    const run = (args) =>
      args.join(' ') === 'rev-parse --path-format=absolute --git-common-dir'
        ? '/Users/dev/repo/.git'
        : null
    expect(resolveMainWorktreeRoot({ run })).toBe('/Users/dev/repo')
  })

  it('resolves the MAIN root even when invoked from inside a linked worktree (common-dir points back to main)', () => {
    // A linked worktree's --git-common-dir still resolves to <main>/.git.
    const run = (args) =>
      args.includes('--git-common-dir') ? '/Users/dev/repo/.git' : '/Users/dev/repo/.git/worktrees/wt'
    expect(resolveMainWorktreeRoot({ run })).toBe('/Users/dev/repo')
  })

  it('falls back to --show-toplevel when git-common-dir yields nothing', () => {
    const run = (args) => (args.includes('--show-toplevel') ? '/Users/dev/toplevel' : null)
    expect(resolveMainWorktreeRoot({ run })).toBe('/Users/dev/toplevel')
  })

  it('falls back to process.cwd() when git yields nothing at all', () => {
    const run = () => null
    expect(resolveMainWorktreeRoot({ run })).toBe(process.cwd())
  })

  it('fails closed when strict resolution cannot find the git common directory', () => {
    const run = () => null
    expect(() => resolveMainWorktreeRoot({ run, allowFallback: false }))
      .toThrow(/MAIN_WORKTREE_ROOT_UNRESOLVED/)
  })

  it('does not mistake a linked worktree top level for main in strict mode', () => {
    const run = args => args.includes('--show-toplevel') ? '/tmp/linked-worktree' : null
    expect(() => resolveMainWorktreeRoot({ run, allowFallback: false }))
      .toThrow(/MAIN_WORKTREE_ROOT_UNRESOLVED/)
  })

  it('rethrows MAIN_ROOT_MANAGED_CHECKOUT when allowFallback is true and there is no lookup', () => {
    const run = () => '/Users/dev/.grok/worktrees/repo/clone/.git'
    expect(() => resolveMainWorktreeRoot({
      run,
      allowFallback: true,
      env: {},
      lookupManagedSourceRepo: () => undefined,
    })).toThrow(/MAIN_ROOT_MANAGED_CHECKOUT/)
  })

  it('resolves a managed fixture cwd to the injected primary', () => {
    const sandbox = join(tmpdir(), `qa-skills-env-managed-${process.pid}-${Date.now()}`)
    const primary = join(sandbox, 'primary')
    const clone = join(sandbox, '.grok', 'worktrees', 'repo', 'clone')
    mkdirSync(join(primary, '.git'), { recursive: true })
    mkdirSync(join(clone, '.git'), { recursive: true })
    try {
      expect(resolveMainWorktreeRoot({
        cwd: clone,
        env: {},
        lookupManagedSourceRepo: () => primary,
      })).toBe(realpathSync(primary))
    } finally {
      rmSync(sandbox, { recursive: true, force: true })
    }
  })

  it('honours QA_SKILLS_MAIN_ROOT even when git points at a managed clone', () => {
    const sandbox = join(tmpdir(), `qa-skills-env-override-${process.pid}-${Date.now()}`)
    const override = join(sandbox, 'override')
    mkdirSync(override, { recursive: true })
    try {
      const run = () => '/Users/dev/.grok/worktrees/repo/clone/.git'
      expect(resolveMainWorktreeRoot({
        run,
        env: { QA_SKILLS_MAIN_ROOT: override },
        lookupManagedSourceRepo: () => {
          throw new Error('lookup must not run when QA_SKILLS_MAIN_ROOT is set')
        },
      })).toBe(realpathSync(override))
    } finally {
      rmSync(sandbox, { recursive: true, force: true })
    }
  })
})

describe('loadDotenv — worktree-root resolution (issue #366)', () => {
  let tmpBase
  const savedQaSkillsHome = process.env.QA_SKILLS_HOME

  beforeEach(() => {
    tmpBase = join(tmpdir(), `qa-skills-wtroot-${process.pid}-${Date.now()}`)
    mkdirSync(tmpBase, { recursive: true })
  })

  afterEach(() => {
    rmSync(tmpBase, { recursive: true, force: true })
    if (savedQaSkillsHome === undefined) delete process.env.QA_SKILLS_HOME
    else process.env.QA_SKILLS_HOME = savedQaSkillsHome
  })

  it('resolves a RELATIVE path against the provided main-worktree root, not CWD', () => {
    const root = join(tmpBase, 'main-root')
    mkdirSync(root, { recursive: true })
    writeFileSync(join(root, '.env'), 'WT_VAR=wt-value\n')
    // CWD is the repo root during the test run; a bare `.env` there would NOT
    // carry WT_VAR — proving the base is `root`, not CWD.
    const result = loadDotenv('.env', { root })
    expect(result.WT_VAR).toBe('wt-value')
  })

  it('passes an absolute path through unchanged (never prepends the root)', () => {
    const root = join(tmpBase, 'unused-root')
    mkdirSync(root, { recursive: true })
    const absDir = join(tmpBase, 'elsewhere')
    mkdirSync(absDir, { recursive: true })
    const absEnv = join(absDir, 'custom.env')
    writeFileSync(absEnv, 'ABS_VAR=abs-value\n')
    const result = loadDotenv(absEnv, { root })
    expect(result.ABS_VAR).toBe('abs-value')
  })
})
