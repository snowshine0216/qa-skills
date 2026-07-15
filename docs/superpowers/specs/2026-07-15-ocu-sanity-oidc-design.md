# OCU-Sanity-Test — interactive OIDC login support

Date: 2026-07-15

## Problem

The OCU-Sanity-Test deterministic (AI-free) flow authenticates by filling a
username/password form (`#username`/`#password`/`#loginButton` for Library;
`#Uid`/`#Pwd` for BI Web). Some environments (e.g. Luna trial cloud,
`luna.trial.cloud.strategy.com`) require **OIDC** login, which redirects to an
identity provider and typically involves MFA. The script has no OIDC path, and
credentials cannot be typed into an unknown IdP form by the script.

## Goal

Run the Library (Parts 1–2) and BI Web (Part 3) sanity journey on Luna via OIDC.
Skip Mobile (Part 4). Keep the form-login path unchanged for existing environments.

## Approach (chosen)

Add an auth-mode flag and make the **existing shared login handlers** OIDC-aware,
using an interactive wait: the script opens a headed browser, the human completes
the OIDC login by hand, and the script polls for the authenticated home before
continuing.

Rejected alternatives:
- A separate `oidcLogin` handler + per-env manifest login branching — more code and
  duplication.
- Pre-authenticate manually then run headless — impossible: `run.mjs` does
  `close --all` + fresh `open` at startup, wiping any pre-seeded session.

## Changes

1. **`scripts/lib/config.mjs`** — new `OCU_AUTH_MODE` env (`form` default | `oidc`),
   exposed as `config.authMode`. `validateConfig(env, opts)` becomes parts- and
   mode-aware:
   - `LIBRARY_URL` always required.
   - `WEB_URL` required only when `part3-web` runs.
   - Mobile inputs (`MOBILE_URL`, `OCU_MOBILE_USER`, `OCU_MOBILE_PASSWORD`) required
     only when `part4-mobile` runs (and in form mode).
   - `OCU_USER` always required; `OCU_PASSWORD` required only in form mode.
   - Backward compatible: called with no `opts` ⇒ all base parts, form mode ⇒
     today's behavior. The "three input groups" reminder text is preserved.

2. **`scripts/lib/handlers/oidcWait.mjs`** (new) — `waitForAuthenticatedHome(ctx,
   checkExpr, label, opts)`: prints a one-time console prompt, then polls
   `evalValue(ctx, checkExpr)` every ~3s up to ~5 min, returning `{status:'ok'}`
   when the home check turns true or `{status:'fail'}` on timeout.

3. **`scripts/lib/handlers/ensureLoggedIn.mjs`** — in `oidc` mode, skip the form
   fill and delegate to `waitForAuthenticatedHome` on the Library `Create New`
   check. Idempotent: returns immediately if already home. Form mode unchanged.

4. **`scripts/lib/handlers/biWebLogin.mjs`** — in `oidc` mode, after opening
   `WEB_URL`, return immediately if the BI Web welcome/home is already present
   (SSO from the Library OIDC session), else poll via `waitForAuthenticatedHome`.
   Form mode unchanged.

5. **`scripts/run.mjs`** — resolve parts *before* validating config; pass
   `{partsToRun}` into `validateConfig`; force headed when `config.authMode === 'oidc'`
   (`headed = OCU_HEADED === '1' || authMode === 'oidc'`).

6. **`scenarios/part1-dashboard.json`** — replace the inline login steps
   (`p1-s01`..`p1-s06a`: open/wait/fill/fill/click/wait) with a single
   `ensureLoggedIn` handler step (keeps the `p1-06-home.png` screenshot). Dedups with
   Part 2 and makes Part 1 honor the auth mode. Form-mode behavior stays functionally
   identical.

## The Luna run

`.env`:
```
LIBRARY_URL=https://luna.trial.cloud.strategy.com/MicroStrategyLibrary/app
WEB_URL=https://luna.trial.cloud.strategy.com/MicroStrategy/servlet/mstrWeb
OCU_AUTH_MODE=oidc
OCU_USER=<luna username>            # identifier only; not typed in oidc mode
OCU_WEB_PROJECT=<discovered at runtime from the live project picker>
```
Run: `run.sh --part part1-dashboard,part2-report,part3-web`. Parts 1→2 create D01
(dashboard) + R01 (report); Part 3 opens them in BI Web. Mobile skipped.

## Testing (TDD)

- `config.test.mjs`: auth-mode gating (oidc drops password requirement; parts-aware
  web/mobile requirements); backward compatibility of existing calls.
- `oidcWait.test.mjs`: polls until the check turns true; times out with fail;
  returns ok immediately when already true.
- `ensureLoggedIn.test.mjs` / `biWebLogin.test.mjs`: oidc branch performs no form
  fill and waits on the home check; form branch unchanged.
- All via mocked `ctx.runCommand`; no live browser in unit tests.
