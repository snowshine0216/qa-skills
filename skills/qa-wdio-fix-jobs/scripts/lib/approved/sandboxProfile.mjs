// The OS sandbox of the scheduler-run local headless run (ADR 0055, owner option A), pure: the SBPL profile that
// macOS `sandbox-exec` applies to the WDIO command (node, chromedriver, Chrome and everything they start).
// SBPL evaluates every matching rule and the LAST one wins, so the profile is ordered allow-broadly → deny:
//   reads   the user's home is denied (its metadata stays readable: realpath stats every parent), then the worktree, the evidence folder, the temp dir and the extra readable
//           paths (the node install) are allowed; credential stores (HOME_SECRETS), every .env under the envRoots, the
//           hand secrets and the registry of the data root are denied last
//   writes  denied everywhere except the worktree, the temp dir, the standard devices and, in the per-user temp dir
//           (userTemp: chromedriver ignores TMPDIR), Chrome's own scoped folders. Never the evidence folder (it holds
//           the script-written facts later verbs trust: work/worktree.json, candidate.json, the plan) and, inside the
//           worktree, never what runs or is read outside the sandbox afterwards: the .git pointer (git follows it),
//           tests/wdio/node_modules and tests/wdio/scripts (the repository hook / checker and what they load)
//           (Checkpoint F H2)
//   network out only to localhost (the egress proxy that admits the Library host, chromedriver, devtools) minus the
//           ports other processes already listen on (deniedLocalPorts, Checkpoint F M4); binds only on localhost; unix
//           sockets only inside the temp dir and Chrome's scoped temp folders. SBPL cannot filter by host name or IP
//           ("host must be * or localhost") and takes one port per rule, so the Library-host rule lives in the egress
//           proxy (approved/egressProxy.mjs)
//   mach    the keychain / security services are denied
//   escape  LaunchServices opens (lsopen), Apple events, the com.apple.lsd.* services and exec of open / osascript are
//           denied: each would start a program outside the sandbox and the egress proxy (Checkpoint F H3). The mach
//           lookup of com.apple.coreservices.launchservicesd stays allowed: denying it aborts headless Chrome (live
//           2026-11-21), and (deny lsopen) alone already refuses LSOpen from any binary (OSStatus -54)
export const HOME_SECRETS = Object.freeze([
  '.ssh', '.config/gh', '.config/git', '.gitconfig', '.git-credentials', '.netrc', '.aws', '.docker/config.json',
  'Library/Keychains', '.npmrc', '.claude', '.claude.json', '.codex', '.grok', '.kube', '.gnupg',
])
export const KEYCHAIN_SERVICES = Object.freeze([
  'com.apple.securityd', 'com.apple.SecurityServer', 'com.apple.secd', 'com.apple.security.agent', 'com.apple.security.authhost',
  'com.apple.security.keychain-circle-notification', 'com.apple.security.cloudkeychainproxy3', 'com.apple.security.syspolicy',
])
export const ESCAPE_BINARIES = Object.freeze(['/usr/bin/open', '/usr/bin/osascript'])
const DEVICES = '(literal "/dev/null") (literal "/dev/zero") (literal "/dev/dtracehelper") (regex #"^/dev/(tty|ttys[0-9]+|fd/[0-9]+)$")'

/** An SBPL string literal. */
export const sbplString = (text) => `"${String(text).replace(/[\\"]/g, (c) => `\\${c}`)}"`
const regexLiteral = (path) => String(path).replace(/[.*+?^${}()|[\]\\]/g, (c) => `\\${c}`)

// Chrome's own scoped folders in the per-user temp dir (chromedriver ignores TMPDIR).
const chromeTemp = (userTemp) => `#"^${regexLiteral(userTemp)}/(org\\.chromium\\.Chromium\\.scoped_dir\\.|com\\.google\\.Chrome\\.)[^/]+(/.*)?$"`

const unixSockets = (side, { tmp, userTemp }) => [
  `(${side} unix-socket (subpath ${sbplString(tmp)}))`,
  ...(userTemp ? [`(${side} unix-socket (path-regex ${chromeTemp(userTemp)}))`] : []),
].join(' ')

const subpaths = (paths) => paths.map((p) => `(subpath ${sbplString(p)})`).join(' ')

const readRules = ({ home, worktree, tmp, evidenceDir, readable }) => [
  `(deny file-read* (subpath ${sbplString(home)}))`,
  `(allow file-read-metadata (subpath ${sbplString(home)}))`,
  ...[worktree, evidenceDir, tmp, ...readable].map((p) => `(allow file-read* (subpath ${sbplString(p)}))`),
]

const writeRules = ({ worktree, tmp, userTemp }) => [
  '(deny file-write*)',
  `(allow file-write* ${subpaths([worktree, tmp])} ${DEVICES})`,
  ...(userTemp ? [`(allow file-write* (regex ${chromeTemp(userTemp)}))`] : []),
  `(deny file-write* (literal ${sbplString(`${worktree}/.git`)}) ${subpaths([`${worktree}/tests/wdio/node_modules`, `${worktree}/tests/wdio/scripts`])})`,
]

const secretRules = ({ home, envRoots, dataRoot }) => [
  ...HOME_SECRETS.map((rel) => `(deny file-read* file-write* (subpath ${sbplString(`${home}/${rel}`)}))`),
  ...envRoots.map((root) => `(deny file-read* file-write* (regex #"^${regexLiteral(root)}(/.*)?/\\.env[^/]*$"))`),
  `(deny file-read* file-write* (regex #"^${regexLiteral(dataRoot)}/output/automation-review/.*/hand/secrets(/.*)?$"))`,
  `(deny file-read* file-write* (subpath ${sbplString(`${dataRoot}/output/automation-review/registry`)}))`,
]

const networkRules = (input) => [
  '(deny network-outbound)',
  `(allow network-outbound (remote ip "localhost:*") ${unixSockets('remote', input)})`,
  ...(input.deniedLocalPorts.length > 0 ? [`(deny network-outbound ${input.deniedLocalPorts.map((port) => `(remote ip "localhost:${port}")`).join(' ')})`] : []),
  '(deny network-bind)',
  `(allow network-bind (local ip "localhost:*") ${unixSockets('local', input)})`,
]

const escapeRules = () => [
  '(deny lsopen)',
  '(deny appleevent-send)',
  '(deny mach-lookup (global-name-prefix "com.apple.lsd."))',
  `(deny process-exec ${ESCAPE_BINARIES.map((path) => `(literal ${sbplString(path)})`).join(' ')})`,
]

/**
 * @param {{ home, worktree, tmp, evidenceDir, readable: string[], envRoots: string[], dataRoot, userTemp?, deniedLocalPorts?: number[] }} input
 *   canonical paths (realpath: /private/tmp, /private/var); readable = extra read-only paths inside home (the node install)
 */
export const sandboxProfile = (input) => {
  const full = { readable: [], envRoots: [], deniedLocalPorts: [], ...input }
  return [
    '(version 1)',
    '(allow default)',
    ...readRules(full),
    ...writeRules(full),
    ...secretRules(full),
    ...networkRules(full),
    `(deny mach-lookup ${KEYCHAIN_SERVICES.map((name) => `(global-name ${sbplString(name)})`).join(' ')})`,
    ...escapeRules(),
    '',
  ].join('\n')
}
