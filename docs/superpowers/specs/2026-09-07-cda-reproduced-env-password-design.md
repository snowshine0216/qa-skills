# CDA reproduced-env login password in Jira comment

**Date:** 2026-09-07
**Status:** Approved through spec review (2026-09-07)
**Skill:** `customer-defect-analysis`
**Branch:** `cda-reproduced-env-password`

## Purpose

When `customer-defect-analysis` posts the Jira investigation comment, **Environment and fixture** must include the login password for every environment the operator actually logged into, so the next reader can open the same host. Today that section names host, project, and username and is written to never include a password.

Network, console, attachment-review, and other analysis JSON stay redacted. This spec only changes the posted Environment section and the publish gate that enforces it.

## Approved decisions

| Decision | Choice |
|---|---|
| Which envs | Separate **In-house** and **Ticket env** blocks |
| When required | Only envs that were actually logged into. Artifact-only has no password requirement |
| Enforcement | Record used logins (no password) in `analysis/repro-status.json`. Require `Password:` in the comment. Fail publish if a required block is missing or placeholder |
| Secret surface | Password appears in `analysis/jira-comment.md` (the posted body) and paste-ready `analysis/repro.md`. It must not appear in `repro-status.json` or other analysis JSON |

## Scope

### Included

- Comment contract for `### Environment and fixture` on `reproduce-and-diagnose` drafts
- `analysis/repro-status.json` `logins` array (url, project, user; never password)
- Pure validator plus workflow-preflight call for `reproduce-and-diagnose`
- Skill, template, reproduce, and eval wording so agents stop omitting the password
- Fixture and test updates so existing publish/draft tests keep passing

### Excluded

- Network/console redaction
- Attachment-review credential rules
- Reading `.env` / `QA_LIBRARY_*` / `QA_BI_*` to prove the password matches the lab
- Live Jira post as part of this work
- New Jira heading
- Password requirement for `artifact-only`
- Weakening the existing `reproduced-confirmed` RCA publish gate

## Units

### 1. Login record — `analysis/repro-status.json`

Authority for which hosts were logged into. Template today is `{ "inhouseStatus": "not-confirmed" }`. Add `logins`.

```json
{
  "inhouseStatus": "reproduced-confirmed",
  "logins": [
    {
      "env": "inhouse",
      "url": "https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary",
      "project": "MicroStrategy Tutorial",
      "user": "mstr1"
    }
  ]
}
```

Shape (`validateReproLogins`):

- When `inhouseStatus` is `reproduced-confirmed`, `logins` must be a present array. A missing key is not treated as `[]`.
- When `inhouseStatus` is not `reproduced-confirmed`, `logins` may be omitted or `[]`.
- Allowed `env` values: `inhouse`, `ticket-env`. Each `env` appears at most once.
- Each row has non-empty strings `url`, `project`, `user`.
- A `password` key, or any key matching `/pass/i`, is invalid.
- Init template: `{ "inhouseStatus": "not-confirmed", "logins": [] }`.
- `reproduced-confirmed` requires an `inhouse` row.
- Add `{ "env": "ticket-env", ... }` only after a real ticket-env login.

`reproduce-and-diagnose` already cannot publish without `inhouseStatus: reproduced-confirmed`, so a publishable run always has an in-house login.

Ticket-env is also required when `customerEnvWasUsed` is true, even if the operator forgot to record the login. Empty `customer-env/` created by `init` does not count.

Passwords are taken at draft time from the ticket or from `QA_LIBRARY_*` / `QA_BI_*` / `skills/strategy-test/env.json`. Do not invent them. Prelude still stops if a required secret is missing.

After each real login, the operator writes the matching `logins` row (`env`, `url`, `project`, `user` — never password) before leaving the reproduce step.

### 2. Environment comment contract

For `reproduce-and-diagnose`, **Environment and fixture** uses one labeled block per `logins` row. The only allowed env labels, written exactly, are:

- `**In-house:**` — required when `logins` contains `inhouse`
- `**Ticket env:**` — required when `logins` contains `ticket-env`

In-house-only is valid. Ticket env is not required unless that login (or `customerEnvWasUsed`) exists. When both blocks exist, In-house must appear before Ticket env. The free-form `**Object:**` line is not mechanically checked.

A block starts at its env header line and ends at the next env header (`**In-house:**` or `**Ticket env:**`) or at the end of the Environment section. `Project:`, `User:`, and `Password:` for a login are read only from that login’s block. A value in the other env’s block does not satisfy this one.

```markdown
### Environment and fixture

**In-house:** `https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary`
- Project: MicroStrategy Tutorial
- User: `mstr1`
- Password: `LabPass123`

**Ticket env:** `https://customer.example.com/MicroStrategyLibrary`
- Project: Customer Project
- User: `cust_user`
- Password: `CustPass456`

