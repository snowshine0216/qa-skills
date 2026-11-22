# qa-wdio-fix-jobs unattended mode for approved automation-review fixes

## Status

Accepted — 2026-11-20 (owner decisions 2026-11-20, `docs/2026-11-18-automation-review/SPEC-actions.md` Q3–Q5;
built with SPEC-actions "F5"). Amended 2026-11-21 (owner): fixes run from any session through `run.sh fix` /
`fix-resume`; session D is one trigger, not the only one (see "Amendment" at the end).

## Context

`qa-wdio-fix-jobs` fixes failing Library WDIO Jenkins jobs. It is `disable-model-invocation: true` and
human-invoked: a person names the jobs, reads the diagnosis and approves the plan at step 3 (the plan halt).
That approval is bound to the plan by digests (`authorization_digest`, `human_plan_sha256`, `reuse_digest`).
Every assertion change and every change the safety scan flags needs its own approval on top of the plan.

`automation-review` finds SCRIPT failures every review day. The owner approves a case for a fix
(`run.sh approve --for fix`, an `Approval { for: 'fix' }`) and wants that approval to be enough for an
unattended session (session D, started by `scheduled.sh`, ADR 0054) to open a **draft** PR (Q5), after a local
headless green run and with a CI rerun triggered on the fix branch (Q3), on both profiles, at most 3 per fire (Q4).

A prompt alone cannot hold that limit: an agent that misreads the plan could implement an assertion change, and a
draft PR with such a change is what the owner ruled out. The limit has to be enforced in code.

## Decision

- **The human path does not change.** The skill stays `disable-model-invocation: true`; the flag is not flipped.
  Without `--mode`, every command (`extract`, `validate`, `hook`, `scan`, `pr-body`) behaves exactly as before.
- **The agent writes, the scheduler acts** (amended after the 2026-11-20 security audit and code review). Session D's
  agent has no shell: it reads the case and writes the plan, the reuse evidence, the PR prose and the change in the
  fix worktree (its Edit rules name that worktree's `tests/wdio/specs/` and `tests/wdio/pageObjects/` and its fix
  folder only; deny rules in code cover `.env`, hand secrets, `node_modules`, `.git`, package files, wdio config and
  scripts). `scheduled.sh` runs the deterministic verbs itself: `worktree` before the session; `validate`,
  `candidate`, `local-run`, `publish` and automation-review's `fix-record` after it.
- **An explicit mode, `--mode approved-draft --case <caseId>`, and nothing else.** Every path, branch, base, repo, CI
  label and job is derived in code from the caseId (`lib/qa-review/fixContextIo.mjs`): the data root only from
  `QA_SKILLS_MAIN_ROOT` / the primary checkout; the run folder must be the data root's folder of the run; the fix run
  folder `<run>/handoff/fix/<slug>`; the worktree `<dataRoot>/output/automation-review/fix-worktrees/<profile>/<job>-<tc>`
  on `areview/<profile>/<job>-<tc>` (a key per caseKey); the repo the realpath of the profile's test repo; the base
  `origin/<profile test branch>`; the CI label from the profile and the job from the case.
  `AUTOMATION_REVIEW_SESSION_CASE` (set by the scheduler) refuses every other case. The verbs:
  - `worktree`: a fresh worktree per fix (a leftover one of the same path and branch is removed; any other folder or
    worktree there is refused, never removed); `node_modules` copied and hashed; the facts in the script-written
    `work/worktree.json` (`sourceRevision`, `.git` pointer, hash);
  - `validate`: the plan gate below and its binding to the case (case, run, the recorded `sourceRevision`), then the
    usual source, path, reuse, hook and checker validation; an undeclared or out-of-scope change stops before any of
    the worktree's own scripts run;
  - `candidate`: validate, commit, scan against the base (merge base = the recorded `sourceRevision`), refuse a
    credential in the patch, save the scan and the script-written `work/candidate.json`;
  - `local-run`: the local headless runs of the plan's TCs on the committed candidate (below);
  - `publish`: the approval check, the full gate again, then the CI parameters, push, CI rerun, draft PR.
