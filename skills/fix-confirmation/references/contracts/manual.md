# Manual supplied FC boundary v1

`runFixConfirmation(input, {store, source?, executor, clock?, evidenceReader?})` is exported from
`scripts/lib/domains/confirmation/workflow.mjs`. It returns `q4-workflow/v1` with
exitCode, work/attempt/revision identities, lifecycle, verdict, review, save,
target/scope, evidence gaps/limitations, effort/usage, next owner/due time, nextAction and historyAvailable. Save failure includes a
`q4-workflow-evidence/v1` pending-import export. Recovery import is a later slice.

Input requires apiVersion `q4-workflow/v1`, sourceKey, actor, permitted true,
checks array. Supply symptom, expectedBehavior, scope and target `{artifact,
environment, configuration}` with nonempty string identities for confirmation. Missing proof stays inconclusive.
Each check requires unique id, purpose `original-symptom` or `regression`, boolean
required/applicable, oracle and applicabilitySource. Optional workId, taskKind,
jiraKey, relatedIdentities, trackedFixes, goalLinks, sourceKind and materialConflicts
remain source-bound fields. A changed target/scope uses an explicit resume change to create related work;
replay of an identical source-bound request appends nothing.

The executor receives `(check, {workId, attemptId, target, scope})` and returns
status pass/fail/blocked/not-run/inconclusive, observed behavior, target, evidence
and limitations. Each evidence reference contains sanitized true, content (UTF-8
sanitized text), sha256 and exact target. Accessible bytes, digest and target are
verified before they can establish proof. Blocked needs `{known:true, reason,
source}` in blocker. AbortError saves interrupted lifecycle and outstanding checks.
Optional eventTime is source-supplied; clock recording time never invents history.

Optional source is `{read(input): Promise<{receipt,materialConflicts?}>}`. Receipt
requires sourceId, status and coverage; retain principal/scope/asOf/extractedAt,
presence/omissions/authority where supplied. Status is complete/partial/denied/
unavailable/failed/not-read/not-applicable. Failed reads never supply all-clear.
The default supplied receipt is partial and bounds facts to the input snapshot.

`createEvidenceStore({fixtureRoot? ,mainRoot?, env?,cwd?,fault?})` from
`lib/q4-workflow/evidence/store.mjs` exposes async `read(id,{revision?})` and
`append({schema?,id,kind,expectedRevision,sourceKey,payload,actor,recordedAt})`.
Append returns immutable envelope/snapshot, full history and verified receipt.
Read validates history integrity and returns that envelope/history plus receipt.
Expected revision is null at intake. A failed save export retains the intended revision envelope, source key, actor, recording instant, snapshot and last readable checkpoint receipt. Source keys bind identical request content;
changed payload conflicts. Revisions bind predecessor, source, actor, offset time,
snapshot digest and envelope digest. Prior readable state survives injected
beforeCommit/readback failure. Filesystem locking rejects concurrent writer access.

The CLI bundle is `{input, observations:{"check-id":{...observation}}}`. It uses a
supplied-observation executor and does not drive a browser. Omitted observation
is not-run; missing adapter is exit 2. `--fixture-root /absolute/temp` stores scratch records under its `records/` subtree and explicitly
injects a scratch repository. Production defaults resolve primary output only.

## Saved-work continuation

Use the same public operation/CLI with a minimal input:

```json
{
  "apiVersion": "q4-workflow/v1",
  "actor": "operator",
  "permitted": true,
  "sourceKey": "supplied:attempt-2",
  "resume": {
    "workId": "work-stable-id",
    "revisionId": "revision-exact-saved-id",
    "digest": "sha256-of-saved-snapshot"
  }
}
```

The revision and digest come from `store.read(workId)` or the returned card's
`revisionId` and `snapshotDigest`. Resume loads saved bytes and rereads the injected
source before saving a new linked attempt and executing outstanding checks. Use a
new sourceKey for a new attempt. An exact source/request replay creates no attempt
or revision, including incomplete replay (exit 3). Reusing a sourceKey with changed
request bytes conflicts. Stale revision/digest, concurrent changes or writer
contention return exit 3 with `reconciliation.required`, expected/current revision
and current snapshot digest; reread/reconcile before continuing.

Optional `changes` contains only target, scope, symptom, expectedBehavior, checks,
executionFingerprint or evidenceFingerprint. Changes to target (including
environment/configuration), agreed scope, symptom/oracle or checks create a
deterministic related work identity and execute all its checks afresh. The original
work/history stays intact. Related work retains its Jira grouping and a link to
the exact original revision. Other resume fields are effort, usage and sourceAsOf;
place scope/target changes inside changes. Runtime history cannot be supplied as
intake or resume fields.

Carry-forward requires a previously passed check, matching exact
target/environment/configuration/scope/check/oracle and nonempty known execution
and evidence fingerprint strings supplied at intake (or via changes). Omitted or
unknown fingerprints permit no reuse. An execution/evidence fingerprint change
keeps the work identity but reexecutes affected checks. Retained sanitized UTF-8
evidence must remain accessible, match SHA-256 and exact target; flags alone are
insufficient. Optional `evidenceReader(evidence, {workId,checkId})` rereads a detached
reference and returns current UTF-8 content or null; denial/read failure/hash
change prevents reuse. By default the retained snapshot content is the available
byte source. External/browser evidence adapters remain separate slices.

Each checkpoint retains `attempts` with distinct IDs, lineage, observations,
lifecycle/verdict, source receipts and raw effort/usage. A resumed running
checkpoint becomes an interrupted predecessor with unknown crash event time.
Unknown resources on a new attempt stay unknown; earlier known resources and
negative/rejected/interrupted history remain. Current observations may reference
a carried earlier attempt without becoming a second execution or work. Compact
cards expose outstanding/completed checks, attemptCount, resumedFrom, related
identities, snapshotDigest and latest sourceReceipt. No aggregate benefit or
resource totals are inferred here.

Failed saves expose pending-import exports and the last verified checkpoint with
explicit outstanding checks. If an injected post-commit fault occurs, matching
identity/revision/digest readback can identify the already durable checkpoint; the
workflow still returns exit 3 for the fault. An actual process crash can preserve
only bytes committed before it; unsaved execution cannot become invented proof.
A fresh process resumes from the durable checkpoint and repeats the uncertain
check. Recovery import is a later slice.
