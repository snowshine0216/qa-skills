---
name: fix-confirmation
disable-model-invocation: true
description: Manually verify explicitly supplied FC observations and automatically persist unreviewed exact-target evidence.
version: 0.1.0
command: bash skills/fix-confirmation/scripts/run.sh
---

# Fix confirmation

Use this manual workflow only when explicitly invoked. The initial software slice
consumes permitted supplied observations; it does not execute a live Library
session or establish real source/principal readiness.

Run `bin/qa-skills run fix-confirmation --input /absolute/bundle.json`.
The input bundle has `input` and `observations` keyed by check ID. The API and
bundle contract is documented in [references/contracts/manual.md](references/contracts/manual.md).
The public JavaScript boundary accepts injected source, executor, clock and store.

One invocation saves intake before checks, checkpoints each observation, and
saves closeout pending exact-revision human review. Present the returned card:
verdict, lifecycle, target/scope, save receipt, review state, gaps and next action.
Offer accept/correct/reject/defer of its exact revision and digest; review event
persistence belongs to the subsequent review slice. Never treat acceptance as
missing behavioral proof, Jira sign-off or release authority.

Confirmed requires original-symptom and every required applicable regression pass
with sanitized accessible SHA-256 matching exact-target evidence. Failed retains
relevant proven behavioral failures; blocked needs a known prerequisite;
inconclusive retains insufficient proof/conflicts. Interrupted is lifecycle.
All negative/pending results remain visible. Exit 0 is workflow success under the
actual verdict. Exit 1 is usage/contract error, 2 dependency missing, 3 execution or
persistence failure. Unsaved payloads remain pending import, never saved claims.

Durable data resolves the primary checkout via existing run-trace/output helpers
and lives in `output/q4-workflow-evidence/2026-q4/records/fc/`. Managed clone roots,
traversal, symlinks and unsupported schema versions are rejected. Retain sanitized
JSON-compatible bytes only; never place credentials or restricted customer raw
content in the bundle. Tests may explicitly inject an isolated temporary root
with `--fixture-root`; this is scratch proof, not operational persistence.

No live FC, source mutation, Jira change, stakeholder send, scheduling, dot
activation, observation campaign or release action is performed. Resume, review,
import and live adapters are later approved tickets consuming the public seam.
