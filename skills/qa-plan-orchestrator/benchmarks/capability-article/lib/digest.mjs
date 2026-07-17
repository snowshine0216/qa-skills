// Shard-directory digest helper -- the "Shared runner invariant" every
// offline benchmark under skills/qa-plan-orchestrator/benchmarks/ must uphold
// (plan 2026-07-16 v5, Item 6): a suite must NEVER read or write the
// COMMITTED skills/qa-plan-orchestrator/references/parity-map/ shard dir.
// This suite's own logic never touches FQPO_PARITY_MAP_DIR at all (every
// capability-article check works off fixture articles / a fixture
// KNOWLEDGE_DIR / an in-memory spine, never a parity-map shard) -- this
// digest is still captured defensively, in a try/finally, so a future
// regression that DID reach for the committed dir would be caught here
// rather than silently corrupting it. Mirrors
// benchmarks/feature-decision/lib/digest.mjs (kept as an independent copy so
// this suite has no cross-suite import coupling).
import { readdir, readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join } from 'node:path'

export async function digestShardDir(dir) {
  let names
  try {
    names = await readdir(dir)
  } catch (err) {
    if (err && err.code === 'ENOENT') return []
    throw err
  }
  const files = names.filter((n) => n.endsWith('.json')).sort()
  const rows = []
  for (const name of files) {
    const bytes = await readFile(join(dir, name))
    rows.push({ path: name, sha256: createHash('sha256').update(bytes).digest('hex') })
  }
  return rows
}

// Pure: reports exactly what changed between two digests, so a failure is
// diagnosable rather than a bare mismatch boolean.
export function diffDigests(before, after) {
  const beforeMap = new Map(before.map((r) => [r.path, r.sha256]))
  const afterMap = new Map(after.map((r) => [r.path, r.sha256]))
  const allPaths = [...new Set([...beforeMap.keys(), ...afterMap.keys()])].sort()
  return allPaths
    .filter((p) => beforeMap.get(p) !== afterMap.get(p))
    .map((p) => ({ path: p, before: beforeMap.get(p) ?? null, after: afterMap.get(p) ?? null }))
}
