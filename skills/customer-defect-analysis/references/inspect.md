**Purpose:** Capture the failing request on the same session as the confirmed repro, then compare payloads and search local product clones.
**Related:** [../SKILL.md](../SKILL.md), [./reproduce.md](./reproduce.md), [./classify.md](./classify.md), [./jira-comment.md](./jira-comment.md), [../../playwright-cli/SKILL.md](../../playwright-cli/SKILL.md)

Stay on the session from [reproduce.md](./reproduce.md). Pin `-s="${PLAYWRIGHT_CLI_SESSION:-cda-BCFR-5960}"` on every `playwright-cli` call. Hook **before** the failing click — a hook after the click misses the request.

## 0. Capture Library and iServer versions

After login/repro on this same session, fetch `/MicroStrategyLibrary/api/status` (same-origin) first. Persist the JSON at `analysis/library-status.json`. Copy `webVersion` → `libraryVersion` and `iServerVersion` → `iServerVersion` into `analysis/deployment-lineage.json` with source `api-status`. Do not use the Account menu as the only first attempt.

If either version is missing, open Account `[data-feature-id="navbar-account"]` and capture the Version footer as `libraryVersion` with source `account-menu`. Persist iServer from status when present. If iServer is still missing, set status `unresolved` and write `nextLookup` asking to fetch the iServer version. Do not invent versions.

## 1. Hook, replay, correlate, then dump

`playwright-cli run-code` listeners persist on the page object. Store captures on `page.__cdaCaptures` and console events on `page.__cdaConsole`. Do not stack listeners: skip install when `page.__cdaHooked` is set (or `page.off` the prior handler before `page.on`). Node `require('fs')` is unavailable in run-code — do not write files from inside the snippet. Dump with a second run-code that **returns** the array; write JSON from the shell.

Cap stored `body` / `postData` at 200_000 chars in the hook. When `resp.text()` fails, record `bodyError` — do not silent-`null` the body with no signal.

Bind `actionId` when the browser request starts (not when it finishes). After the replay, wait for action-specific network quiet using a bounded debounce interval before setting `completedAt`; retain only rows within that completed action window.

