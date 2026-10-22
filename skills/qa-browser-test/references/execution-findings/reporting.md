# Standalone execution accounts

Read this contract before writing final-report case details, re-verification dossiers,
or any detailed reproduction/resume manifest emitted for this run. Use the shared durable
execution findings supplied by report dispatch or `reverification_data.json`, including
recovered/resolved history. Keep re-verification dossiers restricted to failed/blocked cases;
other findings remain accessible through the general findings section and index links.

## Case account

Write the account so the reader can execute it without another artifact or shared contract:

- State the exact observed URL with secret components explicitly redacted, actual observed username
  and role, environment, project and build. Configured accounts are not observed accounts.
  Use the credential source reference (`pass_env` or an authorized environment-file reference),
  never its value. If an old input exposes a credential, redact it in the report projection.
- Give full report, filter, folder and object names inline. IDs, fixture aliases, observation
  labels and acceptance codes are optional metadata, never replacements for these names.
- Repeat complete prerequisites and current object/browser state for this case, including a
  blocker or exclusion linked to a shared issue. Explain its original disposition and reason.
- Use one action per numbered step with exact observed UI labels, menu paths, options and values.
  Separate actual attempted actions from intended unattempted steps. Authored plan steps and
  neutral markers do not prove execution or success; state their source and unknown execution.
- State expected and actual results inline beside the procedure. Include reset/cleanup and the
  exact next action. Qualify reproduction status, trial counts, controls, uncertainty and limits
  using same-case observations. Missing facts remain explicitly unknown/unavailable with a reason.
- Supporting Evidence links are optional proof. Opening them must not be necessary to understand
  or perform the recipe. Concise index rows describe the problem with full identifying names;
  index tables cannot substitute for a detailed account. Detailed accounts are exempt from global
  brevity/aggregation rules; retain substantive case prose and the complete recipe.
- Label artifact-only reconstruction; give source path/hash, observation time and reconstruction
  time separately. Preserve unknown runtime facts and historical result/frozen-artifact bytes.

## Completion

Copy applicable run-relative record links and the index link into final and re-verification
outputs. Preserve recovered issue visibility without changing scenario status or coverage credit.
For each failed/blocked dossier, use its applicable findings and repeat necessary context inline.
If fields conflict, preserve attribution to each observation/context/attempt; do not splice old
steps or evidence into a new recipe. Do not fabricate missing narrative or infer execution counts
from passed-step totals. A truthful partial account remains partial and does not pause execution.

Automated readiness detects missing fields and known shorthand only. The independent closed-book
review verifies exact names/UI labels, executable prerequisites, intended versus actual actions,
counts and limitations using the account and ordinary authorized application access. It does not
need Supporting Evidence links. Deterministic contract tests are not semantic or live-browser proof.
