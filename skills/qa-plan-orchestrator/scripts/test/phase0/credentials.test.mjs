// The P0.a/P0.b root cause, tested at the layer that actually had the bug: not
// the fetchers, which behaved correctly given what they were handed, but the
// thing that handed them nothing.
//
// Two independent failures met here on the 2026-07-27 pilot run:
//   1. Nothing under skills/qa-plan-orchestrator/scripts/lib ever called
//      loadDotenv, so `process.env.JIRA_*` was undefined despite a `.env` with
//      working credentials sitting at the repo root.
//   2. `.env` declares no CONFLUENCE_* keys at all — yet phase 1 read the design
//      page in that same run, because ITS path goes through
//      resolveConfluenceReadConfig and falls back to the confluence CLI profile.
//      Phase 0 never consulted it, so the two phases disagreed about whether
//      Confluence was reachable, in the same run, minutes apart.
//
// Every test here is hermetic: the dotenv map and the CLI-config reader are both
// injected, so nothing depends on this machine having (or not having) a `.env`
// or a ~/.confluence-cli/config.json.
import { describe, it, expect } from 'vitest'
import { phase0Config, jiraEnv, confluenceEnv } from '../../lib/phase0/credentials.mjs'

const CLI_CONFIG = {
  activeProfile: 'default',
  profiles: {
    default: {
      protocol: 'https',
      domain: 'example.atlassian.net',
      apiPath: '/wiki/rest/api',
      authType: 'basic',
      email: 'profile@example.com',
      token: 'profile-token',
    },
  },
}

// The injected CLI-config reader. `null` content means "no such file", which is
// how resolveConfluenceReadConfig's own I/O edge reports absence.
const cliReader = (content) => () => {
  if (content === null) throw new Error('ENOENT: no such file or directory')
  return JSON.stringify(content)
}

const NO_CLI = { cliConfigPath: '/nonexistent/config.json', readFileSyncImpl: cliReader(null) }
const WITH_CLI = { cliConfigPath: '/injected/config.json', readFileSyncImpl: cliReader(CLI_CONFIG) }

describe('phase0Config — the merge that nobody was doing', () => {
  it('reads a value that exists ONLY in .env — the whole point of the fix', () => {
    const config = phase0Config({ processEnv: {}, dotenv: { JIRA_BASE_URL: 'https://from-dotenv' } })
    expect(config.JIRA_BASE_URL).toBe('https://from-dotenv')
  })

  it('a real process env var still wins over the .env value', () => {
    const config = phase0Config({
      processEnv: { JIRA_BASE_URL: 'https://from-env' },
      dotenv: { JIRA_BASE_URL: 'https://from-dotenv' },
    })
    expect(config.JIRA_BASE_URL).toBe('https://from-env')
  })

  it('an empty-string env var is absent, not a value that shadows .env', () => {
    const config = phase0Config({
      processEnv: { JIRA_BASE_URL: '' },
      dotenv: { JIRA_BASE_URL: 'https://from-dotenv' },
    })
    expect(config.JIRA_BASE_URL).toBe('https://from-dotenv')
  })

  it('is pure given both inputs — no I/O when dotenv is injected', () => {
    const args = { processEnv: { A: '1' }, dotenv: { B: '2' } }
    expect(phase0Config(args)).toEqual(phase0Config(args))
  })
})

describe('jiraEnv', () => {
  it('resolves the full tuple from .env alone — the pilot-run case', () => {
    const config = phase0Config({
      processEnv: {},
      dotenv: {
        JIRA_BASE_URL: 'https://example.atlassian.net',
        JIRA_EMAIL: 'tester@example.com',
        JIRA_API_TOKEN: 'token',
      },
    })
    expect(jiraEnv({ config })).toEqual({
      baseUrl: 'https://example.atlassian.net',
      email: 'tester@example.com',
      apiToken: 'token',
    })
  })

  it('accepts JIRA_API_EMAIL as the alias for JIRA_EMAIL', () => {
    const config = phase0Config({ processEnv: {}, dotenv: { JIRA_API_EMAIL: 'alias@example.com' } })
    expect(jiraEnv({ config }).email).toBe('alias@example.com')
  })

  it('reports absent fields as undefined rather than inventing them', () => {
    expect(jiraEnv({ config: {} })).toEqual({ baseUrl: undefined, email: undefined, apiToken: undefined })
  })
})

