# Plan: CDA reproduced-env login password in Jira comment

## Context (required)

`customer-defect-analysis` posts `analysis/jira-comment.md` after human approve. **Environment and fixture** currently names host, project, and username and is written to never include a password (`skills/customer-defect-analysis/references/jira-comment.md:34-37`; template prompt at `templates/jira-comment-draft.md:9`). Reproduce paste-ready steps list “user slot”, not password (`references/reproduce.md:84-86`). In-house selection says “do not embed a lab URL or credentials in run artifacts” (`reproduce.md:57`).

`analysis/repro-status.json` is only `{ "inhouseStatus": ... }` (`templates/repro-status.json:1`). Workflow preflight reads it for the RCA gate (`scripts/lib/publish/workflow-preflight.mjs:159-160`) and does not inspect Environment. `preflightPaths` / `assertWorkflowArtifacts` take no `--file` list (`causation-preflight.mjs:11-19, 29-33`; `attach-and-comment.sh:114-117` calls preflight before forwarding files).

Spec: `docs/superpowers/specs/2026-09-07-cda-reproduced-env-password-design.md`.

TDD. Parent orchestrates; each stage is an `implementer` subagent.

## Decisions likely to change (required)

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Password not stored in JSON | Comment + `repro.md` only | Exact-match render from a credentials JSON | Medium: second secret file |
| Ticket-env inferred from `customer-env/` files as well as explicit logins | Fail closed if shots exist without a login row | Explicit logins only | Low |
| Placeholder list is exact whole-value match | Avoids rejecting a real password that contains “none” | Substring match | Low |
| Helper lives in `scripts/lib/draft/` | Comment-section validator | Put it under `reproduction/` | Low: one move |

## Assumptions & open questions (required)

Assumptions:

- Fixture password is `FixturePass123` (never a live lab password).
- `assertPublishableArtifacts` stays heading/claim-only; the password gate is workflow-preflight.
- v1 ledgers still skip enhanced workflow preflight.
- `artifact-only` never calls the login helper.
- Error messages name the missing field and must not include the password value.

Open questions: none. Spec is approved.

## Out of scope (required)

- Network/console redaction
- Attachment-review credential rules
- Reading `.env` to prove the password matches the lab
- Live Jira post
- New Jira heading
- Password requirement for `artifact-only`
- Weakening `reproduced-confirmed` RCA publish

---

## Stages (required for multi-stage work)

**Integration branch:** `cda-reproduced-env-password` — stage branches `cda-reproduced-env-password-s1`, `-s2`. Each slice is an `implementer` subagent, TDD.

### Stage 1 — Login validator

**Milestone:** `environment-logins.mjs` accepts matching in-house-only and both-block comments, rejects missing/placeholder/swapped-block passwords and invalid `logins` JSON, and classifies `customer-env/` use without calling publish.

**Branch:** `cda-reproduced-env-password-s1`

**Files touched:**

- `skills/customer-defect-analysis/scripts/lib/draft/environment-logins.mjs` (new)
- `skills/customer-defect-analysis/scripts/test/draft/environment-logins.test.mjs` (new)
- `skills/customer-defect-analysis/templates/repro-status.json`

**Planned behavior:**

