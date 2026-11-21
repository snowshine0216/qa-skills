// The OS sandbox of hand-setup's body child (security audit H1 (b)), pure: the SBPL profile macOS
// `sandbox-exec` applies to `node evalBody.mjs <module>`, which imports web-dossier code from the run's
// saved spec sources. A minimal copy of the rules of qa-wdio-fix-jobs approved/sandboxProfile.mjs (that
// file is not imported: its owner changes it independently). SBPL applies the LAST matching rule:
//   reads    the home folder is denied (its metadata stays readable: realpath stats every parent), then
//            the stage (the temp copy), the lodash link target and the node install are allowed;
//            hand/secrets anywhere and the home credential stores are denied last
//   writes   denied except the stage and the standard devices
//   network  denied entirely (no request can carry anything out)
// Without sandbox-exec (not macOS) the child runs as before and hand-setup prints a warning.
export const SANDBOX_EXEC = '/usr/bin/sandbox-exec'

export const HOME_SECRETS = Object.freeze([
  '.ssh', '.config/gh', '.config/git', '.gitconfig', '.git-credentials', '.netrc', '.aws', '.docker/config.json',
  'Library/Keychains', '.npmrc', '.claude', '.claude.json', '.codex', '.grok', '.kube', '.gnupg',
])

const DEVICES = '(literal "/dev/null") (literal "/dev/zero") (literal "/dev/dtracehelper") (regex #"^/dev/(tty|ttys[0-9]+|fd/[0-9]+)$")'

/** An SBPL string literal. */
export const sbplString = (text) => `"${String(text).replace(/[\\"]/g, (c) => `\\${c}`)}"`

const readRules = ({ home, stage, readable }) => [
  `(deny file-read* (subpath ${sbplString(home)}))`,
  `(allow file-read-metadata (subpath ${sbplString(home)}))`,
  ...[stage, ...readable].map((p) => `(allow file-read* (subpath ${sbplString(p)}))`),
]

const secretRules = ({ home }) => [
  ...HOME_SECRETS.map((rel) => `(deny file-read* file-write* (subpath ${sbplString(`${home}/${rel}`)}))`),
  '(deny file-read* file-write* (regex #"/hand/secrets(/.*)?$"))',
]

/**
 * @param {{ home: string, stage: string, readable: string[] }} input canonical paths (realpath: /private/var, /private/tmp);
 *   readable = the lodash link target and the node install
 */
export const bodySandboxProfile = (input) => [
  '(version 1)',
  '(allow default)',
  ...readRules(input),
  ...secretRules(input),
  '(deny file-write*)',
  `(allow file-write* (subpath ${sbplString(input.stage)}) ${DEVICES})`,
  '(deny network*)',
  '',
].join('\n')

/** The command that runs node with `args`: under sandbox-exec when it is there, else as before with a warning. */
export const sandboxedCommand = ({ sandboxExec, profile, node, args }) => (sandboxExec
  ? { command: sandboxExec, args: ['-p', profile, node, ...args], warning: null }
  : { command: node, args, warning: 'sandbox-exec missing: the body module ran without the OS sandbox' })
