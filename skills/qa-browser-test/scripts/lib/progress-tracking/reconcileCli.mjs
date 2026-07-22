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
  console.log(`[reconcile] counts: pass=${result.counts.pass} fail=${result.counts.fail} blocked=${result.counts.blocked} pending=${result.counts.pending}`)
}
