import { describe, it, expect } from 'vitest'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// A literal NUL byte anywhere in a tracked text source makes git (and grep, rg,
// and every `git diff` review surface) classify the file as BINARY. The diff
// then renders as "Bin 0 -> N bytes", content-based gates silently match
// nothing, and the file becomes unreviewable in a PR. NUL is still a legitimate
// *value* (a composite-key delimiter, an unsafe-key test input) — it just has to
// be written as the `\0` escape rather than emitted as a raw byte.
const TEXT_SOURCE_EXTENSIONS = ['.mjs', '.js', '.cjs', '.json', '.md', '.ts', '.sh', '.yml', '.yaml']

// MEASURED, not guessed. An instrumented probe timed every `git` child these tests
// start: 901ms max IDLE and 1494ms max under SIX concurrent full-suite runs across
// 382 samples (p99 1266ms) — about 2x amplification, NOT the 13.4x a node startup
// took in the same run. 4000 is 2.7x that worst case, so it catches a WEDGED git
// and never a merely slow one. Derivation:
// docs/handoffs/2026-07-30-unbounded-exec-bounds.md.
const GIT_TIMEOUT_MS = 4000

const REPO_ROOT = execFileSync('git', ['rev-parse', '--show-toplevel'],
  { encoding: 'utf8', timeout: GIT_TIMEOUT_MS }).trim()

const trackedTextSources = () =>
  execFileSync('git', ['ls-files', '-z'], { cwd: REPO_ROOT, encoding: 'buffer', timeout: GIT_TIMEOUT_MS })
    .toString('utf8')
    .split('\0')
    .filter(Boolean)
    .filter((p) => TEXT_SOURCE_EXTENSIONS.some((ext) => p.endsWith(ext)))

const nulOffsets = (buf) => {
  const offsets = []
  for (let i = 0; i < buf.length; i += 1) if (buf[i] === 0) offsets.push(i)
  return offsets
}

const describeOffset = (buf, offset) => {
  const lineNumber = buf.subarray(0, offset).toString('utf8').split('\n').length
  return `line ${lineNumber} (byte ${offset})`
}

describe('tracked text sources are free of literal NUL bytes', () => {
  it('finds no raw NUL byte in any tracked text source', () => {
    const offenders = trackedTextSources().flatMap((relativePath) => {
      let buf
      try {
        buf = readFileSync(join(REPO_ROOT, relativePath))
      } catch {
        return [] // deleted-but-still-indexed; not this gate's concern
      }
      const offsets = nulOffsets(buf)
      if (offsets.length === 0) return []
      return [`${relativePath}: ${offsets.length} NUL byte(s) at ${offsets.map((o) => describeOffset(buf, o)).join(', ')}`]
    })

    expect(
      offenders,
      `Literal NUL bytes make these files binary to git/grep. Write the escape \\u0000 instead:\n${offenders.join('\n')}`,
    ).toEqual([])
  })
})
