**Purpose:** Capture the failing request on the same session as the confirmed repro, then compare payloads and search local product clones.
**Related:** [../SKILL.md](../SKILL.md), [./reproduce.md](./reproduce.md), [./classify.md](./classify.md), [./jira-comment.md](./jira-comment.md), [../../playwright-cli/SKILL.md](../../playwright-cli/SKILL.md)

Stay on the session from [reproduce.md](./reproduce.md). Pin `-s="${PLAYWRIGHT_CLI_SESSION:-cda-BCFR-5960}"` on every `playwright-cli` call. Hook **before** the failing click — a hook after the click misses the request.

## 1. Hook, then click, then dump

`playwright-cli run-code` listeners persist on the page object. Store captures on `page.__cdaCaptures`. Do not stack listeners: skip install when `page.__cdaHooked` is set (or `page.off` the prior handler before `page.on`). Node `require('fs')` is unavailable in run-code — do not write files from inside the snippet. Dump with a second run-code that **returns** the array; write JSON from the shell.

Cap stored `body` / `postData` at 200_000 chars in the hook. When `resp.text()` fails, record `bodyError` — do not silent-`null` the body with no signal.

```bash
SESSION="${PLAYWRIGHT_CLI_SESSION:-cda-BCFR-5960}"
KEY=BCFR-5960
NET=output/customer-defect-analysis/$KEY/analysis/network

# Install the hook BEFORE the failing click.
playwright-cli -s="$SESSION" --raw run-code 'async page => {
  if (page.__cdaHooked) return "already-hooked";
  page.__cdaHooked = true;
  page.__cdaCaptures = [];
  const interesting = /\/api\/dossiers\/|\/api\/documents\/|\/servlet\/taskProc|manipulations/;
  const cap = (value) => {
    if (value == null) return value;
    const text = String(value);
    return text.length > 200000 ? text.slice(0, 200000) : text;
  };
  page.on("requestfinished", async (req) => {
    const url = req.url();
    if (!interesting.test(url)) return;
    const resp = await req.response();
    let body = null;
    let bodyError = null;
    try { body = cap(await resp?.text()); }
    catch (err) { bodyError = String(err && err.message || err); }
    page.__cdaCaptures.push({
      method: req.method(),
      url,
      postData: cap(req.postData()),
      status: resp ? resp.status() : null,
      body,
      bodyError,
    });
  });
  page.on("requestfailed", (req) => {
    const url = req.url();
    if (!interesting.test(url)) return;
    page.__cdaCaptures.push({
      method: req.method(),
      url,
      postData: cap(req.postData()),
      status: null,
      failure: req.failure()?.errorText ?? null,
    });
  });
  return "hooked";
}'

# Reproduce the failing action (same session).
playwright-cli -s="$SESSION" click <ref-of-failing-control>
playwright-cli -s="$SESSION" snapshot

# Wait (timeout or length check) before dump. Parse twice if --raw wraps the array as a JSON string.
playwright-cli -s="$SESSION" --raw run-code 'async page => {
  const started = Date.now();
  while ((page.__cdaCaptures || []).length === 0 && Date.now() - started < 15000) {
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return page.__cdaCaptures || [];
}' > "$NET/captures.raw.json"

python3 - "$NET/captures.raw.json" "$NET/captures.json" <<'PY'
import json, os, re, sys
raw_path, out_path = sys.argv[1], sys.argv[2]
raw = open(raw_path).read()
data = json.loads(raw)
if isinstance(data, str):
    data = json.loads(data)
if not data:
    sys.stderr.write(
        "__cdaCaptures is empty after wait; stop. "
        "Do not write a fake empty success file as no traffic.\n"
    )
    sys.exit(1)
sensitive = re.compile(r"authorization|cookie|password|token|secret", re.I)

def redact(obj):
    if isinstance(obj, dict):
        return {
            key: ("[REDACTED]" if sensitive.search(str(key)) else redact(value))
            for key, value in obj.items()
        }
    if isinstance(obj, list):
        return [redact(item) for item in obj]
    return obj

json.dump(redact(data), open(out_path, "w"), indent=2)
os.remove(raw_path)
PY
```

If `__cdaCaptures` is empty after the wait, **stop**. Do not write `captures.json` as a fake empty success file (“no traffic”). After a successful redacted write, `os.remove` `captures.raw.json` — do not leave unsanitized raw on disk.

`--raw` on password fills stays mandatory (see [reproduce.md](./reproduce.md)). The dump redacts keys matching `Authorization` / cookie / password / token / secret (case-insensitive) to `[REDACTED]` **before** writing `captures.json`. No tokens or passwords in capture files.

## 2. Match these URLs

Keep rows whose URL contains any of:

- `/api/dossiers/`
- `/api/documents/`
- `/servlet/taskProc`
- `manipulations`

Drop Library chrome, fonts, and telemetry. The failing action is usually one of those four, not a static asset.

## 3. Compare last healthy vs failing action

