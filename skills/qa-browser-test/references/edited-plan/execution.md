# Edited-plan execution

Use this explicit mode when an operator authorizes the H3 sections in a hand-edited
`test_progress/shards/*.md` file as the browser execution source for an existing run.
It is intentionally separate from the frozen coverage-contract path.

## Existing run or fresh authorized pilot

Use a run directory under the primary checkout's `output/qa-browser-test/<feature>/runs/<run>/`.
An authorized run must already contain the operator-approved H3 source at
`test_progress/shards/<name>.md`. A fresh pilot needs `run.json` with its `run_id`
and a safe `pw_session_name` (or pass `--session`), plus `context/playwright.config.json`
for the named browser's opening configuration. Prepare accepts an existing run directly;
it does not initialize or approve a normal pipeline, migrate canonical artifacts, authenticate
an account, provision fixtures or start a browser. Existing frozen artifacts may remain
present and are preserved. Use authorized scratch objects and the existing session owner.

Before dispatch, initialize one Strategy Test run through `skills/strategy-test/SKILL.md`
and store its actual absolute directory in `run.json.strategy_test_run_dir`. The executor's
knowledge-capture preflight uses that active store. Its fallback path is
`<runDir>/strategy-test/edited-plan`; that path alone does not create an active store.
Ensure the browser session and authorized application access are available. Credentials
are a source path only; observe the actual URL, username and role in the browser.

## Prepare one request

```bash
bash skills/qa-browser-test/scripts/run.sh edited-plan \
  /absolute/path/to/run \
  --shard library-01.md \
  --session qa-BCIN-152-w1 \
  --session-owner-dir /absolute/path/to/coordinator-checkout \
  --credentials-file /absolute/path/to/gitignored.env
```

Add `--scenario <exact-id>` for a one-unit pilot. Without it, the command selects
the next runnable unit in authored order. It emits one `SPAWN_MANIFEST:` request
for `qa-scenario-executor`. Forward `dispatch.args.task` unchanged.

The credential file is referenced by path and must define `QA_LANE_1_USER` and
`QA_LANE_1_PASS`. Values are never copied into the manifest. The prepared attempt identity
is stable across repeated prepare calls until its result is committed. A changed
unit body receives a fresh attempt path; an unchanged terminal result is retained.
While a request is active, a different scenario, source body, session, credential
source, or session owner is refused rather than stranding that attempt. Removed
unit IDs retain tombstoned attempt history so reintroducing changed prose cannot
reuse an old result path.
This fence is run-wide: another shard cannot prepare work until the active request
is committed. Failed preparation validates and writes its manifest before publishing
an active ledger entry, so correcting a missing session can be retried normally.

## Findings and interrupted execution

Read [immediate capture and record content](../execution-findings/capture.md) for the
single shared payload, redaction, history and bounded persistence contract. The prepared
task contains its runnable capture command and attempt-private payload path. It pins
`mode: edited_plan`, `source_revision`, `source_shard` and attempt; keep these metadata
coordinates when adding observations. Only cite evidence under the current
`scenarios/<id>/edited-plan/shards/<shard>/attempts/<n>/` path. A changed shard or source
cannot borrow a prior recipe, result or evidence. A partial record with unavailable facts
is valid immediately; its presence grants no verification credit.

Inspect `execution-findings/index.md` and linked records before terminal commit. Capture
meaningful issues before recovery; retain the returned record identity for enrichment and
fresh observation identities for new observations. Each blocked case captures its own
complete blocker, even when it links a shared observed issue. Its result still follows the
existing authored-check validation.

If the executor stops before writing its result, run the same prepare command again.
Prepare reads and repairs findings before selecting work. It regenerates the active task
with current handoff, retained browser/object state and exact next action; shard, source,
attempt, output path, owner and session stay pinned. Optional owner/credential flags may
be omitted on this resume because the ledger retains their paths. Forward the newly read
task unchanged. Replaying a stored observation repairs its index without duplicating history.
Verify current context before using any historical observations; they do not count as a PASS.

If capture exhausts its three bounded persistence attempts, pause before the next browser
action or result. Prepare withholds re-dispatch and commit refuses terminal publication for
the paused case. Restore writable storage and retry the preserved observation successfully;
merely deleting a failure notice or repairing the directory is not a completed capture.
Then prepare again. Missing descriptive facts alone remain advisory and do not pause work.

## Deliberate exclusions before dispatch

The existing explicit `OPERATOR EXCLUDED` or `Do not execute this unit` marker remains the
exclusion authority. Put the full original reason in Notes and, where applicable, retain the
original `**Status:**` such as `manual_only`, `deferred` or `out_of_scope`. Prepare captures
these authored exclusions in the shared collection even when every unit is excluded and
no executor starts. Setup and Checks become intended, unattempted actions; observed URL
and account remain explicitly unavailable. No browser attempt or PASS is invented.
An ordinary pending unit, including one outside a one-scenario pilot selection, stays pending.
Do not use an exclusion marker for a prevented case: capture a blocker with its stopped step
and exact next action. A failed required exclusion capture prevents preparation from silently
losing its account. The existing shard tally and frozen source remain authoritative.

## Commit the result

The executor writes the generation-scoped path named by
`dispatch.args.output_file`, using this shape:

```json
{
  "scenario_id": "scenario-01--Library-Report--authoring",
  "execution_mode": "edited_plan",
  "status": "pass",
  "verification": [
    {
      "step": "The exact authored check text.",
      "expected": "The exact authored check text.",
      "observed": "What was observed in the browser.",
      "status": "pass",
      "evidence": ["Concrete observed value"],
      "screenshots": ["scenarios/<id>/edited-plan/shards/library-01/attempts/1/screenshots/001-proof.png"]
    }
  ]
}
```

There must be one verification row for every authored check, in order. Each row
needs nonempty observed verification and evidence. Overall status is derived with
`fail > blocked > pass`; partial passing lists are rejected.
No-check units cannot pass. Every cited screenshot must exist in the pinned current
attempt after the staging copy; prose or DOM evidence can stand alone when no
screenshot is cited.

```bash
bash skills/qa-browser-test/scripts/run.sh edited-plan-commit \
  /absolute/path/to/run --shard library-01.md
```

Then run `edited-plan` again to prepare the next authored unit.

## Accounting and isolation

Bookkeeping lives under `<runDir>/edited-plan/ledger.json`. Source snapshots and
spawn manifests are stored beside it; results live under
`scenarios/<id>/edited-plan/shards/<shard>/attempts/<n>/`; this keeps a result and
its screenshots distinct when the same scenario id appears in multiple edited shards.
Exclusions remain visible in the shard tally. The ledger records `execution_mode: edited_plan`, source digests, attempts,
and honest terminal results.

This mode does not modify the shard, header, frozen manifest, canonical progress
projection, review artifacts, or legacy whole-run stage completion. It does not
invent frozen check IDs or claim the frozen coverage contract passed. Concrete
Setup and Checks control execution. Conflicting title, Fixture, dependency, or
Notes metadata is recorded as an observation while Setup and Checks continue.