```bash
SESSION="${PLAYWRIGHT_CLI_SESSION:-cda-BCFR-5960}"
KEY=BCFR-5960
NET=output/customer-defect-analysis/$KEY/analysis/network
CONSOLE=output/customer-defect-analysis/$KEY/analysis/console
ACTION=output/customer-defect-analysis/$KEY/analysis/runtime-action.json
RUNTIME=output/customer-defect-analysis/$KEY/analysis/runtime-evidence.json
mkdir -p "$NET" "$CONSOLE"
TEMP_CAPTURE_DIR="$(mktemp -d "${TMPDIR:-/tmp}/cda-capture.XXXXXX")"
chmod 700 "$TEMP_CAPTURE_DIR"
umask 077
HOOK_RAW="$TEMP_CAPTURE_DIR/hooks.raw.json"
CAPTURE_RAW="$TEMP_CAPTURE_DIR/capture.raw.json"
trap 'rm -rf "$TEMP_CAPTURE_DIR"' EXIT HUP INT TERM

# Install both hooks BEFORE the replayed failing click. Record an action marker and timestamps.
playwright-cli -s="$SESSION" --raw run-code 'async page => {
  if (page.__cdaHooked) {
    page.__cdaCaptures = [];
    page.__cdaConsole = [];
    page.__cdaRequestActions = new WeakMap();
    page.__cdaLastActionNetworkAt = 0;
    page.__cdaActionInFlight = 0;
    delete page.__cdaAction;
    page.__cdaHooksInstalledAt ??= Date.now();
    return { hooked: false, hooksInstalledAt: page.__cdaHooksInstalledAt };
  }
  page.__cdaHooked = true;
  page.__cdaHooksInstalledAt = Date.now();
  page.__cdaCaptures = [];
  page.__cdaConsole = [];
  page.__cdaRequestActions = new WeakMap();
  page.__cdaLastActionNetworkAt = 0;
  page.__cdaActionInFlight = 0;
  const interesting = /\/api\/dossiers\/|\/api\/documents\/|\/servlet\/taskProc|manipulations/;
  const cap = (value) => {
    if (value == null) return value;
    const text = String(value);
    return text.length > 200000 ? text.slice(0, 200000) : text;
  };
  page.on("request", (req) => {
    if (!interesting.test(req.url())) return;
    page.__cdaRequestActions.set(req, { actionId: page.__cdaAction?.id ?? null, startedAt: Date.now() });
    if (page.__cdaAction?.id) page.__cdaActionInFlight += 1;
  });
  page.on("requestfinished", async (req) => {
    const url = req.url();
    if (!interesting.test(url)) return;
    const bound = page.__cdaRequestActions.get(req);
    if (!bound || bound.actionId !== page.__cdaAction?.id) return;
    try {
      const resp = await req.response();
      if (!resp) {
        page.__cdaCaptures.push({ actionId: bound.actionId, timestamp: Date.now(), method: req.method(), url,
          postData: cap(req.postData()), status: null, body: null, bodyError: "response was unavailable",
          failure: "response was unavailable" });
        return;
      }
      let body = null;
      let bodyError = null;
      try { body = cap(await resp?.text()); }
      catch (err) { bodyError = String(err && err.message || err); }
      page.__cdaCaptures.push({ actionId: bound.actionId, timestamp: Date.now(), method: req.method(), url,
        postData: cap(req.postData()), status: resp ? resp.status() : null, body, bodyError });
    } catch (err) {
      page.__cdaCaptures.push({ actionId: bound.actionId, timestamp: Date.now(), method: req.method(), url,
        postData: cap(req.postData()), status: null, body: null, bodyError: null,
        failure: `response capture failed: ${String(err && err.message || err)}` });
    } finally {
      page.__cdaActionInFlight -= 1;
      page.__cdaLastActionNetworkAt = Date.now();
    }
  });
  page.on("requestfailed", (req) => {
    const url = req.url();
    if (!interesting.test(url)) return;
    const bound = page.__cdaRequestActions.get(req);
    if (!bound || bound.actionId !== page.__cdaAction?.id) return;
    try {
      page.__cdaCaptures.push({ actionId: bound.actionId, timestamp: Date.now(), method: req.method(), url,
        postData: cap(req.postData()), status: null, failure: req.failure()?.errorText ?? null });
    } finally {
      page.__cdaActionInFlight -= 1;
      page.__cdaLastActionNetworkAt = Date.now();
    }
  });
  page.on("console", (msg) => {
    if (!["error", "warning"].includes(msg.type())) return;
    page.__cdaConsole.push({
      actionId: page.__cdaAction?.id ?? null,
      timestamp: Date.now(), level: msg.type(), message: cap(msg.text()),
      source: msg.location(), stack: null,
      stackAvailability: "ConsoleMessage exposes source location but not a stack trace",
    });
  });
  return { hooked: true, hooksInstalledAt: page.__cdaHooksInstalledAt };
}' > "$HOOK_RAW"

# Create the action marker, then replay the same failing action (same session).
playwright-cli -s="$SESSION" --raw run-code 'async page => {
  const startedAt = Date.now();
  page.__cdaAction = { id: `cda-${startedAt}`, startedAt, completedAt: null };
  return page.__cdaAction;
}' > "$TEMP_CAPTURE_DIR/action.raw.json"
playwright-cli -s="$SESSION" click <ref-of-failing-control>
playwright-cli -s="$SESSION" snapshot

# Wait (timeout or length check) before dump. Parse twice if --raw wraps the array as a JSON string.
playwright-cli -s="$SESSION" --raw run-code 'async page => {
  const started = Date.now();
  while ((((page.__cdaCaptures || []).length === 0 || (page.__cdaConsole || []).length === 0)
    || page.__cdaActionInFlight !== 0 || Date.now() - (page.__cdaLastActionNetworkAt || 0) < 750) && Date.now() - started < 15000) {
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  const quietFor = Date.now() - (page.__cdaLastActionNetworkAt || 0);
  const settled = (page.__cdaCaptures || []).length > 0 && (page.__cdaConsole || []).length > 0
    && page.__cdaActionInFlight === 0 && quietFor >= 750;
  const timedOut = !settled;
  if (settled) page.__cdaAction.completedAt = Date.now();
  const actionId = page.__cdaAction.id;
  return { settled, timedOut, inFlight: page.__cdaActionInFlight, quietFor, action: page.__cdaAction,
    network: (page.__cdaCaptures || []).filter((row) => row.actionId === actionId),
    consoleEvents: (page.__cdaConsole || []).filter((row) => row.actionId === actionId) };
}' > "$CAPTURE_RAW"
chmod 600 "$HOOK_RAW" "$CAPTURE_RAW" "$TEMP_CAPTURE_DIR/action.raw.json"

python3 - "$CAPTURE_RAW" "$HOOK_RAW" "$NET/captures.json" "$CONSOLE/events.json" "$ACTION" "$RUNTIME" <<'PY'
import json, os, re, sys, unicodedata
from urllib.parse import unquote_plus
capture_raw, hooks_raw, net_out, console_out, action_out, runtime_out = sys.argv[1:]

def load(path):
    value = json.loads(open(path).read())
    return json.loads(value) if isinstance(value, str) else value

capture, hooks = load(capture_raw), load(hooks_raw)
network, console, action = capture["network"], capture["consoleEvents"], capture["action"]
if not capture.get("settled") or capture.get("timedOut") or capture.get("inFlight") != 0 or capture.get("quietFor", 0) < 750:
    sys.stderr.write("Action capture did not settle before timeout; stop.\n")
    sys.exit(1)
if not network or not console or not action.get("completedAt"):
    sys.stderr.write(
        "A correlated network or console stream is empty; stop.\n"
    )
    sys.exit(1)
if not all(row.get("actionId") == action["id"] and action["startedAt"] <= row.get("timestamp", -1) <= action["completedAt"] for row in network + console):
    sys.stderr.write("Network and console evidence must correlate to the action marker; stop.\n")
    sys.exit(1)
sensitive = re.compile(r"authorization|auth|cookie|token|password|pass|pwd|secret|credential|session[-_]?id|api[-_]?key", re.I)
bearer = re.compile(r"\bBearer\s+(?!\[REDACTED\])[^,;\"']+", re.I)
userinfo = re.compile(r"[a-z][a-z0-9+.-]*://[^/\s@]*:[^@\s]*@", re.I)
SENSITIVE_PAYLOAD = "<REDACTED: sensitive payload>"
DETECTION_LIMIT = 200000

def redact(obj):
    if isinstance(obj, dict):
        return {
            key: ("[REDACTED]" if sensitive_key(key) else redact(value))
            for key, value in obj.items()
        }
    if isinstance(obj, list):
        return [redact(item) for item in obj]
    if isinstance(obj, str):
        return redact_string(obj)
    return obj

def structured_json(value):
    if not value.lstrip().startswith(("{", "[")):
        return "not-json", None
    try:
        parsed = json.loads(value)
        return ("parsed", parsed) if isinstance(parsed, (dict, list)) else ("malformed", None)
    except (TypeError, json.JSONDecodeError):
        return "malformed", None

def sensitive_key(key):
    normalized = re.sub(r"[^a-z0-9]", "", unicodedata.normalize("NFKC", str(key)).lower())
    return bool(sensitive.search(normalized))

def detection_view(value):
    if len(value) > DETECTION_LIMIT:
        return None
    percent_decoded = unquote_plus(value)
    unicode_decoded = re.sub(r"\\u([0-9a-f]{4})", lambda match: chr(int(match.group(1), 16)), percent_decoded, flags=re.I)
    return unicodedata.normalize("NFKC", unicode_decoded)

def has_sensitive_assignment(value):
    normalized = detection_view(value)
    return normalized is None or bool(sensitive.search(normalized) and re.search(r"[=:]", normalized))

def has_raw_bearer(value):
    normalized = detection_view(value)
    return normalized is None or bool(bearer.search(normalized))

def has_url_userinfo(value):
    normalized = detection_view(value)
    return normalized is None or bool(userinfo.search(value) or userinfo.search(normalized))

def redact_string(value):
    state, structured = structured_json(value)
    if state == "parsed":
        return json.dumps(redact(structured), separators=(",", ":"))
    if state == "malformed" or has_sensitive_assignment(value) or has_raw_bearer(value) or has_url_userinfo(value):
        return SENSITIVE_PAYLOAD
    return value

def unsafe(obj):
    if isinstance(obj, dict):
        for key, value in obj.items():
            if sensitive_key(key):
                if value not in ("[REDACTED]", "Bearer [REDACTED]"):
                    return True
                continue
            if unsafe(value):
                return True
        return False
    if isinstance(obj, list):
        return any(unsafe(item) for item in obj)
    if not isinstance(obj, str):
        return False
    state, structured = structured_json(obj)
    if state == "parsed":
        return unsafe(structured)
    if state == "malformed":
        return True
    if obj == SENSITIVE_PAYLOAD:
        return False
    return has_sensitive_assignment(obj) or has_raw_bearer(obj) or has_url_userinfo(obj)

safe_network, safe_console = redact(network), redact(console)
for out_path, data in ((net_out, safe_network), (console_out, safe_console)):
    if unsafe(data):
        sys.stderr.write("Redaction could not prove the durable capture safe; stop.\n")
        sys.exit(1)
    with open(out_path, "w") as output:
        json.dump(data, output, indent=2)
with open(action_out, "w") as output:
    json.dump(action, output, indent=2)
with open(runtime_out, "w") as output:
    json.dump({"valid": True, "hooksInstalledAt": hooks["hooksInstalledAt"], "action": action,
               "network": safe_network, "consoleEvents": safe_console,
               "networkArtifact": "analysis/network/captures.json", "consoleArtifact": "analysis/console/events.json"}, output, indent=2)
PY
```