Pair the last healthy payload with the request that accompanies the failure. Diff method, URL, query, POST fields, and parsed JSON body.

Example shape (BCDA-11170 — an example, not a requirement):

| When | Request |
|---|---|
| Pause (healthy) | `GET .../instances/{mid}?excludeData=true` |
| Resume (failing) | `POST /servlet/taskProc` `taskId=mojoRWManipulation` `act=rebuildDocument` `excludeData=false` |

Extract filter and unit names from `defn.layouts[].units` in the document/dossier definition. A substring hit in `datasets` is not enough — the unit that actually ran may be a different name than the dataset id.

Write the delta into `analysis/root-cause.md`: which field changed, which unit/filter is missing or stale, and which request carried it.

## 4. Then search local product clones

After the request delta is written, search sibling checkouts under `Documents/Repository` (for example `web-dossier`) for the action name and for Filter Panel. If `rg` or the clone is missing, say so — do not hide that as empty hits.

```bash
REPO="$HOME/Documents/Repository"
paths=()
[ -d "$REPO/web-dossier" ] && paths+=("$REPO/web-dossier")
[ -d "$REPO/web" ] && paths+=("$REPO/web")
if ! command -v rg >/dev/null 2>&1; then
  echo "rg is missing; say so in analysis/root-cause.md — do not treat as empty hits."
elif [ "${#paths[@]}" -eq 0 ]; then
  echo "clone missing under $REPO; say so in analysis/root-cause.md — do not treat as empty hits."
else
  rg -n -S 'rebuildDocument|mojoRWManipulation|Filter Panel' "${paths[@]}" | head
fi
```

Record matching paths in `analysis/code-notes.md`. If no clone is present, say so in `analysis/root-cause.md` and continue the RCA from the captured requests — name the gap; do not block inspect on a missing checkout.

## 5. Build and discriminate hypotheses

Record 3–5 falsifiable hypotheses when the evidence permits, including viable
product-code, upgrade/migration, environment/configuration, and unsupported-capability
alternatives. Before setting `causalStatus: established`, require the same discriminating
test to link an evidence-backed supported hypothesis to at least one evidence-backed
falsified alternative. A demonstrated guard or exception without
the downstream persistence/output behavior is `proximal-mechanism`.

Trace the mechanism in order:

1. user/data trigger;
2. guard or business-logic decision;
3. state mutation or request payload;
4. persistence and the output consumer on reopen/rerun.

Record missing links rather than filling them with an inference.

## 6. Discover and classify candidate changes

Search candidate PRs for a suspected or proven regression, and when history can explain
a demonstrated mechanism. Discovery does not make a PR causal.

Follow [skills/jira-cli/references/strategyagile.md](../../jira-cli/references/strategyagile.md):

1. Read **Jira Integration** comments on the ticket (bot PR URLs).
2. Then `gh search prs "<ISSUE-KEY>"`. Keep titles matching `^ISSUE-KEY[;:]`.
3. If `analysis/code-notes.md` names a source file in GitHub (for example mojojs `AgDataInterface.getNewHeader`), use blame/history to discover candidates.
4. Inspect each candidate's parent diff, merge date, deployed lineage, and actual changed
   line. Compare them with the equivalent good/first-bad window.

Assign each candidate one role from `introducing`, `exposing-enabling`,
`guard-enforcement`, `incomplete-fix`, `repair`, `related`, or `unproven`. A ticket link,
comment, blame result, nearby guard, or later repair PR is not introducing evidence.

Call it an introducing PR only when temporal, deployment, parent-diff, end-to-end mechanism, and
counterfactual/differential gates all pass. Otherwise write the actual role and gaps.
Do not block inspect on an empty search.

If `gh` or Jira exits non-zero, auth fails, or comments could not be read, record that the
hunt failed. Do not describe a failed search as an empty search.

## 7. Write the causal ledger and readable projection

Write `analysis/causation.json` with:

- `schemaVersion: 1`, `scopeDomain`, `changeStatus`, and `causalStatus`;
- `expectedContractEvidence` with authoritative contract references whenever
  `scopeDomain` is `product-code`;
- `environmentEvidence` when `scopeDomain` is `environment-config`, together with the
  classification input `customerOnly: true`;
- `migrationEvidence` when `scopeDomain` is `upgrade-migration`;
- `unsupportedCapabilityEvidence` when `scopeDomain` is `unsupported-capability`;
- for `product-code`, at least one `observedFacts` item with a substantive statement
  and evidence;
- arrays `observedFacts`, `inferences`, `unknowns`, `hypotheses`,
  `discriminatingTests`, `mechanismChain`, and `candidateChanges`;
- `equivalenceMatrix` for `proven-regression`, including exact good/bad build,
  deployment, outcome, evidence, and booleans for equivalent action,
  object/data shape, flags/settings, and success criterion;
- proof fields on an introducing candidate: URL, merge date, first-bad-window result,
  parent diff, deployment, mechanism, propagation, and counterfactual evidence.

