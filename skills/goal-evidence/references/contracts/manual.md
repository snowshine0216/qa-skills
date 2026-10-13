# Manual goal evidence contract v1

Public functions live in `lib/q4-workflow/goals/api.mjs`: `importGoalEvidence`,
`readGoalEvidence`, `reviewGoalEvidence`, `correctGoalEvidence`. The CLI accepts
`import`, `read`/`detail`, `review`, `correct`, and `export`, each with `--input`
pointing to a supplied JSON file. `--main-root` uses the shared authoritative output
resolver; `--evidence-root` identifies permitted retained source bytes. The explicit
`--fixture-root` option is for temporary injected test stores. No credentials or
upstream fetch is needed. The shared store owns persistence, locking, CAS, identity,
SHA-256 readback, sanitization and primary-root policy; the generic recovery and
exact-review interfaces own export/import and review history.

## Input and persistence

Import takes `{apiVersion:"q4-workflow/v1",permitted:true,append}` or an explicit
same-contract `bundle` from generic recovery. Supply exactly one. `append` has
`id`, `kind:"goal-inventory"`, `expectedRevision` (null for new records), stable
`sourceKey`, `actor`, actual zoned `recordedAt`, and `payload`. The payload uses
`domainVersion:"q4-goals/v1"`, the matching `inventoryId`, reporting `asOf`, all
eight `authorities`, `sources`, all six `goals`, and `review:{state:"pending"}`.
Imported source-review declarations never become the store's exact user review.

Exact source replay adds no revisions. Changed replay content, ambiguous duplicate
candidates, unverified lineage and stale expected revisions preserve generic recovery
receipts and require explicit reconciliation. The wrapper labels generic `conflict`
as `reconciliation-required` while retaining `recoveryStatus`. A denied/unavailable
save supplies a sanitized pending export, not durability. The same export can be
explicitly imported later; its original identities and hashes remain binding.

Read/detail takes `id`, optional exact `revision` or `cutoff`, optional v1
`apiVersion`, and optional `currentSources`. Current receipts contain source ID,
version, as-of, SHA-256 and read status. Compare all declared source identities;
missing receipts or changed metadata require reconciliation. Actual evidence-reader
byte drift also stales affected current review. Historical acceptance remains
historical. Absent current receipts mean supplied-snapshot-only, not fresh access.

Review supplies exact head/result revision, digest, `sourceKey`, `reviewer`, actual
`reviewedAt`, and `action` accept/correct/reject/defer, with reasons/revisit under the
shared review contract. Correction additionally supplies actor, actual correction
and recording times, source and reason; `changes` can replace goals, sources,
authorities or as-of. Every corrected candidate is fully validated and appends a
pending revision. Stable identity/domain versions cannot be overwritten. Read the
new saved revision before later review.

## Independently sourced populations and raw detail

Every source retains ID/kind/owner-role/scope, principal fact, version/as-of/extraction,
read status/coverage/omissions, digest, field-authority metadata and evidence refs.
Unavailable version/as-of/digest may use explicit unknown facts. Facts have known,
unknown or not-applicable state, provenance, and value or absence reason. Known
numbers/booleans are typed without coercion; observed zero remains known.

Goal IDs/names are `customer` / Customer Issue Process; `feature` / Feature Quality
Accountability; `ai` / AI Utilization and Automation; `learning` / Learning &
Capability; `release` / Quality & Release Cadence; `collaboration` / Global Collaboration.
Each population preserves independent basis, stable ID, rule/version, owner/scope,
applicability/as-of/source IDs/source review, completeness/unknown membership/omissions.
FC capture receipts cannot establish that denominator. Units preserve stable unit and
underlying work IDs, membership/applicability/artifact facts, disposition/surface,
source IDs and typed resource references. Every resource link remains visible across
goals; identities deduplicate references before projections. Conflicting kind/version/
source bindings remain explicit. Canonical resource references supply `resourceSchema:"q4-resources/v1"` and
`resourceUnit:{sourceId,id}`; the owning `identityOf` public contract binds the
`sourceId/id` identity. Optional `owningRevision` retains its exact aggregate ID,
revision and digest. Legacy opaque references remain source declarations. This
module performs no expense, effort or allocation arithmetic; owning T08 public
interfaces supply resource metadata and projections.