Write an explicit `analysis/runtime-action.json` marker immediately before replay and correlate each retained network and console row to its action ID and start/end timestamps. Persist redacted network output under `analysis/network/` and redacted console output under `analysis/console/`; cap messages, request bodies, and response bodies at 200,000 characters. Do not proceed when either stream is empty, late, uncorrelated, or contains an unredacted sensitive value.

If either stream is empty after settlement, **stop**. Do not write a fake success file. Raw protocol output exists only in the private `mktemp` directory (mode `0700`, files mode `0600`) and the shell `trap` removes it on success, failure, interruption, or signal—before any unsanitized capture can reach the run tree.

`--raw` on password fills stays mandatory (see [reproduce.md](./reproduce.md)). The durable write redacts sensitive object keys and sensitive JSON, form, query, and Bearer string values before writing either stream, then fails closed if its post-redaction scan still finds one. No tokens or passwords in capture files.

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

After the request delta is written, resolve the source repository using [source-resolution.md](./source-resolution.md), then search the resolved clone for the failing action, metric format, and live raw value. If `rg` or the clone is missing, say so — do not hide that as empty hits.

```bash
CLONE="<resolved-clone-path>"
if ! command -v rg >/dev/null 2>&1; then
  echo "rg is missing; say so in analysis/root-cause.md — do not treat as empty hits."
elif [ ! -d "$CLONE" ]; then
  echo "clone missing; say so in analysis/root-cause.md — do not treat as empty hits."
else
  rg -n -S "$FAILING_ACTION|$METRIC_FORMAT|$LIVE_RAW_VALUE" "$CLONE" | head
fi
```

