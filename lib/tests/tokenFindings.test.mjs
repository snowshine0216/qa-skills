// Security audit (F4/F5): text that leaves the machine (ticket, comment, PR body, the candidate's patch) must not
// carry a credential: the values of the token variables when set, and well-known token shapes. Findings name
// the kind, never the value.
import { describe, expect, it } from 'vitest'
import { secretEnvValues, tokenFindings } from '../tokenFindings.mjs'

const env = { JIRA_API_TOKEN: 'jira-token-value-1234', GH_TOKEN: 'gh-token-value-5678', WEB_DOSSIER_CI_JENKINS_TOKEN: 'jenkins-token-9999', GITHUB_TOKEN: '', HOME: '/Users/u', SHORT_TOKEN: 'abc' }

describe('secretEnvValues', () => {
  it('the set values of JIRA_API_TOKEN, GH_TOKEN, GITHUB_TOKEN and any *TOKEN variable (8+ chars)', () => {
    expect(secretEnvValues(env).toSorted()).toEqual(['gh-token-value-5678', 'jenkins-token-9999', 'jira-token-value-1234'])
  })
})

describe('tokenFindings', () => {
  it('finds a token variable value and names its variable, not the value', () => {
    expect(tokenFindings('see jira-token-value-1234 here', env)).toEqual(['the value of JIRA_API_TOKEN'])
  })

  it.each([
    ['an Atlassian API token', 'ATATT3xFfGF0abcdefghijklmnopqrstuvwxyz0123'],
    ['a GitHub token', 'ghp_abcdefghijklmnopqrstuvwxyz0123456789'],
    ['a GitHub token', 'github_pat_11ABCDEFG0abcdefghijkl_mnopqrstuvwx'],
    ['a GitHub token', 'gho_abcdefghijklmnopqrstuvwxyz0123456789'],
    ['a Slack token', 'xoxb-1234567890-abcdefghij'],
  ])('finds %s shape', (kind, token) => {
    expect(tokenFindings(`x ${token} y`, {})).toEqual([kind])
  })

  it('nothing in plain text', () => {
    expect(tokenFindings('The close button moved; the page object finds it by its test id.', env)).toEqual([])
  })
})

// Security L8: the env values that count as secrets are those of *_TOKEN, *_PASSWORD, *_SECRET and *_KEY variables.
describe('secretEnvValues: passwords, secrets and keys too (L8)', () => {
  const more = { MSTR_PASSWORD: 'mstr-pass-value-1', CLIENT_SECRET: 'client-secret-value-2', CONTEXT7_API_KEY: 'ctx7-key-value-3', KEYBOARD: 'not-a-secret-value', PASSWORD_HINT_FILE: 'x-not-a-secret-y' }

  it('collects the set values of *_PASSWORD, *_SECRET and *_KEY (8+ chars), not other names', () => {
    expect(secretEnvValues(more).toSorted()).toEqual(['client-secret-value-2', 'ctx7-key-value-3', 'mstr-pass-value-1'])
  })

  it('names the variable of a value found in text', () => {
    expect(tokenFindings('pw mstr-pass-value-1 and key ctx7-key-value-3', more)).toEqual(['the value of MSTR_PASSWORD', 'the value of CONTEXT7_API_KEY'])
  })
})