Records retain typed domain envelope (ID/type/version/state/as-of/source IDs/evidence/
limitations) and the entire supplied JSON `metadata` object. Customer, feature,
ai-scenario/retrieval/access/prevention, learning, ci/rca and collaboration records
preserve their own source declarations. Metadata is opaque source evidence rather
than a new evaluator schema. Scenario/source-type/source-system names used for
visibility are validated explicitly. Nested source fields are retained without
inventing event times, interpretation, outcomes or upgrades. Preserve feature
obligation/freeze/landing/TCMS/readout/postponement; learning assignment/due/waiver/
amendment/completion/overdue/application/sharing; CI initial/eventual/group/exposure/
classification/flake and inventory deltas; actual collaboration/use/feedback detail.

Every metric retains ID/name/exact definition/version/unit rule/population/source IDs,
explicit numerator/denominator/sample/declared-ratio facts, cutoff/timezone, maturity,
comparability, source review, evidence, limitations and declared claims. The importer
never computes a campaign metric. Empty denominator suppresses any ratio; unknown
units, pending/stale review, incomplete or conflicting sources suppress it. A
`source-declared` ratio after exact review is the retained declared value, with an
explicit unevaluated-formula limitation. `reviewed-source-declaration` acknowledges
those bytes; it does not independently validate upstream authority or metric truth.
Claims always remain withheld, even for a complete reviewed declaration.

## Full inherited authority

The payload retains all eight exact canonical comment URLs/version/SHA-256 refs.
`lib/q4-workflow/goals/catalog.mjs` binds the accepted canonical UTF-8 text hashes
using `hashNormalization:"utf8-trim"`. Raw source byte hashes are distinct and retained
in the authority packet. A declared `raw-bytes` reference is preserved with a conflict
rather than silently compared as trimmed text.
Any differing declared hash remains visible as an authority-version conflict, never
silently substituted. The complete referenced decisions apply, including:

- [Customer #925](https://github.com/xuyin_mstr/qa-skills/issues/925#issuecomment-6116985243)
- [Shared evidence #926](https://github.com/xuyin_mstr/qa-skills/issues/926#issuecomment-6116855315)
- [Risk #927](https://github.com/xuyin_mstr/qa-skills/issues/927#issuecomment-6117651776)
- [AI #928](https://github.com/xuyin_mstr/qa-skills/issues/928#issuecomment-6117788582)
- [Retrieval/access #929](https://github.com/xuyin_mstr/qa-skills/issues/929#issuecomment-6117938718)
- [Six goals #930](https://github.com/xuyin_mstr/qa-skills/issues/930#issuecomment-6118223827)
- [Reports #931](https://github.com/xuyin_mstr/qa-skills/issues/931#issuecomment-6118905938)
- [Closeout #933](https://github.com/xuyin_mstr/qa-skills/issues/933#issuecomment-6118524406)

Protocol entries retain authority URL, exact definition/version, full source-supplied
metadata/census, state, individually defined obligations, evidence/source refs,
findings and limitations. Documentary states are planned/executed/scorable/reviewed/
blocked/gap/adverse; they do not execute or certify the protocol. The three AI
scenarios and three knowledge types remain separately addressable even when absent.
Current-baseline/frozen-input/20-case 5/15 split/full census/mandatory quality/no
critical error/seven-day follow-up/all-actor whole effort/pricing/comparability and
median paired-percentage obligations remain the full #928 contract. The separate
30-query 6/24/8-per-type retrieval/reference-truth/Hit@5/MRR@5 protocol, wiki/Jira/
Confluence source scope and actual allowed/denied/revoked principal/path policies
remain #929. Imported ranking or source-denial data cannot certify enforcement.
Owning prevention retains sole approver, one active trial, verification/adoption/
execution/independent recurrence/exposure/maturity gates unchanged.

Adverse critical/access/quality findings retain requests for owning pause/revision
review; no operational path is activated or changed. Source import/artifact review
never produces attainment, causal/customer benefit, team use, savings, measured bills,
new campaign truth, article promotion or trial changes. Resource/principal/calendar/
staffing/source-quality/Q4 outcome facts remain unknown where not independently
supplied and reviewed. Exit 0 is successful software workflow execution only.