1. Write failing tests first for every spec unit-test row (in-house-only pass; both blocks pass when In-house is first; Ticket env first fails; swapped Project/User across blocks fails; Ticket env omitting Password fails while In-house has one; missing Password; placeholder; `password` key on JSON; missing `logins` on `reproduced-confirmed`; no `inhouse` row; `customerEnvUsed` without `ticket-env`; extra ticket-env block; `customerEnvWasUsed` empty/missing dir false, nonempty child true, `.DS_Store` false, nested subdir false, `--file` segment `customer-env` true; missing-Password error does not contain `FixturePass123`).
2. Implement the four exports from the spec. Keep the module under 200 lines; split parse vs validate if needed.
3. Remainder matching: trim + strip one pair of surrounding backticks. Placeholders are whole-value, case-insensitive.
4. Block bounds: env header through next `**In-house:**` / `**Ticket env:**` or end of Environment section. Fields are per-block.
5. Template becomes `{ "inhouseStatus": "not-confirmed", "logins": [] }`.
6. Do not wire workflow-preflight in this stage.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Login validator | `npx vitest run skills/customer-defect-analysis/scripts/test/draft/environment-logins.test.mjs` | Exit 0; every spec unit-test row is present and passing |
| A2 | Existing CDA tests still green | `npx vitest run skills/customer-defect-analysis/scripts/test` | Exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Helper surface | Open `scripts/lib/draft/environment-logins.mjs` | Exports `PASSWORD_PLACEHOLDERS`, `validateReproLogins`, `customerEnvWasUsed`, `assertEnvironmentLogins`; no `.env` reads; no password in thrown messages | `docs/superpowers/plans/evidence/cda-env-password/s1/exports.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Matching comments pass | A1 |
| Invalid JSON / missing / placeholder / swapped-block passwords fail | A1, E1 |
| `customer-env/` classification is disk/`--file` only | A1 |
| Publish is not wired yet | A2 |

### Stage 2 — Publish gate and skill contract

**Milestone:** `reproduce-and-diagnose` publish fails without `logins` or Environment `Password:`, succeeds when they match, threads `--file` into preflight, and the skill tells the operator to persist logins and post the password. Artifact-only stays credential-free.

**Branch:** `cda-reproduced-env-password-s2`

**Files touched:**

- `skills/customer-defect-analysis/scripts/lib/publish/workflow-preflight.mjs`
- `skills/customer-defect-analysis/scripts/lib/publish/causation-preflight.mjs`
- `skills/customer-defect-analysis/scripts/lib/publish/attach-and-comment.sh`
- `skills/customer-defect-analysis/scripts/test/publish/workflow-preflight.test.mjs`
- `skills/customer-defect-analysis/scripts/test/publish/attach-and-comment.test.mjs`
- `skills/customer-defect-analysis/scripts/test/publish/causation-preflight.test.mjs` (CLI `--file` parse)
- `skills/customer-defect-analysis/scripts/test/draft/comment-draft.mjs`
- `skills/customer-defect-analysis/scripts/test/draft/comment-structure.test.mjs` (only if it still expects “never include a password”)
- `skills/customer-defect-analysis/scripts/test/draft/fixtures/reproduced-regression.md`
- `skills/customer-defect-analysis/scripts/test/draft/fixtures/reproduced-no-pr.md`
- `skills/customer-defect-analysis/scripts/test/draft/fixtures/reproduced-env-only.md`
- `skills/customer-defect-analysis/scripts/test/draft/fixtures/eval-10-hilton-nearby-split.md`
- `skills/customer-defect-analysis/scripts/test/draft/fixtures/eval-11-equivalent-regression.md`
- `skills/customer-defect-analysis/scripts/test/draft/fixtures/eval-12-bcda-11479-editor.md`
- `skills/customer-defect-analysis/templates/jira-comment-draft.md`
- `skills/customer-defect-analysis/references/jira-comment.md`
- `skills/customer-defect-analysis/references/reproduce.md`
- `skills/customer-defect-analysis/references/publish.md`
- `skills/customer-defect-analysis/SKILL.md`
- `skills/customer-defect-analysis/evals/evals.json`

**Planned behavior:**

1. Failure tests first: `reproduced-confirmed` with no `logins` key fails `assertWorkflowArtifacts`; Environment missing `Password:` fails; `--file` with a `customer-env` segment without a `ticket-env` login fails.
2. On the reproduce path after reading `repro-status.json`, call `validateReproLogins` then `assertEnvironmentLogins` with `customerEnvWasUsed({ runRoot, publishFiles })`.
3. `assertWorkflowArtifacts({ analysisDir, ledger, markdown, publishFiles = [] })`. `preflightPaths` takes `publishFiles`. CLI: strip repeated `--file <path>` first; those paths become `publishFiles`; remaining positionals are `findings causation [runRoot]`.
4. `attach-and-comment.sh` forwards each `--file` into the preflight node invocation as specified in the spec.
5. Success-path helpers (`writeReproduceChain`, `reproduceMarkdown`, `comment-draft.mjs` reproduced default) gain matching `logins` + Environment `Password: FixturePass123`. Keep `artifactOnlyCommentDraft` credential-free.
6. Skill text per spec unit 5. Eval **1** gains the Password expectation. `reproduced-env-only.md` includes in-house **and** ticket-env blocks. `did-not-repro.md` stays credential-free.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Publish failure paths | `npx vitest run skills/customer-defect-analysis/scripts/test/publish/workflow-preflight.test.mjs skills/customer-defect-analysis/scripts/test/publish/attach-and-comment.test.mjs` | Exit 0; missing `logins` fails; missing Environment `Password:` fails; artifact-only without password still passes |
| A2 | `--file` reaches preflight | `npx vitest run skills/customer-defect-analysis/scripts/test/publish/causation-preflight.test.mjs` | Exit 0; `--file` paths become `publishFiles`; `--file` `customer-env` segment without `ticket-env` login fails |
| A3 | Skill/eval contract | `npx vitest run skills/customer-defect-analysis/scripts/test/draft skills/customer-defect-analysis/scripts/test/cli` | Exit 0; jira-comment/reproduce/SKILL text require Environment Password for used logins; eval 1 names Password; artifact-only template has no Password prompt |
| A4 | Full CDA suite | `npx vitest run skills/customer-defect-analysis/scripts/test` | Exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Reproduced Environment prompt | Open `templates/jira-comment-draft.md` reproduced variant and `references/jira-comment.md` Environment section | Labeled **In-house:** / **Ticket env:** with Project, User, Password; tokens/cookies/API keys still forbidden | `docs/superpowers/plans/evidence/cda-env-password/s2/jira-environment.md` |
| E2 | Artifact-only stays credential-free | Same template, artifact-only variant, plus `did-not-repro.md` | No Password prompt or fixture password | `docs/superpowers/plans/evidence/cda-env-password/s2/artifact-only.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Missing logins or Password fails publish | A1 |
| `--file` customer-env shot requires ticket-env login | A2 |
| Skill tells the operator to persist logins and post the password | A3, E1 |
| Artifact-only has no password requirement | A1, A3, E2 |
| Existing CDA tests stay green | A4 |
