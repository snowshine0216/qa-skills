// The OS sandbox of the scheduler-run local headless run (ADR 0055, owner option A), pure: the SBPL profile that
// macOS `sandbox-exec` applies to the WDIO command (node, chromedriver, Chrome and everything they start).
// SBPL evaluates every matching rule and the LAST one wins, so the profile is ordered allow-broadly → deny:
//   reads   the user's home is denied (its metadata stays readable: realpath stats every parent), then the worktree, the evidence folder, the temp dir and the extra readable
//           paths (the node install) are allowed; credential stores (HOME_SECRETS), every .env under the envRoots, the
//           hand secrets and the registry of the data root are denied last
//   writes  denied everywhere except the worktree, the temp dir, the evidence folder, the standard devices and, in the
//           per-user temp dir (userTemp: chromedriver ignores TMPDIR), Chrome's own scoped folders
//   network out only to localhost (the egress proxy that admits the Library host, chromedriver, devtools); binds
//           only on localhost; unix sockets only inside the temp dir and Chrome's scoped temp folders. SBPL cannot filter by host name or IP ("host must be * or localhost"), so the
//           Library-host rule lives in the egress proxy (approved/egressProxy.mjs)
//   mach    the keychain / security services are denied
export const HOME_SECRETS = Object.freeze([
  '.ssh', '.config/gh', '.config/git', '.gitconfig', '.git-credentials', '.netrc', '.aws', '.docker/config.json',
  'Library/Keychains', '.npmrc', '.claude', '.claude.json', '.codex', '.grok', '.kube', '.gnupg',
])
export const KEYCHAIN_SERVICES = Object.freeze([
  'com.apple.securityd', 'com.apple.SecurityServer', 'com.apple.secd', 'com.apple.security.agent', 'com.apple.security.authhost',
  'com.apple.security.keychain-circle-notification', 'com.apple.security.cloudkeychainproxy3', 'com.apple.security.syspolicy',
])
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

const secretRules = ({ home, envRoots, dataRoot }) => [
  ...HOME_SECRETS.map((rel) => `(deny file-read* file-write* (subpath ${sbplString(`${home}/${rel}`)}))`),
  ...envRoots.map((root) => `(deny file-read* file-write* (regex #"^${regexLiteral(root)}(/.*)?/\\.env[^/]*$"))`),
  `(deny file-read* file-write* (regex #"^${regexLiteral(dataRoot)}/output/automation-review/.*/hand/secrets(/.*)?$"))`,
  `(deny file-read* file-write* (subpath ${sbplString(`${dataRoot}/output/automation-review/registry`)}))`,
]

/**
 * @param {{ home, worktree, tmp, evidenceDir, readable: string[], envRoots: string[], dataRoot, userTemp? }} input canonical paths
 *   (realpath: /private/tmp, /private/var); readable = extra read-only paths inside home (the node install)
 */
export const sandboxProfile = (input) => [
  '(version 1)',
  '(allow default)',
  ...readRules({ readable: [], ...input }),
  '(deny file-write*)',
  `(allow file-write* ${subpaths([input.worktree, input.tmp, input.evidenceDir])} ${DEVICES})`,
  ...(input.userTemp ? [`(allow file-write* (regex ${chromeTemp(input.userTemp)}))`] : []),
  ...secretRules({ envRoots: [], ...input }),
  '(deny network-outbound)',
  `(allow network-outbound (remote ip "localhost:*") ${unixSockets('remote', input)})`,
  '(deny network-bind)',
  `(allow network-bind (local ip "localhost:*") ${unixSockets('local', input)})`,
  `(deny mach-lookup ${KEYCHAIN_SERVICES.map((name) => `(global-name ${sbplString(name)})`).join(' ')})`,
  '',
].join('\n')
