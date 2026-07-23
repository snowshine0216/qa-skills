#!/usr/bin/env node
// Thin CLI shim around progressReconciler.reconcileProgress(runDir).
// Used by run.sh when --reconcile-progress is given to replay step-tick +
// Status Summary writes against existing scenario_result_*.json artifacts.

import { reconcileProgress } from './progressReconciler.mjs'

const runDir = process.argv[2]
if (!runDir) {
  console.error('Usage: reconcileCli.mjs <runDir>')
  process.exit(1)
}

const result = await reconcileProgress(runDir)
console.log(`[reconcile] scenarios updated: ${result.scenariosUpdated}`)
if (result.counts) {
  const c = result.counts
  // Legacy (v1) counts are { pass, fail, blocked, pending } — byte-identical
  // output to before Task 17. Sharded (v2) counts are the derived aggregate
  // shape { total, completed, failed, blocked, skipped, pending } (Task 17):
  // the two never collide on a `pass` key, so this dispatches on that alone.
  if (c.pass !== undefined) {
    console.log(`[reconcile] counts: pass=${c.pass} fail=${c.fail} blocked=${c.blocked} pending=${c.pending}`)
  } else {
    console.log(`[reconcile] counts: total=${c.total} completed=${c.completed} failed=${c.failed} blocked=${c.blocked} no-result=${c.no_result} skipped=${c.skipped} pending=${c.pending}`)
  }
}