Use the validator's literal field names. Evidence values are non-empty arrays of captured
artifact paths—not commands, unsupported prose, or uncaptured ticket references. Every proof-bearing
evidence array must contain run-root-relative paths to captured local artifacts. A URL
may accompany a local capture in the same evidence array, but a remote URL alone does
not pass publish preflight. The publish boundary strips `:line` and `#anchor`, reads each
file, and rejects missing or empty files, traversal, symlinks escaping the run root, and
evidence paths that point back to `analysis/causation.json` or the findings file. Every
`*Evidence` array entry must be a string evidence locator; malformed or non-string entries
are rejected rather than filtered. Good-build and bad-build evidence must be distinct, as
must the supported-hypothesis and falsified-hypothesis evidence. Placeholder proof
values and variants such as `unknown.`, `unproven`, `TBD pending confirmation`,
`TBC`, `TBA`, `pending`, `TODO`, `not known`, `not determined`, `unavailable`,
`missing`, `no evidence`, `not available`, `N/A`, `?`, or `-` do not satisfy any gate.
Expected-contract evidence must contain a locator such as a URL or repository/artifact
path with a file extension, anchor, or line locator; self-attestation such as
`reporter says supported` is not evidence.
Hypothesis IDs must also be substantive and unique; an established cause must compare
distinct supported and falsified hypotheses. IDs and discriminating references must
exactly match lowercase `[a-z][a-z0-9]*(?:-[a-z0-9]+)*`; whitespace, uppercase,
punctuation, and Unicode-hyphen variants are rejected:

```json
{
  "schemaVersion": 1,
  "scopeDomain": "product-code",
  "changeStatus": "no-regression-evidence",
  "causalStatus": "proximal-mechanism",
  "expectedContractEvidence": ["requirements/supported-behavior.md"],
  "observedFacts": [{ "id": "fact-1", "statement": "...", "evidence": ["inhouse/repro.png"] }],
  "inferences": [],
  "unknowns": ["Which equivalent prior-good build can establish the comparison?"],
  "hypotheses": [{ "id": "hyp-1", "statement": "...", "status": "viable", "evidence": ["src/file.ts:10"] }],
  "discriminatingTests": [],
  "mechanismChain": [
    { "stage": "trigger", "statement": "...", "evidence": ["inhouse/repro.png"] },
    { "stage": "guard-business-logic", "statement": "...", "evidence": ["src/file.ts:10"] },
    { "stage": "persistence-output-consumer", "statement": "The persisted output differs after reopen.", "evidence": ["analysis/code-notes.md"] }
  ],
  "candidateChanges": [{ "url": "https://github.example/pr/123", "role": "guard-enforcement", "evidence": ["analysis/git-blame-guard.txt"] }]
}
```

Hypothesis status is one of `viable`, `supported`, `falsified`, or `unresolved`.
Candidate URLs must be real HTTP(S) URLs. An introducing candidate's `mergeDate` must be
a real calendar date in strict `YYYY-MM-DD` form. Every rendered statement, identifier,
stage, outcome, and gap is single-line and cannot inject headings or control characters;
each unknown is phrased as an unresolved question (for example, starting with Whether,
Which, What, How, or If, or ending in `?`).

Every resolved scope domain requires at least one observed fact with locator evidence.
Observed facts describe observations only; causal, regression, and introducing-change
claims belong in labeled hypotheses or mechanism stages. `proximal-mechanism` requires
evidenced `trigger` and `guard-business-logic` stages.

For role `introducing`, replace generic `evidence` with `mergeDate`,
`withinFirstBadWindow: true`, non-empty `firstBadWindowEvidence`, `parentDiffEvidence`, `deployedEvidence`,
`mechanismEvidence`, `propagationEvidence`, and `counterfactualEvidence` arrays. Only use
that role with `changeStatus: proven-regression`, `causalStatus: established`, and a
complete `equivalenceMatrix`.

Then write `analysis/root-cause.md` as a readable projection of the same ledger. Separate
facts, inferences, unknowns, falsified alternatives, and next discriminating check. Build
the complete Jira **Classification and causal evidence** section only with the exported
`renderCausalEvidenceSection` function and insert it unchanged. Do not write causal,
regression, or change-attribution conclusions in any other Jira section. Publish validates
the JSON ledger, exact generated section, and every captured evidence artifact. These
mechanical checks establish structure, existence, and readability—not semantic truth;
final approval must inspect the generated evidence mapping and the source artifacts.

## 8. Secrets

- Password fills: `playwright-cli -s="${PLAYWRIGHT_CLI_SESSION:-cda-BCFR-5960}" fill ... --raw` (same rule as reproduce).
- Capture files: no tokens, no passwords, no `JIRA_API_TOKEN`. Redact keys matching authorization / cookie / password / token / secret to `[REDACTED]` before the file lands under `analysis/network/`. Delete `captures.raw.json` after that write.
