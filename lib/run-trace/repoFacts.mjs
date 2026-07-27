// Repository facts a run stamps into its provenance — I/O boundary.
//
// Every reader here is total: it answers '' rather than throwing, because a
// missing VERSION file or a git that is not on PATH must degrade the run's
// provenance to null, never fail the run. provenance.mjs turns '' into an
// explicit null so the gap is visible instead of guessed.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export function readVersion(mainRoot) {
  try {
    return readFileSync(join(mainRoot, 'VERSION'), 'utf8').trim()
  } catch {
    return ''
  }
}

export function readGitSha(cwd) {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
  } catch {
    return ''
  }
}

// The flags an operator actually passed, recovered from argv. Only the
// value-less switches are recorded: a flag's VALUE (a Confluence URL, a Figma
// URL) can carry a token or a customer identifier, and provenance is written to
// a file that is read back by a dashboard.
const VALUELESS_FLAG_RE = /^--[a-z0-9-]+$/
const FLAGS_WITH_VALUES = new Set(['--confluence-url', '--figma-url', '--feature-type', '--run-id'])

export function collectFlags(argv = []) {
  const flags = []
  for (let index = 0; index < argv.length; index += 1) {
    const arg = String(argv[index])
    if (!VALUELESS_FLAG_RE.test(arg)) continue
    if (FLAGS_WITH_VALUES.has(arg)) {
      index += 1
      continue
    }
    flags.push(arg)
  }
  return flags
}