**Object:** Sample crosstab (`0200…`), Shared Reports / SAMPLE.
```

Field matching: take the remainder of the line after the label, trim, and strip one pair of surrounding backticks. The result must equal the login record for `url` (on the `**In-house:**` / `**Ticket env:**` line), `project` (`Project:`), and `user` (`User:`). `Password:` uses the same remainder rule; the value must be non-empty and not a placeholder.

Placeholders, compared case-insensitively to the whole stripped value: `[REDACTED]`, `REDACTED`, `CHANGE_ME`, `TBD`, `unknown`, `none`, `***`, `<password>`, `[password]`.

A ticket-env block without a `ticket-env` login fails. An in-house block whose url/project/user do not match the record fails.

`artifact-only` Environment sections stay credential-free. A password there is neither required nor rejected.

Tokens, cookies, `JIRA_API_TOKEN`, and authorization headers stay forbidden in every section, including Environment.

### 3. Validator — `scripts/lib/draft/environment-logins.mjs`

Pure functions. Tests in `scripts/test/draft/environment-logins.test.mjs`.

Exports:

- `PASSWORD_PLACEHOLDERS` — frozen placeholder list above
- `validateReproLogins(reproStatus)` — `{ valid, errors }` for the JSON shape and the `reproduced-confirmed` → `inhouse` rule. Does not read the comment.
- `customerEnvWasUsed({ runRoot, publishFiles = [] })` — `true` when a **direct child** of `{runRoot}/customer-env/` is a non-empty regular file whose name does not start with `.`, or when any `publishFiles` path has a segment exactly equal to `customer-env`. Missing directory and empty directory are `false`. Do not recurse. Dotfiles such as `.DS_Store` do not count as used.
- `assertEnvironmentLogins({ markdown, reproStatus, customerEnvUsed })` — throws if the comment does not satisfy a **valid** record (labels, field match, Password, In-house-before-Ticket-env, extra ticket-env block, `customerEnvUsed` without `ticket-env`). Does not re-validate JSON shape.

Error messages name the missing field or mismatch (`in-house Environment block is missing Password`). They must not include the password value.

Do not read `.env` or compare the comment password to lab credentials.

### 4. Publish integration

On the `reproduce-and-diagnose` path, after `repro-status.json` is read, workflow-preflight **must** call both:

1. `validateReproLogins(repro)` — if `valid` is false, throw with those errors (JSON-shape failures are publish failures, not unit-test-only)
2. `assertEnvironmentLogins({ markdown, reproStatus: repro, customerEnvUsed })`

`customerEnvUsed` comes from `customerEnvWasUsed({ runRoot: analysisRoot(analysisDir), publishFiles })`.

Signatures:

- `assertWorkflowArtifacts({ analysisDir, ledger, markdown, publishFiles = [] })`
- `preflightPaths({ findingsPath, causationPath, runRoot, publishFiles = [] })`

`causation-preflight.mjs` CLI: strip repeated `--file <path>` pairs from argv first; those paths become `publishFiles`. Remaining positionals are `findings causation [runRoot]`. `attach-and-comment.sh` forwards each `--file` it already parsed:

```bash
preflight_args=("${FINDINGS}" "${CAUSATION}")
for f in "${FILES[@]}"; do
  preflight_args+=(--file "$f")
