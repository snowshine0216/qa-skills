# Spec: `wdio-jenkins-adapter` (automation-review, V1)

Status: **approved 2026-11-18**. Module of [CAPABILITY-MAP.md](CAPABILITY-MAP.md).
Depends on `review-contract` (`Case`, `JobSnapshot`, `Field`, adapter interface).

## Objective

Implement layers L0 (gather) and L1 (extract) for Jenkins views of WDIO jobs. The output is a set
of `qa-review/v1` Cases where every value is either found, with its source line, or explicitly
unresolved. It replaces the Grok bot's hand-rewritten scripts (`fetch-jenkins-afternoon.py`,
`extract-afternoon.py`, `aft1118-specs.py`, `aft1118-spectre.py`), whose patterns are reused here
as tested parsers.

## Verified environment (2026-11-18)

| Fact | Evidence |
|---|---|
| Jenkins `tec-l-1081462.labs.microstrategy.com:8080` is reachable only through the proxy `http://10.23.37.244:8888` | direct: no connection; `jenkins.mjs … jobs --view ReportEditor` succeeds with `NODE_USE_ENV_PROXY=1 HTTP_PROXY=…` |
| Spectre is `http://10.23.33.4:3000` (same proxy) | console line `Visit Spectre Server: http://10.23.33.4:3000/projects?project=WDIO_CI` |
| web-dossier clone `~/Documents/Repository/web-dossier`, branch `m2021` | `git rev-parse --abbrev-ref HEAD` = `m2021` |
| Consoles check out **two** revisions: the Jenkins config repo (`refs/remotes/origin/master`) and the test repo (`refs/remotes/origin/m2021`) | `LibraryWeb_Report_DerivedElements #23` lines 17 and 179 |
| The env line carries the product build: `--save2DB.buildNumber=11.6.1200.0104` | same console, line 349 |
| Failed Detail lists each attempt per TC (`✗ run_1`, `run_2`, `run_3`) with messages and stack frames naming the spec line and page objects | same console, lines 2452+ |
| Spec retries: `FAILED in chrome - file:///specs/….spec.js (2 retries)` | same console, line 2425 |

## Inputs: the profile

```json
{ "id": "reporteditor", "adapter": "wdio-jenkins", "timeZone": "Asia/Shanghai",
  "ci": "web_dossier_ci", "network": { "proxy": "http://10.23.37.244:8888" },
  "sources": [{ "kind": "jenkins-view", "name": "ReportEditor" }],
  "testRepo": { "path": "~/Documents/Repository/web-dossier", "branch": "m2021", "specRoot": "tests/wdio" },
  "spectre": { "baseUrl": "http://10.23.33.4:3000" } }
```

## Behavior

### L0 Gather (I/O through `io` only)

1. **Snapshot.** A new read-only verb, `jenkins.mjs --ci <label> view-snapshot --view <name>`
   (added to the jenkins skill with its own tests), requests
   `jobs[name,url,color,buildable,lastBuild[number,url,result,timestamp,building],lastCompletedBuild[number,url,result,timestamp]]`.
   `snapshotFromJenkins(json, tz)` (pure) maps each job to a `JobSnapshot`:
   - `building` lastBuild → `state: 'running'`, `assessedBuild = lastCompletedBuild`,
     `olderCompleted: true`;
   - color `notbuilt`/`disabled` without a completed build → `not-built`/`disabled`,
     `notAssessedReason` set;
   - result `FAILURE`/`UNSTABLE` on the assessed build → `failed`/`unstable`;
   - `ABORTED` → `aborted` (reviewed like a failure, since the console may show why).
2. **Consoles.** For each failed, unstable or aborted assessed build:
   `jenkins.mjs console --job <j> --build <n>`, saved to `evidence/_consoles/<job>_<n>.txt`
   (size cap 20 MB; over the cap = the head and the tail 5 MB, with a truncation marker). A console
   that can't be read makes a job-level `NOT ASSESSED` case.
   *Clarified at Checkpoint C:* a redacted copy (`evidence/_consoles/<job>_<n>.redacted.txt`, with every
   secret known for that job removed, quoted values included) is written next to it. Cases and judge
   inputs reference only the redacted copy; the raw console stays for re-extraction and resume.
3. **MultiJob children.** A MultiJob console's `Build <child> #<n> completed: FAILURE` lines add the
   child builds to the gather list, once each, recorded with `parent`. `Failed to trigger build` is
   an ENV signal on the parent.
4. **Spec sources.** For each failing spec + test-repo commit:
   `git -C <testRepo> cat-file -t <sha>`. If the commit is missing, run
   `git fetch origin <branch> --depth 200` once per run, then `git show <sha>:<specRoot>/<spec>`.
   Helpers come from (a) the page-object paths in the case's stack frames and (b) the spec's
   relative `import` statements, followed to depth 2 and only under `specRoot`. Saved to
   `evidence/_spec/<sha8>/<path>`. Never `checkout`, never a write to the clone except `fetch`.
