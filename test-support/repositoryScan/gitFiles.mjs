import { execFileSync } from 'node:child_process'
import { SMALL_BINARY_TIMEOUT_MS } from '../childTimeouts.mjs'

// Shared I/O boundary for scan gates; callers retain their own source filters.
export const gitFiles = (repoRoot, { includeUntracked = false } = {}) => {
  const listing = (args) => execFileSync('git', args, {
    cwd: repoRoot,
    timeout: SMALL_BINARY_TIMEOUT_MS,
    // The tracked inventory exceeds Node's default 1MiB output buffer.
    // Keep the full NUL-delimited output; overflow must still throw.
    maxBuffer: 32 * 1024 * 1024,
  }).toString('utf8').split('\0').filter(Boolean)
  const tracked = listing(['ls-files', '-z'])
  const untracked = includeUntracked ? listing(['ls-files', '-z', '--others', '--exclude-standard']) : []
  return [...new Set([...tracked, ...untracked])]
}
