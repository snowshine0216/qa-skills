# library-language-users — Design Spec

**Date:** 2026-06-24
**Status:** Approved design — ready for implementation plan
**Author:** brainstormed with Claude (qa-skills)

## 1. Purpose

A deterministic skill that provisions MicroStrategy Library **test users, each set to a distinct custom language**, for language/localization testing.

For each **base language** in a config list, the skill idempotently ensures three things exist, in order:

- **(a)** a **custom language** derived from that base, named identically to the base — via REST
- **(b)** a Library login **test user** `aexpm_<abbr>`, duplicated from the existing user `aexpm` — via REST
- **(c)** that user's **My Language** preference set to the custom language — via the **Library browser GUI**

Step (c) is intentionally done through the GUI (not REST) because the client may apply language-specific logic when the preference is set; driving the real UI captures that behavior.

## 2. Guiding constraints (from requirements)

- **Knowledge first:** whenever the process hits a Library/GUI question (e.g. the "My Language" flow, selectors), consult the `strategy-knowledge` skill **before** anything else (`loadRelevantKnowledge` / `run.sh retrieve`).
- **Idempotent:** before creating a language or user, check whether it already exists; if so, **skip creation and reuse**.
- **Deterministic, AI-only-on-failure:** the run is a scripted `agent-browser` sequence (the `ocu-sanity-test` model). An AI subagent engages **only** when a browser step fails — to classify script-bug vs product-issue and self-heal selector drift.
- **No secrets on the CLI / in source:** host + credentials come from a gitignored skill-local `.env`.

## 3. Verified API facts (live, against `tec-l-1265449.labs.microstrategy.com`)

OpenAPI spec: `GET /MicroStrategyLibrary/api/openapi.json?visibility=all`.

- **Auth:** `POST /api/auth/login` body `{username, password, loginMode:1}` → `204`, token in `X-MSTR-AuthToken` response header. All subsequent calls send that header.
- **Languages:** `GET /api/languages` returns all language objects (observed: 31 base + 1 custom). Each:
  `{ name, id, lcid, baseLanguageLcid, languageAbbreviation, isLanguageSupported, hidden, ... }`.
  - **Base language** ⇔ `baseLanguageLcid === lcid` (e.g. `Chinese (Simplified)` lcid `2052`, abbr `zh_CN`).
  - **Custom language** ⇔ `baseLanguageLcid !== lcid`; MSTR auto-assigns a new `lcid` + `languageAbbreviation` (observed custom: `Japanese 2`, lcid `1049617`, base `1041`, abbr `ja_JP_1`).
  - Filters available: `?isLanguageSupported=true`, `?hidden=true`.
- **Create language:** `POST /api/languages` body `CreateLanguage = { baseLanguageLcid:int, name:string, interfaceLanguageId?:string }`.
- **Users:** `GET /api/users` (search), `GET /api/users/{id}`, `GET /api/users/{id}/memberships` ("IDs of direct parent groups").
- **Create user:** `POST /api/users`, body `UserCreationInfo` includes `username`, `fullName`, `password`, `memberships` (array of parent group IDs), `languageId` (optional), `enabled`. `aexpm` user id observed: `0BE26FB87242C3AAAA13939A426E1E6E`.
- **User preference (reference only — NOT used for step c):** `GET/PUT /api/preferences/user/{name}` is a per-token key-value store; `locale` is a valid key (`{"name":"locale","value":"-1"}`). `i18nLanguage` is rejected. Setting language is done via GUI per requirements, so this is documented only as background.

## 4. Architecture

Follows the `skills/ocu-sanity-test` template: a plain-Node deterministic orchestrator, pure logic separated from I/O, and an AI failure-analyst subagent invoked only on browser-step failure.

```
skills/library-language-users/
  SKILL.md                       # name / description / command: bash scripts/run.sh
  config/languages.json          # default base-language list (overridable)
  .env.example
  scripts/
    run.sh  -> run.mjs           # orchestrator
    lib/
      env.mjs                    # load + validate .env
      config.mjs                 # parse/validate language list (pure)
      rest.mjs                   # MSTR REST client (login, languages, users) — I/O
      languages.mjs              # step a: resolve base, detect custom, create-if-missing
      users.mjs                  # step b: derive username, detect, duplicate-if-missing
      browserSetLanguage.mjs     # step c: agent-browser deterministic sequence — I/O
      derive.mjs                 # pure helpers: suffix/username derivation, idempotency diff
      report.mjs                 # write result.json + report.md
  .claude/agents/
    library-lang-failure-analyst.agent.md   # AI ONLY on browser-step failure
  scripts/test/
    *.test.mjs                   # vitest (TDD)
```

Mirror the agent file to `.github/agents/` only if Copilot dispatch is needed; primary runtime is Claude (`SUBAGENT_RUNTIME=claude`).

