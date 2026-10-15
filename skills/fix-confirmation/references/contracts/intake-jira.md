# Manual Jira-prefilled FC intake v1

The additive public operation is `runJiraFixConfirmation(request, dependencies)`
from `scripts/lib/domains/intake/workflow.mjs`. Existing confirmation, recovery,
review, store, Jira and environment APIs remain authoritative and unchanged.

`request` contains `input`, optional `snapshots`, `safety`, `jira`, and `continue`.
`input` uses the existing `q4-workflow/v1` start contract: permitted true,
sourceKey, actor, Jira key and checks array. Runtime fields/revisions and unknown
input keys are rejected before prefill. Core input validation and shared unsafe
content rejection run before persistence. Missing checks use an empty array;
an explicitly unknown check oracle may be `{state:"unknown",reason:"..."}`.
Malformed checks remain contract errors. Check IDs, required/applicable flags,
and applicability source follow the existing FC contract.

Supplied snapshots require permitted true, sanitized true, a receipt and facts.
Facts name field, value, authority and temporal `current` or `historical`.
Supported fields: symptom, expectedBehavior, scope, checks, target, targetLinks,
assignment and qualification. Historical facts require actual eventAt with
offset; current fields never populate history. Contained historical facts do
not establish complete historical qualification or mature customer comparison.
Unknown historical qualification remains a typed unknown, never zero.
Source-supplied unknown/not-applicable/null fact values remain retained candidates;
they do not prefill a known FC field or conflict with an independently known value.
Missing required symptom/oracle/target facts therefore save paused intake/questions.

Receipts retain sourceId, resource, kind, principal reference, permittedScope,
version, source asOf, extraction instant, coverage and omissions. Status is
complete, partial, denied, unavailable, failed, not-read or not-applicable.
Complete distinguishes successful-with-results and successfully-empty through
presence. Not-applicable requires applicability source/reason and no facts.
Failed/denied/unavailable/not-read receipts cannot carry purported read facts.
Retained facts have a deterministic SHA-256 digest; absent facts have an explicit
absence reason. Receipt version/asOf may be explicitly unknown. Source-read
status never supplies a behavioral verdict, all-clear, customer recovery or ACL
enforcement claim.

Explicit input is another source candidate. Different current values are retained
as conflicts; neither read order nor an input override resolves them. Material
conflicts pause and prevent execution/confirmation. Resolve sources explicitly
in a new sourced correction; previous revisions remain immutable.

Safe execution requires a selected Library route with verified access, principal
equal to input.actor, source reference and exact target binding. Its shape is
`safety.route = {surface:"Library",access:"verified",principal,source,target}`.
Authorized action scope is `{state:"known",value,source,target}`. Target includes
artifact, environment and configuration. Symptom, expected behavior, agreed
scope, required original-symptom check, and all check oracles/applicability sources
must be supported nonempty strings. A denied Library route cannot select another
surface. Supplied safety facts are fixture/operator evidence, not independent
proof of live access or authority.

Missing material prerequisites save a stable `fc-intake` aggregate with input,
questions, competing candidates, current/history facts, receipts, safety and
sanitized snapshots. Public result has paused lifecycle, null verdict, intakeId,
revisionId, snapshotDigest and verified save readback. Intake is distinct from
executed work/attempt/completed FC counts. Once safe, the operation saves intake
then composes actual runFixConfirmation; `jiraIntake` and `intakeReference` retain
the source fields in its saved intake and closeout, and the wrapper returns full
sourceReceipts alongside the FC card. Every outcome is pending exact-revision
review. Partial source history may support contained safe prospective checks; it
does not establish a mature comparison or customer resolution.

Continue a paused intake with complete explicit input/source snapshots and
`continue:{intakeId,revisionId,digest}` from saved readback, using a new sourceKey.
Jira/work identity must match. Stale references and changed replay bytes conflict.
Exact supplied request/source replay creates no revision; source bytes obtained
through the adapter are included in replay identity. A newly extracted source
receipt is new content and needs a new sourceKey/correction. All earlier source
snapshots remain in history. Executed-work continuation/review uses the existing
FC operations; this wrapper is an intake operation.

Failed atomic intake saves return the existing same-contract pending-import
export with actual input/questions/sources and a visible unsaved receipt. Shared
explicit recovery import/reconciliation owns later recovery. A pre-append read
failure returns a sanitized failure; no verified predecessor is invented.

## Bounded Jira facade

`createJiraReadAdapter({request?,config?,clock?})` exposes only `read(query)`.
It composes lib/jira/client.mjs jiraRequest, getAllIssueComments and
getAllIssueChangelog. Default getJiraConfig comes from shared lib/env.mjs; config
values stay ephemeral. Inject only synthetic config/transport in software tests.

Query contains issueKey, resources, permitted, principal, permittedScope, version,
asOf and fieldBindings. Resources are issue/comments/history/links, only for the
input Jira issue. Field bindings contain a supported field, explicit safe path
segments and authority. No prose mining or arbitrary response fields are retained.
History bindings apply to individual changelog events and keep their created time.
Raw source response bodies, credentials and error messages are not persisted.
Omitted unsafe/credential-valued/missing mapped fields produce partial coverage.

Only GET to the exact issue, remotelink, and bounded comment/changelog pagination
routes can reach the owning transport. Caller URLs, write methods/resources,
encoded/traversing issue IDs and unsupported field bindings are refused before
config loading. No generic request/write client is exposed. Unpermitted reads are
not-read without loading config. Later-page failure retains prior contained facts
as partial, with the failed/denied/unavailable coverage visible. Supplied snapshots
operate entirely offline with no adapter/config/network invocation.

## Manual supplied-source CLI

`node skills/fix-confirmation/scripts/intake.mjs --input /absolute/bundle.json`
accepts `{request,observations?}`. It never constructs a live Jira adapter or
drives a browser. Optional supplied observations compose the existing FC executor
contract. Missing executor on a safely executable request is exit 2. Paused
intake can save without an executor. `--fixture-root /absolute/temp` explicitly
injects scratch records beneath temp/records; production resolution remains the
shared primary-root store boundary. Exit 0 is workflow success, not confirmation.
Do not put credentials or restricted raw content in any input bundle.

This software boundary establishes no actual credential/history/customer mapping,
Library principal readiness, operational activation, send, Jira mutation, release,
cohort maturity, general benefit or calendar/staffing readiness. O01 and the
parent's independent qualification/review/browser/runtime gates remain open.