Record matching paths in `analysis/code-notes.md` and capture a snippet under `analysis/` (not a live Git path). Persist `analysis/smoking-gun.json` as `located` or `unresolved`. If no clone is present, say so in `analysis/root-cause.md` and continue the RCA from the captured requests — name the gap; do not block inspect on a missing checkout.

## 5. Classify the runtime layer before RCA

Record `failureLayer` independently from causal scope: `frontend-client`, `backend-server`, `cross-layer`, or `unresolved`. A console exception alone does not establish a frontend defect, and an HTTP 4xx/5xx alone does not establish a backend defect.

- `frontend-client` requires evidence that the server contract was satisfied plus a client rendering/state/logic failure and a discriminating control.
- `backend-server` requires supported-contract violation in server processing/response plus a discriminating control.
- `cross-layer` requires demonstrated, load-bearing client and server interaction plus a discriminating control.
- Use `unresolved` whenever the captures do not distinguish these alternatives.

Include the result in `analysis/causation.json` as `failureLayer`; it neither changes nor relaxes `scopeDomain`, `changeStatus`, or `causalStatus` proof gates.

## 6. Run diagnosis-only RCA

After—and only after—a confirmed successful in-house reproduction and valid correlated runtime evidence, follow the `diagnosing-bugs` skill in diagnosis-only mode: create a tight signal, separate facts/contract/inferences/unknowns, rank competing hypotheses, run a discriminating check, trace the mechanism, and report calibrated causal status. Do not patch source, create a branch, or open a PR.