describe('confluenceEnv — phase 0 and phase 1 can no longer disagree', () => {
  it('a complete CONFLUENCE_* tuple is used directly, and the CLI profile is never read', () => {
    let read = 0
    const config = {
      CONFLUENCE_BASE_URL: 'https://direct.atlassian.net/wiki',
      CONFLUENCE_EMAIL: 'direct@example.com',
      CONFLUENCE_API_TOKEN: 'direct-token',
    }
    const resolved = confluenceEnv({
      config,
      cliConfigPath: '/injected/config.json',
      readFileSyncImpl: () => { read += 1; return JSON.stringify(CLI_CONFIG) },
    })
    expect(resolved).toEqual({
      baseUrl: 'https://direct.atlassian.net/wiki',
      email: 'direct@example.com',
      apiToken: 'direct-token',
    })
    expect(read).toBe(0)
  })

  it('CONFLUENCE_API_EMAIL is accepted as the alias', () => {
    const resolved = confluenceEnv({
      config: {
        CONFLUENCE_BASE_URL: 'https://direct.atlassian.net/wiki',
        CONFLUENCE_API_EMAIL: 'alias@example.com',
        CONFLUENCE_API_TOKEN: 'direct-token',
      },
      ...NO_CLI,
    })
    expect(resolved.email).toBe('alias@example.com')
  })

  // THE FIX. `.env` declares no CONFLUENCE_* keys on the operator's machine, so
  // before this the tuple was empty and phase 0 reported missing_env while phase
  // 1 read the page successfully seconds later.
  it('falls back to the CLI profile when no CONFLUENCE_* tuple exists', () => {
    expect(confluenceEnv({ config: {}, ...WITH_CLI })).toEqual({
      baseUrl: 'https://example.atlassian.net/wiki',
      email: 'profile@example.com',
      apiToken: 'profile-token',
    })
  })

  // The fetcher builds `${baseUrl}/api/v2/pages/<id>`. The CLI profile stores a
  // bare site origin plus an apiPath of `/wiki/rest/api`, so the context path has
  // to be carried across or every v2 request 404s on the wrong host path.
  it('carries the profile context path across, so the v2 base is the /wiki one', () => {
    expect(confluenceEnv({ config: {}, ...WITH_CLI }).baseUrl).toBe('https://example.atlassian.net/wiki')
  })

  it('a server-style profile with no context path yields the bare origin', () => {
    const serverProfile = {
      activeProfile: 'srv',
      profiles: {
        srv: { protocol: 'https', domain: 'wiki.internal', apiPath: '/rest/api', authType: 'basic', email: 'e@x.io', token: 't' },
      },
    }
    const resolved = confluenceEnv({
      config: {},
      cliConfigPath: '/injected/config.json',
      readFileSyncImpl: cliReader(serverProfile),
    })
    expect(resolved.baseUrl).toBe('https://wiki.internal')
  })

  it('a PARTIAL CONFLUENCE_* tuple falls through to the profile — never a mix of the two', () => {
    const resolved = confluenceEnv({
      config: { CONFLUENCE_BASE_URL: 'https://half.atlassian.net/wiki' },
      ...WITH_CLI,
    })
    expect(resolved).toEqual({
      baseUrl: 'https://example.atlassian.net/wiki',
      email: 'profile@example.com',
      apiToken: 'profile-token',
    })
  })

  // The Basic-auth fetcher has no bearer path. Adopting a bearer profile would
  // hand it a token it cannot use and produce an http_error 401 that blames the
  // credentials instead of naming the unsupported auth type.
  it('does NOT adopt a bearer profile — the fetcher is Basic-only', () => {
    const bearerProfile = {
      activeProfile: 'b',
      profiles: {
        b: { protocol: 'https', domain: 'x.atlassian.net', apiPath: '/wiki/rest/api', authType: 'bearer', token: 't' },
      },
    }
    const resolved = confluenceEnv({
      config: {},
      cliConfigPath: '/injected/config.json',
      readFileSyncImpl: cliReader(bearerProfile),
    })
    expect(resolved.email).toBeUndefined()
    expect(resolved.baseUrl).toBeUndefined()
  })

  // Never throws: resolveConfluenceReadConfig DOES throw when neither origin is
  // complete, and a credential lookup that throws would turn a non-fatal
  // enrichment into a phase-0 crash.
  it('with no tuple and no readable profile, returns an empty tuple instead of throwing', () => {
    expect(() => confluenceEnv({ config: {}, ...NO_CLI })).not.toThrow()
    expect(confluenceEnv({ config: {}, ...NO_CLI })).toEqual({
      baseUrl: undefined, email: undefined, apiToken: undefined,
    })
  })

  it('an unparsable CLI config is absence, not an error', () => {
    const resolved = confluenceEnv({
      config: {},
      cliConfigPath: '/injected/config.json',
      readFileSyncImpl: () => 'not json {',
    })
    expect(resolved.baseUrl).toBeUndefined()
  })
})
