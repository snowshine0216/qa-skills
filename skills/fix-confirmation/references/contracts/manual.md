# Manual supplied FC boundary v1

`runFixConfirmation(input, {store, source?, executor, clock?})` is exported from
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
remain source-bound fields. A changed target/scope must use a new related work and
source key; replay of the same input uses the saved original revision.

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