## 5. Configuration

### 5.1 Language list
`config/languages.json` (default, overridable via `--config <path>`):
```json
{ "languages": ["Chinese (China)", "Japanese", 1036] }
```
- Each entry identifies a **base language** by **name** or **LCID**.
- The custom language created from it is **named identically to the base language**.
- **One custom per base** (idempotent). Creating multiple customs per base is out of scope.

### 5.2 Environment (gitignored `.env`)
```
LIB_BASE_URL=https://tec-l-1265449.labs.microstrategy.com/MicroStrategyLibrary
LIB_ADMIN_USER=administrator
LIB_ADMIN_PASS=1
NEW_USER_PASS=1
SOURCE_USER=aexpm
```
Never passed as CLI positional args.

## 6. Pipeline (per config entry, idempotent)

**Phase 0 — Preflight**
- Load + validate `.env` and config.
- REST `POST /api/auth/login` as admin → token.
- Consult `strategy-knowledge` for any Library / "My Language" specifics needed by step (c).
- `GET /api/languages` once; build a base-language index (`baseLanguageLcid === lcid`). Resolve each config entry (name or LCID) → base `{lcid, name}`. Unknown base → error for that entry, continue others.

**Phase A — Custom language (REST, idempotent)**
- A custom already exists for base X iff `GET /api/languages` contains a derived language with `baseLanguageLcid === X.lcid && lcid !== X.lcid`.
  - **Exists →** reuse it (capture `id`, `lcid`, `languageAbbreviation`); mark `language: skipped`.
  - **Else →** `POST /api/languages { baseLanguageLcid: X.lcid, name: X.name }`; re-fetch to capture the auto-assigned `lcid` + `languageAbbreviation`; mark `language: created`.

**Phase B — Test user (REST, idempotent)**
- Username = `${SOURCE_USER}_${customLanguageAbbreviation}` (e.g. `aexpm_zh_CN_1`).
- Check existence via `GET /api/users` search on that login name.
  - **Exists →** mark `user: skipped`.
  - **Else →** `GET aexpm` + `GET /api/users/{aexpm}/memberships`; `POST /api/users { username, fullName: username, password: NEW_USER_PASS, memberships, enabled:true }` (no `languageId` — language is set via GUI in Phase C); mark `user: created`.

**Phase C — My Language (browser, deterministic)**
- `agent-browser`: open → login to Library as `aexpm_<abbr>` / `NEW_USER_PASS` → open user preferences → **My Language** → select the custom language **by its name** (base languages do not appear in this list, so there is no name collision) → save → verify the selection persisted → close.
- Selectors sourced from `strategy-knowledge` / `strategy-test` (consult first).
- **On failure:** write `failure-*.json`, dispatch `library-lang-failure-analyst` (classify SCRIPT_BUG / PRODUCT_ISSUE / ENVIRONMENT; for declarative selector drift, return a patch to retry). Stop-and-report on PRODUCT_ISSUE / ENVIRONMENT.

**Phase D — Report**
- Write `result.json` + `report.md` + screenshots.

## 7. Duplication fidelity

REST replicates `aexpm`'s **direct group memberships**, which carry privileges and security roles via the groups. Any *direct* user-level privilege/security-role grants on `aexpm` (rare) are **not** copied. For a login test user this is normally irrelevant; flag if `aexpm` has special direct grants.

## 8. Output

`output/library-language-users/<run-id>/`:
- `result.json` — per-entry status object.
- `report.md` — matrix: base · custom language (created/skipped) · user (created/skipped) · My-Language set (✓/✗) · notes.
- `screenshots/` — Phase C evidence per user.
- `failure-*.json` — only on a browser-step failure.

`<run-id>` = timestamp-based, resumable in the `ocu-sanity-test` style (`--resume --run-id ...`).

## 9. Testing (TDD)

- **Pure units (no mocks):** base-language resolution (name/LCID → base), custom-language idempotency diff (`baseLanguageLcid !== lcid` off a base), username/suffix derivation, config parsing/validation.
- **REST client:** integration tests at the I/O boundary against recorded fixtures (login → languages → users); subprocess smoke test of the orchestrator entry/main guard.
- **Browser handler:** smoke test of the command sequence (no live server); full Phase C validated live once during implementation, capturing the real "My Language" selectors into the handler and contributing them back to `strategy-knowledge`.

## 10. Out of scope

- Multiple custom languages per base.
- Setting "My Language" via REST (deliberately GUI-driven).
- Copying direct (non-group) user privileges/roles from `aexpm`.
- Multi-environment switching (single env via `.env`).

## 11. Open implementation detail (not a blocker)

- Exact "My Language" navigation + selector path in this Library build — resolved at implementation time via `strategy-knowledge` first, then a one-time live capture.