done
node "${CAUSATION_PREFLIGHT_JS}" "${preflight_args[@]}"
```

The check runs for dry-run and live publish, before Jira credentials, attachment upload, or the comment POST. Same failure mode as other workflow-preflight errors (exit 1, message on stderr).

v1 ledgers (`schemaVersion !== 2`) continue to skip enhanced workflow preflight, including this gate.

### 5. Skill text

Positive contract, not a leftover ban on passwords in this section.

| File | Change |
|---|---|
| `references/jira-comment.md` | Environment **must** include User and Password for each used login. Narrow the top-level “do not put credentials” line to tokens, cookies, API keys, and unused envs |
| `templates/jira-comment-draft.md` | Reproduced variant prompt: labeled In-house / Ticket env blocks with Project, User, Password. Artifact-only variant stays “no credentials” |
| `references/reproduce.md` | After a real login, persist a `logins` row (`env`, `url`, `project`, `user` — never password). Paste-ready env lines include password. Rewrite the purpose line and the live sentence “do not embed a lab URL or credentials in run artifacts”: lab URL and login password belong in `analysis/repro.md` and Jira Environment; they must not appear in JSON, network, or console files |
| `SKILL.md` | Reproduce step: write `repro-status.json` `logins` after each real login. Draft step Environment rule matches jira-comment.md |
| `references/publish.md` | reproduce-and-diagnose preflight requires valid `logins` and Environment passwords for those rows |
| `evals/evals.json` | Eval **1** gains an expectation that the Jira Environment section includes Password for the in-house login |

`analysis/repro.md` in-house steps remain paste-ready for the comment: env URL, project, user, password, object name/id/folder, numbered steps.

## Error handling

| Case | Result |
|---|---|
| `reproduced-confirmed` with missing or non-array `logins` | preflight error (`validateReproLogins`) |
| `reproduced-confirmed` without `inhouse` login | preflight error |
| `customerEnvUsed` without `ticket-env` login | preflight error |
| `password` key on a login row | preflight error |
| Duplicate `env` | preflight error |
| Missing Environment section or required label | preflight error |
| Missing `Password:` | preflight error |
| Placeholder password | preflight error |
| User/url/project mismatch vs `logins` | preflight error |
| Ticket-env block with no `ticket-env` login | preflight error |
| Both blocks present, Ticket env before In-house | preflight error |
| `artifact-only` with no password | pass |
| Required secret missing at prelude | existing stop; do not invent |

## Tests

New unit tests for the helper:

- in-house-only comment + matching `logins` passes
- both blocks pass when both logins exist and In-house is first
- both blocks fail when Ticket env is written before In-house
- swapped Project/User across the two blocks fails (each field must match inside its own block)
- Ticket env omitting `Password:` fails even when In-house has a valid `Password:`
- missing `Password:` fails
- placeholder password fails
- `password` on the JSON row fails (`validateReproLogins`)
- `reproduced-confirmed` with missing `logins` key fails
- `reproduced-confirmed` without `inhouse` login fails
- `customerEnvUsed: true` without `ticket-env` login fails
- ticket-env comment block without a `ticket-env` login fails
- `customerEnvWasUsed`: missing or empty `customer-env/` dir is false; nonempty non-dotfile child is true; `.DS_Store` only is false; nested `customer-env/subdir/file` is false; `--file` whose segment is `customer-env` outside the run tree is true
- artifact-only is not this helper’s job; workflow tests show it is not called
- error string does not contain the fixture password when the failure is “missing Password” or “placeholder”

Fixture passwords are obviously fake (`FixturePass123`). Do not copy live lab passwords into the repo.

Update:

- `templates/repro-status.json` to include `"logins": []`
- `writeReproduceChain` / workflow markdown helpers so successful `reproduce-and-diagnose` publish tests include `logins` and an Environment block with `Password:`
- `scripts/test/draft/comment-draft.mjs` reproduced helper default Environment body (today “Safe lab environment. Open the object.”). Keep `artifactOnlyCommentDraft` Environment credential-free
- `scripts/test/publish/attach-and-comment.test.mjs` enhanced publish drafts that use that default body
- workflow-preflight and attach-and-comment **failure** tests: `reproduced-confirmed` with no `logins` key fails publish; Environment missing `Password:` fails publish (success-path fixture updates are not enough to prove the production call)
- Reproduce-and-diagnose draft fixtures (`reproduced-regression.md`, `reproduced-no-pr.md`, `reproduced-env-only.md`, `eval-11-equivalent-regression.md`, `eval-10-hilton-nearby-split.md`, `eval-12-bcda-11479-editor.md`) so examples teach the labeled form. `reproduced-env-only.md` still describes a ticket-env observation; if it keeps Detailed reproduction steps it also includes the in-house login block (in-house was opened; it did not fail)
- Artifact-only fixtures (`did-not-repro.md` and the template’s artifact-only variant) stay credential-free
- Skill-content tests that would still expect “never include a password” in Environment

`assertPublishableArtifacts` (heading/claim contract) does not gain a password check. The mechanical password gate is workflow-preflight only.

## Data flow

```text
ticket or QA_* / env.json
        │
        ▼
  operator logs in (playwright --raw on password fill)
        │
        ▼
  repro-status.json logins[]   ← no password
  analysis/repro.md            ← paste-ready, includes password
  analysis/jira-comment.md     ← Environment blocks include password
        │
        ▼
  validateReproLogins → assertEnvironmentLogins
        │
        ▼
  dry-run / live publish wiki comment
```

Capture files under `analysis/network/` and `analysis/console/` continue to redact password payloads.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Password not stored in JSON | Comment + repro.md only | Exact-match render from a credentials JSON | Medium: second secret file |
| Ticket-env inferred from `customer-env/` files as well as explicit logins | Fail closed if shots exist without a login row | Explicit logins only | Low |
| Placeholder list is exact whole-value match | Avoids rejecting a real password that contains “none” | Substring match | Low |
