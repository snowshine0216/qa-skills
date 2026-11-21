// ADR 0055 / owner option A: the SBPL profile the scheduler-run local run executes under (macOS sandbox-exec), pure.
// Reads of the user's home are denied except what the run needs; credential stores, .env files, hand secrets and the
// registry are denied explicitly (last rule wins in SBPL, so they come last); writes are denied except the worktree
// (minus its .git pointer, node_modules and scripts) and the temp dir; network out only to localhost (the egress proxy
// and chromedriver / devtools) minus the ports others listen on; keychain services, LaunchServices and Apple events are
// denied (Checkpoint F).
import { describe, expect, it } from 'vitest'
import { ESCAPE_BINARIES, HOME_SECRETS, KEYCHAIN_SERVICES, sandboxProfile, sbplString } from '../../lib/approved/sandboxProfile.mjs'

const input = {
  home: '/Users/u', worktree: '/Users/u/qa/output/automation-review/fix-worktrees/afternoon/J-TC1', tmp: '/private/tmp/sbx-1',
  evidenceDir: '/Users/u/qa/output/automation-review/afternoon/2026-11-19/handoff/fix/s', readable: ['/Users/u/.nvm/versions/node/v25.8.2'],
  envRoots: ['/Users/u/qa', '/Users/u/web-dossier'], dataRoot: '/Users/u/qa', userTemp: '/private/var/folders/xx/yy/T',
}
const profile = sandboxProfile(input)
const lines = profile.split('\n')
const at = (needle) => lines.findIndex((l) => l.includes(needle))

