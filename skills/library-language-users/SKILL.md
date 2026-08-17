---
name: library-language-users
disable-model-invocation: true
description: Idempotently provision MicroStrategy Library test users, each set to a specific base language. The base language (added by LCID if missing) and the duplicated user are created via REST; the user's "My Language" is set + verified via agent-browser. Runs AI-free; AI engages only on a browser-step failure.
command: bash skills/library-language-users/scripts/run.sh
allowed-tools: Bash, Read, Edit, Agent, Write
---

# library-language-users

For each base language in the config, ensures (idempotently): (a) the base language exists in the
metadata — added by LCID via REST if missing (`/api/languages` only lists already-configured
languages); (b) a Library login user `aexpm_<locale>` duplicated from `aexpm` (e.g. `aexpm_en-IN`,
`Everyone` group excluded; email set as a `<username>@test.com` Default Email address via
`POST /users/{id}/addresses` — email is not a create-body field and can't be patched in later);
(c) that user's "My Language" set to the base language via the Library GUI, then verified by
re-reading it.

## Config

`config/languages.json` lists base languages. Each entry is `{ "name": "...", "lcid": N }` (the
LCID lets the skill add the base if it is not already configured), or a bare name (must already
exist), or a bare LCID. Default: `{ "languages": [ { "name": "English (India)", "lcid": 16393 } ] }`.

## Required run inputs (remind the user every run)

Set in the skill-local `.env` (see `.env.example`):
- `LIB_BASE_URL` (e.g. `https://<host>/MicroStrategyLibrary`)
- `LIB_ADMIN_USER`, `LIB_ADMIN_PASS` (admin REST credentials)
- `NEW_USER_PASS` (password for created users — same as `aexpm`, i.e. `1`)
- `LIB_INSECURE_TLS=1` (lab self-signed cert — disables TLS verification for the run)
- optional `SOURCE_USER` (default `aexpm`), `LIB_HEADED=1` (watch the browser)

## Knowledge first

For any Library/GUI question (the "My Language" flow, selectors), consult `strategy-knowledge`
BEFORE acting: `bash skills/strategy-knowledge/scripts/run.sh retrieve --query "My Language user preference Library"`.

## Run

1. `bash skills/library-language-users/scripts/run.sh` (optionally `--config <path>` or `--languages "English (India):16393,Chinese (Simplified)"` — use `name:lcid` for a base that may need adding).
2. **Exit 0** → done. Read `output/library-language-users/<run-id>/report.md`; surface the matrix.
   Rows with `My Language = check` need a human eyeball of the screenshot.
3. **Exit 2** → a browser step failed. Enter the self-heal loop.
4. **Exit 1** → config/REST error. Relay the message; do not proceed.

## Self-heal loop (AI engages ONLY here)

On exit 2:
1. Read the newest `output/library-language-users/<run-id>/failure-*.json`.
2. Invoke the `library-lang-failure-analyst` subagent with that file + the `selectors.mjs` constants.
   It returns `{ verdict, reasoning, patch? }`.
3. Act on the verdict:
   - **SCRIPT_BUG**: apply the returned selector `patch` to `scripts/lib/selectors.mjs`, then re-run
     just that entry: `... run.sh --languages "<that base>" --run-id <same-id>`. Max 3 attempts.
   - **PRODUCT_ISSUE** / **ENVIRONMENT**: stop and report the evidence.
4. Never relax the verification to force a pass.

## Telemetry

After the run, fire the repo telemetry epilogue with skill name `library-language-users`.
