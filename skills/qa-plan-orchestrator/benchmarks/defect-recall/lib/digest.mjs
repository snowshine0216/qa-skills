// Shard-directory digest helper -- the "Shared runner invariant" every offline
// benchmark under skills/qa-plan-orchestrator/benchmarks/ upholds: a suite must
// NEVER read or write the COMMITTED references/parity-map/ shard dir. This suite's
// own logic never touches the parity map at all; the digest is captured
// defensively in run-eval.mjs (before/after, try/finally) so a future regression
// that DID reach for the committed dir is caught rather than silently corrupting
// it. Independent copy of capability-article/lib/digest.mjs (kept per-suite so
// there is no cross-suite import coupling).
import { readdir, readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join } from 'node:path'

export async function digestShardDir(dir) {
  const names = await readdir(dir).catch((err) => {
    if (err && err.code === 'ENOENT') return null
    throw err
  })
  if (names === null) return []
  const files = names.filter((name) => name.endsWith('.json')).sort()
  const rows = []
  for (const name of files) {
    const bytes = await readFile(join(dir, name))
    rows.push({ path: name, sha256: createHash('sha256').update(bytes).digest('hex') })
  }
  return rows
}

// Pure: reports exactly what changed between two digests.
export function diffDigests(before, after) {
  const beforeMap = new Map(before.map((row) => [row.path, row.sha256]))
  const afterMap = new Map(after.map((row) => [row.path, row.sha256]))
  const allPaths = [...new Set([...beforeMap.keys(), ...afterMap.keys()])].sort()
  return allPaths
    .filter((path) => beforeMap.get(path) !== afterMap.get(path))
    .map((path) => ({ path, before: beforeMap.get(path) ?? null, after: afterMap.get(path) ?? null }))
}
