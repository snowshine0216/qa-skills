#!/usr/bin/env node
// Thin CLI shim around atomicUnitCommit.commitCheck (coverage-contract v2, Task 6) —
// same shape as reconcileCli.mjs's shim around progressReconciler.reconcileProgress.
// Gives the atomic mark-check commit boundary a real process boundary for the Step-6
// subprocess smoke test, self-contained here rather than wired through runStage.mjs
// (Task 6 does not modify runStage.mjs).
//
//   node markCheckCli.mjs mark-check <runDir> <unitId> <checkId> --status <status>
//     [--kind object|scenario] [--check-kind setup|value] [--attempt N] [--generation N]
//     [--evidence '<json>']
//
// Exit codes: 0 ok; 1 usage error; 3 EVIDENCE_REQUIRED; 4 STALE_GENERATION; 2 other.

import { commitCheck } from './atomicUnitCommit.mjs'

function parseMarkCheckArgs(argv) {
  const [subcommand, runDir, unitId, checkId, ...rest] = argv
  const opts = { subcommand, runDir, unitId, checkId }
  for (let i = 0; i < rest.length; i += 1) {
    const arg = rest[i]
    if (arg === '--status') opts.status = rest[i += 1]
    else if (arg === '--kind') opts.kind = rest[i += 1]
    else if (arg === '--check-kind') opts.checkKind = rest[i += 1]
    else if (arg === '--attempt') opts.attempt = Number(rest[i += 1])
    else if (arg === '--generation') opts.generation = Number(rest[i += 1])
    else if (arg === '--evidence') opts.evidence = JSON.parse(rest[i += 1])
  }
  return opts
}

const USAGE = 'Usage: markCheckCli.mjs mark-check <runDir> <unitId> <checkId> --status <status> [--kind object|scenario] [--check-kind setup|value] [--attempt N] [--generation N] [--evidence <json>]'

const opts = parseMarkCheckArgs(process.argv.slice(2))
if (opts.subcommand !== 'mark-check' || !opts.runDir || !opts.unitId || !opts.checkId || !opts.status) {
  console.error(USAGE)
  process.exit(1)
}

try {
  const outcome = await commitCheck({
    runDir: opts.runDir,
    kind: opts.kind ?? 'scenario',
    unitId: opts.unitId,
    checkId: opts.checkId,
    status: opts.status,
    checkKind: opts.checkKind ?? 'value',
    attempt: opts.attempt ?? 1,
    generation: opts.generation ?? 1,
    evidence: opts.evidence ?? null,
  })
  console.log(`[mark-check] committed ${opts.checkId} (${opts.status}) for ${opts.unitId}; unit_blocked=${outcome.unit_blocked}`)
} catch (err) {
  console.error(err.message)
  process.exit(err.code === 'EVIDENCE_REQUIRED' ? 3 : err.code === 'STALE_GENERATION' ? 4 : 2)
}