- **The authorization limit is code.** In this mode only locator and interaction-step changes are implemented:
  - the plan may hold no `assertion_changes` entry (those are approvals only a person gives), no `delete`, no
    config change, and no declared path other than the selected specs and page objects; whatever the agent would
    have proposed goes to the plan's `proposals` (`[{ kind: assertion | flagged | other, flag?, summary }]`);
  - the candidate's diff may not touch an assertion line (`expect(…)`, `assert…(`, `.should`, `takeScreenshot…(`)
    in any changed test script; an assertion line in the diff makes the attempt `proposal-only`;
  - **any** scan flag makes the attempt `proposal-only`: no push, no PR; the flags become proposals;
  - three clean local runs are required; a red run is `failed` with the run logs as evidence: no push, no PR;
  - `publish` recomputes all of the above from the files and the worktree; it never trusts an earlier verdict.
- **The approval is checked where the point of no return is.** Before it pushes, `publish` asks automation-review
  (`run.sh fix-record --run <dir> --case <id> --check`, read-only) whether the case's `fix.state` is `approved`;
  `fix-record` checks it again before it records.
- **Draft only, never more.** The CI parameters are read before the push (no `Branch` / `tcList` parameter: failed,
  nothing pushed). The branch is pushed only to `refs/heads/areview/<profile>/<job>-<tc>` of the worktree's own
  `origin` (github.com, repository `web-dossier`), with `--force-with-lease` on the sha the previous automation push
  left (none: the ref must not exist); the CI rerun is the failed job itself with `Branch = <fix branch>` and its
  stored parameters through `skills/jenkins/scripts/jenkins.mjs`; the PR is opened with `gh pr create --draft` in
  origin's own repository (a PR URL of another repository is failed) and checked to be a draft afterwards. Nothing
  merges, marks a PR ready for review, pushes another ref, or waits for the CI result (the scorecard reads it later).

## Consequences

