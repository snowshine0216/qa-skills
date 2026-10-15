# Controlled Library FC boundary v1

Invoke `bin/qa-skills run fix-confirmation library --input /absolute/bundle.json
--capture-root /absolute/captures` and optionally `--fixture-root /absolute/scratch`.
The explicit first `library` argument selects this route lazily. Existing supplied
observation invocation keeps its arguments, dependency boundary and output framing.

The public JavaScript boundary is `runLibraryConfirmation(bundle, {store, root,
clock?, openBrowser?})` in `scripts/lib/domains/library/workflow.mjs`. `root` is an
explicit isolated capture root. `openBrowser` is a browser I/O boundary for tests;
positive evidence requires a real browser, not a replaced executor.

Bundle contains `input` under the existing FC contract and `library` with adapter
`Library`, mode `controlled-fixture`, exact loopback HTTP URL, data and viewport.
Only `http://127.0.0.1:<port>/` and synthetic `North`/`South` region data are
supported. No external Library/customer route, SSO, credentials or other surface
is supported by this slice. Library authority must explicitly name permission,
`verified-fixture` readiness, source, exact target `{artifact,environment,
configuration}`, origin, dataSet `synthetic-regions/v1`, the exact data, ordered
checkIds and actions. Fixture authority establishes only controlled test authority.

Checks are `repro` / `submit-prompt` / original-symptom, `regression-1` /
`filter-results` / regression, `regression-2` / `reset-results` / regression.
All three are required and applicable with sourced applicability. Expected oracles
are `Prompt accepted: <prompt>`, `Rows: <filter>`, `Rows: North, South`. Inputs
include original symptom, expected behavior and agreed scope. The supported
viewports are desktop 1440x900 and mobile 390x844. Unknown/inherited names are
rejected through explicit Map membership. Input objects are cloned.

The pre-action validator checks target/configuration, oracle, data, action and
check authority before browser opening. The driver then reads actual fixture
metadata/origin and checks build/environment/configuration/dataSet before each
safe action. Context requests are constrained to the controlled origin with
service workers blocked. Only fixture prompt/filter/reset controls are operated.
A target mismatch records blocked actual-target observations without acting.

Each executed check retains actual observed text, expected oracle/purpose/check
and result identity, actual target, event time, PNG and sanitized text manifest.
The manifest has source event, capture time, work/attempt/check identity, viewport,
actual status/text/target and PNG relative path/SHA-256/size/dimensions. Both files
use exclusive creation beneath a no-symlink capture root; no prior attempt is
overwritten. FC verifies the retained manifest content SHA and target. Resume's
capture reader reopens manifest and PNG, verifying bytes, hash and dimensions;
missing/tampered evidence prevents carry-forward. This does not claim downstream
team access enforcement or actual principal entitlement.

FC owns intake/checkpoints, verdicts, CAS/reconciliation, attempts/resources and
automatic pending closeout. Relevant real fail plus blocked remains failed.
Interrupted browser saves lifecycle interrupted, null verdict and outstanding
checks. A crashed process can retain only committed checkpoints; fresh invocation
through T03 marks its predecessor interrupted and repeats uncertain work. Resume
uses saved revision/digest with a new source key, plus scoped Library binding.
Material program changes (including action data/oracles/origin/viewport) bind into
checks and create related work; target changes also create related work. Compatible
passes carry only after actual retained-byte readback. Missing authority disables
all carry-forward and saves blocked current observations. All prior attempts,
unknown resources and immutable revisions remain.

Exit 0 is workflow execution under its actual verdict, not customer confirmation.
Exit 1 is invalid contract/usage. Missing SDK/Chromium saves blocked input and
returns dependency exit 2. Interrupted execution/persistence/reconciliation follows
existing exit 3 recovery/export semantics; no fallback surface is launched.

Fixture positives are explicitly synthetic and pending review. They demonstrate
browser plumbing only, without actual customer fix confirmation, source/principal
readiness, customer recovery, measured benefit or release/Jira/send authority.
Durable captures belong under the primary repository output/playwright tree;
other durable proof belongs under its owning primary workflow run. Temporary test
roots are explicitly injected. The focused T07 stage has no full-gate/commit/ready
credit until later exclusive qualification and independent integrated reviews.