describe('sandboxProfile', () => {
  it('starts from SBPL version 1', () => {
    expect(lines[0]).toBe('(version 1)')
  })

  it('denies reading the home folder (metadata stays readable: path resolution stats every parent), then allows the worktree, the evidence folder, the temp dir and the node install', () => {
    expect(profile).toContain('(deny file-read* (subpath "/Users/u"))')
    expect(at('(allow file-read-metadata (subpath "/Users/u"))')).toBe(at('(deny file-read* (subpath "/Users/u"))') + 1)
    for (const path of [input.worktree, input.evidenceDir, input.tmp, '/Users/u/.nvm/versions/node/v25.8.2']) {
      expect(at(`(allow file-read* (subpath ${sbplString(path)}))`)).toBeGreaterThan(at('(deny file-read* (subpath "/Users/u"))'))
    }
  })

  it('denies every credential store, .env file, hand secrets and the registry AFTER the allows (last rule wins)', () => {
    const lastAllow = Math.max(...lines.map((l, i) => (l.startsWith('(allow file-read*') ? i : -1)))
    for (const rel of HOME_SECRETS) expect(at(`(deny file-read* file-write* (subpath ${sbplString(`/Users/u/${rel}`)}))`)).toBeGreaterThan(lastAllow)
    expect(HOME_SECRETS).toEqual(expect.arrayContaining(['.ssh', '.config/gh', '.gitconfig', '.git-credentials', '.netrc', '.aws', '.docker/config.json', 'Library/Keychains', '.npmrc']))
    expect(at('(deny file-read* file-write* (regex #"^/Users/u/qa(/.*)?/\\.env[^/]*$"))')).toBeGreaterThan(lastAllow)
    expect(at('(deny file-read* file-write* (regex #"^/Users/u/web-dossier(/.*)?/\\.env[^/]*$"))')).toBeGreaterThan(lastAllow)
    expect(at('(deny file-read* file-write* (regex #"^/Users/u/qa/output/automation-review/.*/hand/secrets(/.*)?$"))')).toBeGreaterThan(lastAllow)
    expect(at('(deny file-read* file-write* (subpath "/Users/u/qa/output/automation-review/registry"))')).toBeGreaterThan(lastAllow)
  })

  it('denies all writes except the worktree, the temp dir and the standard devices', () => {
    const deny = at('(deny file-write*)')
    expect(deny).toBeGreaterThan(0)
    expect(at(`(allow file-write* (subpath ${sbplString(input.worktree)}) (subpath ${sbplString(input.tmp)}) (literal "/dev/null")`)).toBeGreaterThan(deny)
  })

  // Checkpoint F H2: the evidence folder holds the script-written facts later verbs trust (work/worktree.json with the
  // gitdir and the node_modules hash, candidate.json, the plan): the sandboxed run may read it, never write it.
  it('the evidence folder is readable but not writable', () => {
    expect(profile).not.toMatch(new RegExp(`allow file-write\\*[^\\n]*${sbplString(input.evidenceDir).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`))
    expect(at(`(allow file-read* (subpath ${sbplString(input.evidenceDir)}))`)).toBeGreaterThan(0)
  })

  // Checkpoint F H2: what runs or is read OUTSIDE the sandbox afterwards (git through the worktree's .git pointer,
  // the repository hook / checker and the node_modules they load) is write-protected inside it, after the allows.
  it('denies writing the worktree .git pointer, tests/wdio/node_modules and tests/wdio/scripts (after the write allows)', () => {
    const allow = at(`(allow file-write* (subpath ${sbplString(input.worktree)})`)
    const guard = at(`(deny file-write* (literal ${sbplString(`${input.worktree}/.git`)}) (subpath ${sbplString(`${input.worktree}/tests/wdio/node_modules`)}) (subpath ${sbplString(`${input.worktree}/tests/wdio/scripts`)}))`)
    expect(guard).toBeGreaterThan(allow)
  })

  // Checkpoint F H3: (allow default) left LaunchServices and Apple events open: `open -a Terminal x.command`,
  // `open https://…` or osascript would run outside the sandbox and the egress proxy.
  // Live 2026-11-21: denying the mach lookup of com.apple.coreservices.launchservicesd makes headless Chrome abort
  // (SIGABRT), and (deny lsopen) alone already refuses LSOpen from any binary (OSStatus -54); so that one stays open.
  it('denies LaunchServices opens, Apple events, the com.apple.lsd.* services and exec of open / osascript', () => {
    expect(profile).toContain('(deny lsopen)')
    expect(profile).toContain('(deny appleevent-send)')
    expect(profile).toContain('(deny mach-lookup (global-name-prefix "com.apple.lsd."))')
    expect(profile).not.toContain('com.apple.coreservices.launchservicesd')
    expect(profile).toContain('(deny process-exec (literal "/usr/bin/open") (literal "/usr/bin/osascript"))')
    expect(ESCAPE_BINARIES).toEqual(['/usr/bin/open', '/usr/bin/osascript'])
  })

  // Checkpoint F M4: SBPL takes one port per localhost rule (no range); the run's chromedriver / devtools ports are
  // chosen inside the sandbox, so localhost:* stays, minus every port something else already listens on.
  it('denies the local ports other processes listen on, after the localhost allow', () => {
    const withPorts = sandboxProfile({ ...input, deniedLocalPorts: [7899, 9224] }).split('\n')
    const allow = withPorts.findIndex((l) => l.startsWith('(allow network-outbound (remote ip "localhost:*")'))
    expect(withPorts.indexOf('(deny network-outbound (remote ip "localhost:7899") (remote ip "localhost:9224"))')).toBeGreaterThan(allow)
    expect(profile).not.toMatch(/deny network-outbound \(remote ip "localhost:\d/)
  })

  it('in the per-user temp dir, chromedriver / Chrome may create only their own scoped folders (chromedriver ignores TMPDIR)', () => {
    expect(at('(allow file-write* (regex #"^/private/var/folders/xx/yy/T/(org\\.chromium\\.Chromium\\.scoped_dir\\.|com\\.google\\.Chrome\\.)[^/]+(/.*)?$"))')).toBeGreaterThan(at('(deny file-write*)'))
  })

  it('unix sockets: bind and connect only inside the temp dir and Chrome\'s scoped temp folders', () => {
    const scoped = 'path-regex #"^/private/var/folders/xx/yy/T/(org\\.chromium\\.Chromium\\.scoped_dir\\.|com\\.google\\.Chrome\\.)[^/]+(/.*)?$"'
    expect(profile).toContain(`(allow network-bind (local ip "localhost:*") (local unix-socket (subpath "/private/tmp/sbx-1")) (local unix-socket (${scoped})))`)
    expect(profile).toContain(`(allow network-outbound (remote ip "localhost:*") (remote unix-socket (subpath "/private/tmp/sbx-1")) (remote unix-socket (${scoped})))`)
  })

  it('network: out only to localhost, binds only on localhost', () => {
    expect(at('(deny network-outbound)')).toBeLessThan(at('(allow network-outbound (remote ip "localhost:*")'))
    expect(at('(deny network-bind)')).toBeLessThan(at('(allow network-bind (local ip "localhost:*")'))
    expect(profile).not.toMatch(/remote (ip|tcp) "\*/)
  })

  it('denies the keychain / security services', () => {
    for (const name of ['com.apple.securityd', 'com.apple.SecurityServer', 'com.apple.secd']) expect(KEYCHAIN_SERVICES).toContain(name)
    expect(profile).toContain('(deny mach-lookup (global-name "com.apple.securityd")')
  })

  it('quotes paths safely', () => {
    expect(sbplString('/a "b"\\c')).toBe('"/a \\"b\\"\\\\c"')
  })
})