## 7. Build and discriminate hypotheses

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

## 8. Discover and classify candidate changes

Search candidate PRs for a suspected or proven regression, and when history can explain
a demonstrated mechanism. Discovery does not make a PR causal.

Follow [skills/jira-cli/references/strategyagile.md](../../jira-cli/references/strategyagile.md):

1. Read **Jira Integration** comments on the ticket (bot PR URLs).
2. Then `gh search prs "<ISSUE-KEY>"`. Keep titles matching `^ISSUE-KEY[;:]`.
3. If that search is empty and `analysis/smoking-gun.json` is `located`, run `git log -S` / blame on the captured path in the resolved clone. Persist the command, exit code, and commit list under `analysis/candidate-hunt/`, and record the hunt in `analysis/candidate-hunt.json`.
4. If `gh` or Jira exits non-zero, auth fails, or comments could not be read, record `status: hunt-failed` with a stderr locator. Never describe a failed search as an empty search.

Inspect each surviving candidate's parent diff, merge date, deployed lineage, and actual changed
line. Compare them with the equivalent good/first-bad window.

Assign each candidate one role from `introducing`, `exposing-enabling`,
`guard-enforcement`, `incomplete-fix`, `repair`, `related`, or `unproven`. A ticket link,
comment, blame result, nearby guard, or later repair PR is not introducing evidence.

Call it an introducing PR only when temporal, deployment, parent-diff, end-to-end mechanism, and
counterfactual/differential gates all pass. Otherwise write the actual role and gaps.
Do not block inspect on an empty search. Persist the recorded hunt even when both ticket-key
search and file blame are empty.

## 9. Write the causal ledger and readable projection

Write `analysis/causation.json` with:

- `schemaVersion: 2`, `scopeDomain`, `changeStatus`, `causalStatus`, and explicit `failureLayer`;
- `failureLayerEvidence` with runtime locators and, for a resolved layer, discriminating and layer-specific locators;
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
- `equivalenceMatrix` for `proven-regression`, including
  `comparedTo: "customer-complaint-contract"`, exact good/bad build,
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

An established cause also requires at least one linked discriminating test with explicit
`controls`. Use `method: "controlled-comparison"` for an intervention that changes exactly
one evidenced variable while holding evidenced constants and relevant initial state fixed.
Use `method: "observational-trace"` when a correlated runtime trace excludes an alternative
without claiming an intervention; leave `changedVariables` empty and capture the trace in
`traceEvidence`. Both methods require a substantive `rationale`, at least one relevant
evidenced `initialState` row, and no `unresolvedConfounders`. Names and dimensions use the
same lowercase hyphenated grammar as hypothesis IDs.

