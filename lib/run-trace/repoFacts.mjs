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

// The flags an operator actually passed, recovered from argv.
//
// A flag's VALUE is never recorded — a Confluence URL or a Figma URL can carry a
// token or a customer identifier, and provenance is written to a file a dashboard
// reads back. But the flag NAME is, and that distinction is load-bearing: this
// function used to skip a value-bearing flag together with its value, so the
// 2026-07-27 pilot recorded `flags: []` for a run invoked with --feature-type —
// erasing the single fact that most changes how that run should be read.
const FLAG_RE = /^--[a-z0-9-]+$/
const FLAGS_WITH_VALUES = new Set([
  '--confluence-url', '--execution-gate-assignments-file', '--figma-url', '--feature-type',
  '--run-id', '--reuse-evidence-from',
])

export function collectFlags(argv = []) {
  const flags = []
  for (let index = 0; index < argv.length; index += 1) {
    const arg = String(argv[index])
    if (!FLAG_RE.test(arg)) continue
    flags.push(arg)
    // Skip the value, whatever it looks like — a value that happens to be
    // flag-shaped must not be mistaken for a flag the operator passed.
    if (FLAGS_WITH_VALUES.has(arg)) index += 1
  }
  return flags
}
