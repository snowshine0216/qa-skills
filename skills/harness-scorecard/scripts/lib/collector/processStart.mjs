// A process's start time (`ps -o lstart`), so a pid that the OS reused for another process is not taken for
// the collect that wrote a progress snapshot (same guard as lib/processMutex.mjs). I/O edge; null when unknown.
import { execFileSync } from 'node:child_process'

export const processStartOf = (pid) => {
  if (!Number.isInteger(pid) || pid <= 0) return null
  try {
    return execFileSync('/bin/ps', ['-p', String(pid), '-o', 'lstart='], { encoding: 'utf8', timeout: 4000, stdio: ['ignore', 'pipe', 'ignore'] }).trim() || null
  } catch {
    return null
  }
}