```json
{
  "id": "test-1",
  "hypothesisIds": ["prompt-state", "server-setting"],
  "outcome": "Changing only the prompt answer changes the emitted request and output.",
  "evidence": ["tests/prompt-comparison.md"],
  "controls": {
    "method": "controlled-comparison",
    "changedVariables": [{
      "name": "prompt-answer",
      "baseline": "All elements",
      "comparison": "Single element",
      "evidence": ["tests/prompt-comparison.md"]
    }],
    "heldConstants": [{
      "name": "execution-history",
      "value": "Fresh report with no prior execution",
      "evidence": ["tests/history-control.md"]
    }],
    "initialState": [{
      "dimension": "cache-state",
      "applicability": "relevant",
      "baseline": "Empty",
      "comparison": "Empty",
      "evidence": ["tests/cache-control.md"]
    }],
    "unresolvedConfounders": [],
    "rationale": "The matched comparison distinguishes prompt propagation from server settings.",
    "traceEvidence": []
  }
}
```

For `initialState`, a relevant row needs baseline, comparison, and evidence. A
`not-applicable` row needs a substantive reason. A controlled comparison must keep every
relevant dimension matched unless that dimension is the one deliberate changed variable;
it also cannot name a variable as both changed and held constant. An observational trace
may record different before/after state and may have no held constants, but it must include
an evidenced input or runtime state plus `traceEvidence` explaining the correlated path.
Incomplete, well-typed controls may remain on `unproven`, `unresolved`, or
`proximal-mechanism` records and render as proof gaps. Malformed supplied controls are
rejected at every status. Do not upgrade an old strong claim by backfilling assumed
controls: add real evidence or deliberately reassess `causalStatus`.

```json
{
  "schemaVersion": 2,
  "scopeDomain": "product-code",
  "changeStatus": "no-regression-evidence",
  "causalStatus": "proximal-mechanism",
  "failureLayer": "unresolved",
  "failureLayerEvidence": {
    "runtimeEvidence": [],
    "discriminatingEvidence": [],
    "clientFailureEvidence": [],
    "serverFailureEvidence": [],
    "crossLayerEvidence": []
  },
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
complete `equivalenceMatrix` compared to the customer-complaint contract.

Then write `analysis/root-cause.md` as a readable projection of the same ledger. Separate
facts, inferences, unknowns, falsified alternatives, and next discriminating check. Build
that projection with the exported `renderCausalEvidenceSection` function. Do not insert
that generated dump into the Jira comment; the legacy comment's **Regression assessment** is a
short axes projection of `analysis/causation.json`. Investigation result must state
whether the defect is a proven regression, a suspected regression, or not a proven
regression. Publish validates the JSON ledger, draft headings, legacy axes projection, and every
captured evidence artifact. These mechanical checks establish structure, existence, and
readability—not semantic truth; final approval must inspect the generated evidence mapping
and the source artifacts.

When a later repair or duplicate fix exists, reconcile it against the earlier diagnosis
without treating file proximity as causal proof. Record the earlier claim and the repair's
actual changed behavior in hypotheses and candidate roles, keep unsupported variants in
`unknowns`, and run a matched control or evidenced trace that distinguishes compensation
from correction of the original cause. A repair at another layer can compensate for a
supported cause; a repair aligned with the symptom does not by itself validate the earlier
explanation or broaden the verified scenario.

## 8. Secrets

- Password fills: `playwright-cli -s="${PLAYWRIGHT_CLI_SESSION:-cda-BCFR-5960}" fill ... --raw` (same rule as reproduce).
- Capture files: no tokens, no passwords, no `JIRA_API_TOKEN`. Redact authorization / cookie / password / token / secret keys plus JSON, form, query, and Bearer values before a network or console file lands on disk; fail closed when the safety scan cannot prove that redaction. Delete both raw stream files after durable writes.

For new compact comments, follow [jira-comment.md](jira-comment.md): keep axes and evidence inventories in sidecars, explain supported findings, actions and limits concisely, and retain every causal proof gate.
