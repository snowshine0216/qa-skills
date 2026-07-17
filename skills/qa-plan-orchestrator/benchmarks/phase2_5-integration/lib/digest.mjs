// Shard-directory digest helper — the "Shared runner invariant" every offline
// benchmark under skills/qa-plan-orchestrator/benchmarks/ must uphold (plan
// 2026-07-16 v5, Item 6): a suite must NEVER read or write the COMMITTED
// skills/qa-plan-orchestrator/references/parity-map/ shard dir. digestShardDir
// records every shard's relative filename + sha256 (sorted), so run-eval.mjs
// can capture a digest before the run and assert it is byte-identical after,
// in a try/finally, regardless of whether the run itself throws. Pure I/O, no
// mutation, no network. Mirrors benchmarks/feature-decision/lib/digest.mjs and
// benchmarks/capability-article/lib/digest.mjs verbatim (each suite keeps its
// own copy rather than sharing a cross-suite import).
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

// Pure: reports exactly what changed between two digests (added/removed/
// modified shard files), so a failure is diagnosable rather than a bare
// "mismatch" boolean.
export function diffDigests(before, after) {
  const beforeMap = new Map(before.map((r) => [r.path, r.sha256]))
  const afterMap = new Map(after.map((r) => [r.path, r.sha256]))
  const allPaths = [...new Set([...beforeMap.keys(), ...afterMap.keys()])].sort()
  return allPaths
    .filter((p) => beforeMap.get(p) !== afterMap.get(p))
    .map((p) => ({ path: p, before: beforeMap.get(p) ?? null, after: afterMap.get(p) ?? null }))
}
