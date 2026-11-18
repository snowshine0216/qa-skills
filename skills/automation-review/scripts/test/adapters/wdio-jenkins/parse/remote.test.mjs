import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseCheckouts, testRepoCommit } from '../../../../lib/adapters/wdio-jenkins/parse/checkout.mjs'
import { checkoutRemote, parseRemotes, redactUrl } from '../../../../lib/adapters/wdio-jenkins/parse/remote.mjs'

const fixture = (name) =>
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'fixtures', name), 'utf8')

const CONFIG = 'https://github.com/mstr-tech/application_jenkins_configfile.git'
const WEB_DOSSIER = 'git@github.com:mstr-kiai/web-dossier.git'

const remoteOf = (text, branch) => {
  const checkouts = parseCheckouts(text)
  return checkoutRemote(parseRemotes(text), checkouts, testRepoCommit(checkouts, branch))
}

describe('parseRemotes', () => {
  it('lists the git remote lines of DerivedElements #23 with kind and line', () => {
    expect(parseRemotes(fixture('derivedElements-23.console.txt'))).toEqual([
      { kind: 'config', url: CONFIG, line: 10 },
      { kind: 'fetching', url: CONFIG, line: 11 },
      { kind: 'fetch', url: CONFIG, line: 15 },
      { kind: 'config', url: WEB_DOSSIER, line: 32 },
      { kind: 'fetching', url: WEB_DOSSIER, line: 33 },
      { kind: 'fetch', url: WEB_DOSSIER, line: 36 },
    ])
  })

  it('reads a Cloning repository line', () => {
    expect(parseRemotes('Cloning repository https://github.com/acme/tests.git')).toEqual([
      { kind: 'cloning', url: 'https://github.com/acme/tests.git', line: 1 },
    ])
  })

  it('ignores a git fetch from a remote name rather than a URL', () => {
    expect(parseRemotes(' > git fetch --tags --force --progress -- origin +refs/heads/*:refs/remotes/origin/*')).toEqual([])
  })
})

describe('checkoutRemote', () => {
  it('picks the test repo remote (m2021), not the config repo remote (master)', () => {
    expect(remoteOf(fixture('derivedElements-23.console.txt'), 'm2021')).toEqual({ url: WEB_DOSSIER, line: 33 })
  })

  it('reads each checkout block on its own: the config repo remote for the first master checkout, none for the second', () => {
    const text = fixture('derivedElements-23.console.txt')
    const checkouts = parseCheckouts(text)
    expect(checkoutRemote(parseRemotes(text), checkouts, checkouts[0])).toEqual({ url: CONFIG, line: 11 })
    expect(checkoutRemote(parseRemotes(text), checkouts, checkouts[1])).toBeNull()
  })

  it('falls back to the git fetch line when it is the only remote line (ReportFilter_Transitions #24)', () => {
    expect(remoteOf(fixture('reportFilterTransitions-24.console.txt'), 'm2021')).toEqual({ url: WEB_DOSSIER, line: 4 })
  })

  it('returns null when no remote line precedes the checkout in its block', () => {
    const text = [' > git config remote.origin.url https://x/cfg.git # timeout=10', 'Checking out Revision aaaaaaa (refs/remotes/origin/master)', 'Checking out Revision bbbbbbb (refs/remotes/origin/m2021)'].join('\n')
    expect(remoteOf(text, 'm2021')).toBeNull()
  })

  it('returns null without a picked checkout', () => {
    expect(checkoutRemote([{ kind: 'config', url: CONFIG, line: 1 }], [], null)).toBeNull()
  })
})

describe('redactUrl', () => {
  it('drops userinfo from a scheme URL', () => {
    expect(redactUrl('https://bot:s3cr3t@github.com/acme/tests.git')).toBe('https://github.com/acme/tests.git')
    expect(redactUrl('https://ghp_token123@github.com/acme/tests.git')).toBe('https://github.com/acme/tests.git')
  })

  it('keeps scp-like and credential-free URLs as they are', () => {
    expect(redactUrl(WEB_DOSSIER)).toBe(WEB_DOSSIER)
    expect(redactUrl(CONFIG)).toBe(CONFIG)
  })

  it('redacts the URL that checkoutRemote returns', () => {
    const text = ['Fetching upstream changes from https://bot:s3cr3t@github.com/acme/tests.git', 'Checking out Revision aaaaaaa (refs/remotes/origin/m2021)'].join('\n')
    expect(remoteOf(text, 'm2021')).toEqual({ url: 'https://github.com/acme/tests.git', line: 1 })
  })
})
