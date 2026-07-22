#!/usr/bin/env node
// Thin CLI shim around atomicUnitCommit.commitCheck (coverage-contract v2, Task 6) —
// same shape as reconcileCli.mjs's shim around progressReconciler.reconcileProgress.
// Gives the atomic mark-check commit boundary a real process boundary for the Step-6
// subprocess smoke test, self-contained here rather than wired through runStage.mjs
// (Task 6 does not modify runStage.mjs).
//
//   node markCheckCli.mjs mark-check <runDir> <unitId> <checkId> --status <status>
//     [--kind object|scenario] [--check-kind setup|value] [--attempt N] [--generation N]
//     --evidence '<json-or-prose>'
//
// --evidence is REQUIRED for the terminal statuses (pass|fail|blocked): an evidence-less
// terminal status is rejected up front rather than deep inside commitCheck, so the contract
// is machine-checked rather than prose-advisory in the Stage-6 task template. The value may
// be a JSON object/array or plain prose.
//
// Exit codes: 0 ok; 1 argv usage error; 3 EVIDENCE_REQUIRED; 4 STALE_GENERATION; 2 other.

import { commitCheck } from '../unit-commit/atomicUnitCommit.mjs'
import { TERMINAL_CHECK_STATUSES, hasSufficientEvidence } from '../coverage-contract/checkJournal.mjs'

// Evidence is structured JSON only when it parses to an object/array; anything else is the
// prose the executor meant. hasSufficientEvidence accepts a non-blank string but rejects
// every non-string scalar, so JSON-parsing a bare observed value (`2640094`, `0`) would
// discard the very observation the verdict rests on — and a formatting slip must degrade to
// prose, never throw and take the verdict with it. `{}`/`[]` still parse, so structurally
// empty evidence stays rejected downstream.
function parseEvidence(raw) {
  if (raw === undefined) return undefined
  try {
    const parsed = JSON.parse(raw)
    return parsed !== null && typeof parsed === 'object' ? parsed : raw
  } catch {
    return raw
  }
}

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
    else if (arg === '--evidence') opts.evidence = parseEvidence(rest[i += 1])
  }
  return opts
}

const USAGE = "Usage: markCheckCli.mjs mark-check <runDir> <unitId> <checkId> --status <status> [--kind object|scenario] [--check-kind setup|value] [--attempt N] [--generation N] --evidence '<json-or-prose>'"

const opts = parseMarkCheckArgs(process.argv.slice(2))
if (opts.subcommand !== 'mark-check' || !opts.runDir || !opts.unitId || !opts.checkId || !opts.status) {
  console.error(USAGE)
  process.exit(1)
}

// Fail at the boundary, naming the flag, rather than letting this reach commitCheck and
// surface as an internal appendCheckEvent message. Exit 3 (EVIDENCE_REQUIRED) is preserved:
// it is the documented code for this condition, and reusing the argv-usage exit 1 would
// conflate "you forgot a flag" with "your evidence was empty".
if (TERMINAL_CHECK_STATUSES.includes(opts.status) && !hasSufficientEvidence(opts.evidence)) {
  const supplied = opts.evidence === undefined ? 'none was supplied' : `got ${JSON.stringify(opts.evidence)}`
  console.error(
    `markCheckCli: --status ${opts.status} is terminal and requires non-empty --evidence (${supplied}); the transition is NOT recorded without it.\n` +
      `  e.g. --evidence '{"observed":"<what you saw>","cells":["<value>","<value>"]}'\n` +
      `Run this command UNPIPED — piping hides this exit code and the verdict is lost silently.`,
  )
  process.exit(3)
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