- An unattended fix can only ever be a draft PR with locator / interaction-step changes. Anything else ends as
  `proposal-only` (the plan and its proposals are in the run folder's fix result) or `failed`, and the owner
  decides by hand, on the human path.
- The prompt does not carry the limit: a plan with an assertion change is refused by `validate`, a diff with one by
  `candidate` and `publish`, and the agent has no shell, so it cannot push, open a PR or run a verb with other
  arguments.
- **Residual risk (stated precisely; OS sandbox added 2026-11-20, owner option A).** `local-run` executes the
  agent-written specs and page objects with WDIO, as the user, on this machine, after `validate` and `candidate`
  accepted the change (selected specs and page objects only, no scan flag, no assertion line, no credential in the
  patch), with `node_modules` matching the hash taken when it was copied, the recorded worktree `.git` pointer and the
  script-written `candidate.json` at HEAD. It now runs under macOS `sandbox-exec` with a generated SBPL profile
  (`approved/sandboxProfile.mjs`) and a scrubbed environment (PATH, LANG, `HEADLESS=1`, a temporary HOME / TMPDIR /
  `CFFIXED_USER_HOME`; no tokens, no SSH agent, no cloud keys). **Isolated now:**
  - reads: the whole home folder is denied except the fix worktree, the evidence (fix run) folder, the temp dir and the
    node install (metadata stays readable, path resolution needs it); denied last, whatever the allows: `~/.ssh`,
    `~/.config/gh`, `~/.config/git`, `~/.gitconfig`, `~/.git-credentials`, `~/.netrc`, `~/.aws`,
    `~/.docker/config.json`, `~/Library/Keychains`, `~/.npmrc`, `~/.claude*`, `~/.codex`, `~/.grok`, `~/.kube`,
    `~/.gnupg`, every `.env*` under the qa-skills data root, the code checkout and the web-dossier checkout (the WDIO run
    reads none: web-dossier has no `.env` it needs), `**/hand/secrets/**` and the registry;
  - writes: denied everywhere except the worktree, the temp dir, the standard devices and Chrome's own scoped folders
    in the per-user temp dir (chromedriver ignores TMPDIR); inside the worktree never its `.git` pointer,
    `tests/wdio/node_modules` or `tests/wdio/scripts`, and never the evidence folder (Checkpoint F, below);
  - network: outbound only to localhost (minus the ports other processes already listen on, Checkpoint F) and unix
    sockets in the temp dir; SBPL accepts only `*` or `localhost` as a host
    ("host must be * or localhost in network address"), so name or IP filtering is impossible in the profile. The
    tightest policy that works: everything leaves through a local egress proxy (outside the sandbox) that admits only
    the case's Library host on its port (`https://<host>` → `<host>:443`) and refuses every other CONNECT with 403;
    Chrome gets `--proxy-server`, node gets `NODE_USE_ENV_PROXY=1` + `HTTPS_PROXY`. DNS is not needed inside.
  - keychain: mach-lookup of `com.apple.securityd`, `com.apple.SecurityServer`, `com.apple.secd` and the
    `com.apple.security.*` agents is denied.
  - programs outside the sandbox: LaunchServices opens (`lsopen`), Apple events, the `com.apple.lsd.*` services and
    exec of `/usr/bin/open` / `/usr/bin/osascript` are denied (Checkpoint F).
  - Chrome runs with `--no-sandbox`: its own seatbelt cannot initialise inside `sandbox-exec` ("sandbox initialization
    failed: Operation not permitted"); the outer sandbox replaces it. The flag (and `--proxy-server`) reach Chrome
    through a chromedriver shim in front of WDIO's seeded chromedriver cache and a Chrome wrapper in the temporary HOME,
    because the WDIO config, which a fix may not change, sets Chrome's arguments.
  - the chromedriver (amended 2026-11-21, live 403): WDIO's launcher looks for a chromedriver of the system Chrome's
    build in its cache (`os.tmpdir()`, the run's TMPDIR) and downloads it from Chrome for Testing when missing, which
    the egress proxy refuses. Before the first run, outside the sandbox, the local-run process provisions it into a
    shared versioned cache (`<dataRoot>/output/qa-wdio-fix-jobs/browser-cache`): an exact-build driver already on the
    machine (shared, WDIO's or Selenium's cache), else the Chrome for Testing download, else the WDIO chromedriver
    service's own driver (`node_modules/chromedriver`, the driver the session actually uses; the launcher only checks
    the file exists). The driver is copied into each run's TMPDIR in WDIO's layout, so the sandbox needs no new read
    rule and cannot touch the shared cache; `local_runs.json` records `browser` (Chrome build, driver source / build /
    path, the fallback's reason).
  **Not isolated:** reads outside the home folder (system files, `/Applications`, `/private/tmp` of other processes,
  the rest of the per-user temp dir) stay allowed by the default; the Library host itself is reachable (it is the system
  under test; the run's account is a test account); a hostile spec could still try to abuse the Library host or keep
  the browser busy until the run's timeout; processes outside the sandbox (the scheduler, the egress proxy) are not
  confined. Without `sandbox-exec` (not macOS) the local run is refused: there is no unsandboxed fallback.
  Since Checkpoint F also not isolated: a TCP listener that starts on localhost after the run started (the deny list is
  taken once, before it); UDP to localhost; the mach lookup of `com.apple.coreservices.launchservicesd` (denying it
  aborts headless Chrome; `(deny lsopen)` is what refuses the open). The repository's hook installer and checker, and
  the verbs' own reuse check (`lib/wdio/reuse`, which loads `@babel/parser` from the worktree's `node_modules` into the
  verb's process), run outside the sandbox; they run only after the integrity check, on files the sandbox cannot write.
  Live proof 2026-11-20 (`tasks/todo.md` F5, evidence in the gitignored `output/sandbox-trial/`): TC82384 passed
  headless inside the sandbox (exit 0, 265 s; only the Library host admitted by the proxy), and every probe inside the
  same profile was denied: the qa-skills `.env`, `~/.config/gh`, `~/.ssh`, `~/.gitconfig`, `~/Library/Keychains`,
  the registry (EPERM), `gh auth token` (exit 1), a keychain read through `security` (exit 44, no output), direct
  connections (`ENOTFOUND` / `EPERM`), `https://example.com` through the proxy (403), writes outside the worktree
  (EPERM).
- The assertion-line rule is conservative: a locator changed inside an `expect(...)` line also becomes a proposal.
  That errs toward no PR, which is the safe side.
- Session D cannot run on a machine without the web-dossier checkout, its `tests/wdio/node_modules` (copied into
  the fix worktree) or `gh` logged in; those failures are recorded as `failed` and need the owner.

## Clarified at Checkpoint F (2026-11-21)

Security audit of the F5 path (findings H2, H3, M4, M5, M6, L11):

- **H2: what the sandboxed run can write, and what runs unsandboxed afterwards.** The run could write the whole
  worktree (its `.git` pointer and the gitignored `tests/wdio/node_modules` included) and the evidence folder (which
  holds `work/worktree.json`, the very record the integrity check compares against). Afterwards `candidate` /
  `publish` ran git, the repository's hook installer / checker and the reuse check outside the sandbox with the full
  environment, so a rewritten `.git` pointer naming a gitdir with `core.fsmonitor` (or a planted
  `tests/wdio/scripts/**/node_modules/@babel/parser`) would run code unsandboxed. Now: (a) `validate`, `candidate`,
  `publish` and `local-run` (before and after every run) check the `.git` pointer and the `node_modules` hash first
  (`approved/worktreeIntegrity.mjs`); (b) the profile denies writes to `<worktree>/.git` (literal),
  `<worktree>/tests/wdio/node_modules` and `<worktree>/tests/wdio/scripts`, and the evidence folder is read-only (a
  normal WDIO run writes no cache into `node_modules`: the checkout's `node_modules/.cache` holds only an empty
  `prettier` folder); (c) every scheduler-side git call runs with `-c core.fsmonitor=false -c core.hooksPath=/dev/null`
  and `GIT_DIR` / `GIT_WORK_TREE` from `work/worktree.json` (`approved/repoIsolation.mjs`: scan, changed paths, reuse,
  commit, local-run preflight, `remote get-url`, push `--no-verify`; the worktree verb's git gets the `-c` pair); (d)
  the hook installer and checker get the scrubbed runner environment (PATH, LANG, `HEADLESS`; no credentials, no
  `HOME`) plus the pinned gitdir and `core.fsmonitor=false` through `GIT_CONFIG_*` (not `core.hooksPath`: the installer
  reads it).
- **H3: LaunchServices.** With `(allow default)`, `open -a TextEdit` and `open https://example.com` ran outside the
  sandbox (observed live while bisecting: TextEdit started). Now `(deny lsopen)`, `(deny appleevent-send)`,
  `(deny mach-lookup (global-name-prefix "com.apple.lsd."))` and `(deny process-exec)` of `/usr/bin/open` and
  `/usr/bin/osascript`. The audit also asked to deny the mach lookup of `com.apple.coreservices.launchservicesd`: that
  makes headless Chrome abort (SIGABRT, live), and `(deny lsopen)` alone already refuses LSOpen from any binary
  (`LSOpenFromURLSpec` from python: OSStatus -54 with the rule, 0 without), so it stays allowed.
- **M4: localhost.** SBPL takes `localhost:<port>` (one port, no range; `127.0.0.1:…` is rejected). The run's ports
  are chosen inside the sandbox at run time (WDIO's `get-port`, the checkout's chromedriver port in 9000–10009, Chrome's
  devtools port, the devtools service), so `localhost:*` stays. What it exposed: on the owner's Mac, about 30 TCP ports
  were listening, among them a local HTTP proxy (127.0.0.1:7899: a full bypass of the egress proxy) and a Chrome
  remote-debugging port (127.0.0.1:9224). Now `runSandboxed` reads `netstat -an -p tcp` after the egress proxy started
  and denies every listening port but the proxy's (`approved/localListeners.mjs`); live, a pre-existing listener is
  `EPERM` on 127.0.0.1, 0.0.0.0 and localhost while the run's own listener connects. Residual: listeners started
  during the run, UDP.
- **M5:** proposal summaries (they go into the PR body) get the PR prose checks (written password, local path) and
  the token checks (`lib/tokenFindings.mjs`); `publish` refuses on a hit, before the push.
- **M6:** a listed spec is in scope only as a normalized `tests/wdio/specs/…/*.js|ts` path without `..`; page objects
  only under `tests/wdio/pageObjects/` (approved-draft `inScope`).
- **L11:** the own-repository PR check is a prefix comparison with a numeric PR number (`isPrOfRepo`), not a regex
  with only the first `.` of the slug escaped.

Probe list of the generated profile (live 2026-11-21, scratch layout, outcome codes only): node runs; its own
localhost listener connects; a pre-existing listener and 127.0.0.1:7899 are `EPERM`; writes to the worktree succeed,
to its `.git`, `tests/wdio/node_modules`, `tests/wdio/scripts` and the evidence folder are `EPERM`; `open -a TextEdit`,
`open https://example.com`, `open -g -a Finder` and `osascript -e 'return 1'` are `EPERM` at exec; copies of `open` /
`osascript` are killed (SIGKILL); `LSOpenFromURLSpec` returns -54; `launchctl submit` exits 1 and its job never runs;
`Google Chrome --version`, `--headless=new --no-sandbox --dump-dom about:blank` (prints the empty document) and
`chromedriver --version` succeed.

Live proof with the new profile 2026-11-21 (evidence in the gitignored `output/sandbox-trial/checkpoint-f/`, scratch
data root): the real `worktree` verb (fresh worktree, 75 s) and the real `local-run` verb on TC82384, with
`candidate.json` / the plan's selected case as stand-ins for `candidate` (no commit in a trial): **3 of 3 green**
(`👉✅ [TC82384]`, WDIO 3:20 / 3:23 / 3:20, 681 s in all, integrity checked before and after each run, 35 local ports
denied, only the Library host admitted by the proxy). The probes inside the same sandbox, with harmless targets only
(a non-existent app, a non-existent file), were all denied as listed above; worktree and branch removed afterwards.

## Amendment (owner, 2026-11-21): fixes run from any session, not only session D

Owner decision (verbatim, 2026-11-21): "fold in the handoff -> this session should be able to fix scripts, it should
never ever be confined to scheduled.sh and it can be done anywhere any time."

**Decision.** An approved fix runs from any agent session, at any time, through two automation-review verbs; scheduled
session D is one trigger of the same steps, never the only one.

- `run.sh fix --run <dir> --case <id>`: the same gate as `fix-record --check` (fix state approved in an
  `approved-draft` profile; else exit 1, nothing written), the same `prepareFix` as before session D (`worktree --mode
  approved-draft --case`, the public case view), then `handoff/fix/<slug>/manifest.json`: one `automation-review-fix`
  request whose task is the fix prompt and whose output is `work/fix_plan.json`, and the start stamp
  `fix-session.json`. It prints `SPAWN_MANIFEST:` / `RESUME:` and stops; the orchestrator dispatches (no code path
  starts an agent CLI).
- `run.sh fix-resume --run <dir> --case <id> [--finalize]`: the same `finishFix` as after session D (`validate` →
  `candidate` → `local-run` → `publish`, then `fix-record`), the re-render and the publish copy. No plan written since
  the start is `OUTPUTS_MISSING`; `--finalize` records failed ("no fix output").
- One prompt source: `skills/automation-review/prompts/fix-rules.md`, framed by `scheduled/prompts/session-d.md` and
  `prompts/fix-interactive.md`. The rules are unchanged: locator and interaction-step changes only, assertion and
  scan-flagged changes as proposals, only the worktree's specs and page objects and the fix folder's files, no secrets,
  no git / gh / npm; the agent writes, the CLI acts.
- The agent `automation-review-fix` (`.claude/agents`, mirrored `.github/agents`, Codex role
  `.codex/agents/automation-review-fix.toml`, effort high, no model) has Read, Write, Edit, Glob and Grep, and no Bash.

**Consequences.**

- Everything this ADR holds in code still holds: the approval gate, the derived paths, `validate` / `candidate` /
  `publish` refusing assertion and out-of-scope changes, the sandboxed local run, a draft PR only, never merged or
  marked ready, `fix-record` checking the PR is a draft of the case's branch.
- What the interactive path does not carry from session D: the per-session `--allowedTools` Edit rules and the deny
  rules in code (`.env`, `hand/secrets`, `cases/`, `node_modules`, `.git`, package files). The subagent's file access is
  the dispatching session's permission settings plus the prompt's rules; a write outside the worktree is not refused by
  code, though `candidate` still refuses any change outside the selected specs and page objects from reaching a commit.
- No lock is held across the dispatch: the owner can run `fix` while a scheduled fire's session D works on the same
  case (`fixReady` still lists it until a result exists); the later `worktree` replaces the earlier one. Not handled.
- The chain takes up to about 75 minutes (three local runs); `fix-resume` must run where a long command is allowed (in
  the background of a time-limited tool call).
- `maxPerRun` caps session D per fire only; the interactive verb fixes the one case it is given.