5. **Spectre.** For each `Screenshot "<name>" doesn't match the baseline. Visit <url> for details`:
   fetch the run page once per run id through the proxy. Inside `<tr id="test_<id>">`, take the
   first three distinct `/media/` hrefs as baseline, test and diff, and download them to
   `evidence/<caseSlug>/spectre/{baseline,test,diff}.<ext>`. Downloads are capped at 15 MB each,
   must have a PNG/JPEG signature, and are never executed. If fewer than three are found, the case
   has an unresolved `spectre` evidence entry with the reason.
   *Clarified in F1i (2026-11-21):* Spectre keeps only the newest runs of a suite (10 seen live for
   `reset` and `library-main-page`), so a run page can be gone a few hours later. Seen live: run
   `afternoon:2026-11-20` (01:24Z) read `reset` runs 11484 / 11487 / 11489; run `afternoon:2026-11-20-2`
   (02:37Z, the same builds ColorThemeDark #79 and ColorThemeRed #74) got HTTP 404 for all of them, because
   more than ten newer `reset` runs (up to 11504) had been made in between. Nothing in the gather caches or skips by build or date:
   every run fetches its own pages. A failed GET keeps its HTTP status, and a 404 page gives the reason
   `Spectre run <id> is gone (HTTP 404): Spectre keeps only the newest runs of a suite, so its images can
   no longer be fetched` (run.json warning and the card's shots). The report also lists every case with
   missing images in a "Spectre images" notice under the title.
   Reuse (coordinator decision, the F0 saved-console pattern): when a Spectre GET fails (the page or an
   image, 404 or any other failure), the shot is looked up by its Spectre URL (run id + test id) in the
   `gathered.json` (`raws[].spectre[]`) of this profile's earlier runs within 30 days, newest first. A shot
   recorded there with its page and all three images (path + sha256) is copied to this run's own paths,
   but only when every file still matches its sha256 (else nothing is written); the JPEG copies are
   made again. The record (and run.json `gather.spectre`) names the run: `savedFrom: <runId>`. Run
   folders that cannot be listed or read never fail the run. A case whose shots were all recovered has
   no notice; a case with some still missing keeps it, with "<n> reused from <runId>". The judge input
   carries the gap as the optional `imagesMissing` (SPEC-judgment).

### L1 Extract (pure: `extract(raw, context) → Case[]`)

Console parsers, one module each, each with sanitized real fixtures:

| Parser | Pattern (from real consoles) | Produces |
|---|---|---|
| `failedSpecs` | `FAILED in chrome - file:///specs/<path>.spec.js (<n> retries)` | spec path, spec retries |
| `failedSpecFiles` | `Failed Spec Files:` block → `<spec>(<k> failed)` + `- <TC>` lines; `Failed test cases:` comma list | TC ids per spec (full ids; shorthand expanded) |
| `failedDetail` | `[<TC>] <title>:` → `✗ run_<n>` → `- Failed:<msg>` + `at …(file:///…/<path>:<line>:<col>)` | title, attempts with messages, stack frames (spec line, page objects) |
| `envLine` | `npm run regression-CI -- …`: `--baseUrl=`, `--params.credentials.username=` / `password=`, `webServerUsername=` / `webServerPassword=`, `--branch=`, `--save2DB.buildNumber=` | baseUrl, CI user/password (secret), web-server user, branch, product build |
| `checkout` | `Checking out Revision <sha> (refs/remotes/origin/<branch>)`; the test repo is the revision whose branch equals `--branch` | test repo commit |
| `versions` | `--save2DB.buildNumber`, then `LIBRARY_VERSION` / `ISERVER_VERSION` / version lines | Library and iServer versions (unresolved if absent) |
| `spectreLinks` | the Spectre sentence above | screenshot name, run id, test id per TC |
| `multijob` | `Build <x> #<n> completed: <RESULT>`, `Failed to trigger build` | children, trigger failures |

**Signals** (`signals.mjs`, the `errTypes` list of the Grok script, made precise):
`invalid-selector` (`is not a valid selector`), `element-not-found` (`Can't call <fn> on element`,
`element wasn't found`, `still not displayed|existing|clickable|enabled`), `stale-element`,
`error-dialog` (`Unexpected error dialog(ue)?`), `api-5xx` (a DiagTrace line with status 5xx; a bare
`500` does not count), `screenshot-mismatch`, `assertion-data` (`expected … instead we have`,
`should contain exactly`), `type-error`, `timeout`, `network` (`ECONNREFUSED|ENOTFOUND|ETIMEDOUT` on
the case's own lines, whatever the host, except package registries; real consoles name an IP:port or
no host, clarified 2026-11-18), `trigger-failed`, `npm-install-failed`, `worker-crash`,
`multijob-parent`. Each signal records its console line.
**Retry consistency** is a signal too: `consistent` (every attempt has the same normalized first
message), `flaky` (an attempt passed, or the messages differ), or `single` (one attempt).

**Resolution from spec sources** (`resolve/*.mjs`, pure over the saved files):
- **Account:** the spec's login call (`loginPage.login(<user>, <password>)`, `login(<constants>.x)`)
  is followed to its constant (`reportConstants.xxxUser`) and its value. If unresolved, the CI user
  is shown as the CI user, never as the spec user.
- **Project / object:** constant objects shaped `{ id|objectId: '<32 hex>', projectId, name }`
  referenced by the TC's `it(...)` block, or a direct `openDossier/openReport/editReport(<…>)`
  argument. The project name comes from a `project.name`/`projectName` field or a known project
  table in the test repo's constants. If not found: `unresolved('need <constant expression>')`.
- **Open URL:** `derived(baseUrl + 'app/' + projectGuid + '/' + objectGuid + suffix)`, where
  `suffix` is `/edit` or the create path when the spec's call is an edit or create helper.
- **Actions / expected:** the `it(...)` block's statement sequence, as page-object method names with
  literal arguments, plus the `expect`/`since` lines. The judge turns these into human steps. The
  adapter only extracts.

`judgeContext(case)`: excerpt, the attempt table, signals, the `it` block (≤ 200 lines), helper
method bodies named in stack frames (≤ 60 lines each, ≤ 5), resolved fields, unresolved list,
screenshot paths.

## Project structure

```
skills/automation-review/scripts/lib/adapters/wdio-jenkins/
  index.mjs          adapter object (assertAdapter-checked)
  snapshot.mjs       snapshotFromJenkins                                     (pure)
  gather.mjs         consoles, children, spec sources, Spectre               (I/O via io)
  parse/failedSpecs.mjs  failedSpecFiles.mjs  failedDetail.mjs  envLine.mjs  checkout.mjs
        versions.mjs  spectreLinks.mjs  multijob.mjs                         (pure)
  signals.mjs        signals + retry consistency                             (pure)
  resolve/account.mjs  objects.mjs  openUrl.mjs  actions.mjs  imports.mjs    (pure)
  extract.mjs        compose parsers → Case[]                                (pure)
  judgeContext.mjs                                                           (pure)
skills/automation-review/scripts/lib/io/
  jenkinsIo.mjs (spawns jenkins.mjs)  spectreIo.mjs (proxied fetch)  gitIo.mjs (cat-file/fetch/show)
skills/jenkins/scripts/lib/view-snapshot/viewSnapshot.mjs   (+ test)   new verb
skills/automation-review/rules/wdio-jenkins.json            rule pack (rule-engine spec)
```

## Testing strategy

- **Fixtures:** sanitized excerpts of real consoles from `~/Work/qa-runs` (11-16 and 11-18
  ReportEditor, 11-18 afternoon), Spectre run-page fragments and spec files at a pinned commit.
  Passwords are replaced with `***` and accounts with role placeholders. Each parser is
  table-tested against them.
- `extract` is tested on a whole sanitized console + spec set, against an expected Case list written
  by hand (it doubles as the answer-key input).
- `gather` is an integration test with fake `io` (the system boundary), plus temp-dir file
  checks: size caps, image signature check, no `..`, nothing outside the run dir.
- `view-snapshot` follows the jenkins skill's `fakeJenkins.mjs` CLI test pattern.
- **Live dry run** (manual, recorded in the plan): `run.sh gather --profile reporteditor
  --dry-run` against the real view prints the snapshot and case count and writes nothing outside a
  temp dir.

## Boundaries

- Always: Jenkins through `jenkins.mjs` only; proxy from the profile; read-only everywhere;
  unresolved over guessed.
- Ask first: reading repos other than the profile's test repo; any Jenkins verb that isn't a GET.
- Never: curl Jenkins directly; checkout or modify the web-dossier clone; execute downloaded
  content; write real credentials into fixtures.

## Success criteria

1. On the 11-18 ReportEditor consoles, `extract` yields every TC in each `Failed test cases:` list
   (e.g. `BCIN-152_01…06, _10, _11` for DerivedElements #23), with title, three attempts and
   `consistent` retry consistency for each.
2. Every Case either resolves account, project GUID, object GUID and open URL from spec sources, or
   lists exactly which constant is missing. Zero placeholders (contract validator).
3. A running job shows `olderCompleted: true` with the completed build's number and date. A
   `notbuilt` job yields NOT ASSESSED with its reason.
4. For a Spectre-mismatch TC, the three images are on disk, verified as images, and referenced
   with sha256 values.
5. The live dry run over both profiles completes, and its distinct failed jobs equal the view's red
   and yellow job count.

## Open questions

None blocking. The project-name table (GUID → name) is read from the test repo's constants. If a
project GUID has no name there, `project.name` stays unresolved and the GUID is still shown.
