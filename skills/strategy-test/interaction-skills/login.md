**Purpose:** Logging into MicroStrategy Library / Webstation / BI Web via the login page, using slot-based env credentials from the SKILL.md credential contract.
**Related:** [../SKILL.md](../SKILL.md), [./named-session.md](./named-session.md), [./session-handling.md](./session-handling.md), [../domain-skills/library/preferences.md](../domain-skills/library/preferences.md)

> **Account gate first:** before the first login, run `bin/strategy-test-account-gate --account <PREFIX>` for every credential slot. A non-zero exit (the account holds Bypass all object security access checks or Bypass schema objects security access checks, or cannot sign in) stops the run. See [../SKILL.md](../SKILL.md) § Account gate.

> **Non-negotiables:** No REST/`fetch()` without explicit user confirmation. Never `click <x> <y>` (raw-coordinate click crashes the CLI). Pace browser actions 2–4s apart.
## A logged-out Library deep link redirects to a BARE /auth/ui/loginPage that carries NO return path anywhere client-side (empty search, empty hash, empty sessionStorage, no redirect/return key in localStorage) - yet after login the app still lands on the deep-link target. The return target is stashed SERVER-SIDE in the session, so any probe that asserts the login URL carries a return/redirect parameter will wrongly conclude the login-then-redirect flow is broken. Assert on the POST-LOGIN rendered breadcrumb instead of on the login URL.

```text
# Logged-out deep link -> login -> target. Do NOT gate on the login URL.
# Observed verbatim after goto /app/<proj>/folder/<folderId> with no session cookie:
#   href     = https://<host>/MicroStrategyLibrary/auth/ui/loginPage
#   search   = ""   hash = ""   sessionStorage = []   localStorage(redirect|return|target|url|route) = []
playwright-cli --raw eval '() => ({href:location.href, search:location.search, hash:location.hash, ss:Object.keys(sessionStorage)})'
# After submitting the login form, location.href is rewritten to /MicroStrategyLibrary/app
# (SPA rewrite) - so the URL proves nothing either way. The ONLY reliable signal is the breadcrumb:
playwright-cli --raw eval '() => document.querySelector("ol.mstrd-folderPath").innerText.replace(/\s+/g," ").trim()'
# => "MicroStrategy Tutorial > Shared Reports > 0_Lizhu > 2608_an earlier run_ShareFolder"  (redirect DID work)
```

Evidence: an earlier run unit USR_FreshSession. Fresh playwright-cli session (no cookies) -> goto /MicroStrategyLibrary/app/BDC3377F7A465C4B51CA23A3ABAA951E/folder/D9C1877D1C46F3EC852C6EB907C4524F -> within ~3s redirected to bare /auth/ui/loginPage, still bare after 8 polls over 24s. Logged in as USR_FreshSession/1 -> landed on /MicroStrategyLibrary/app with breadcrumb 'MicroStrategy Tutorial > Shared Reports > 0_Lizhu > 2608_an earlier run_ShareFolder', no .mstrd-MessageBox, stable across 6 polls over 24s. Screenshots 008-loggedout-deeplink-redirects-to-login.png, 009-after-login-landed-on-target-folder.png, 010-target-folder-carousel-dismissed.png.
## BI Web (/MicroStrategy) keeps a SEPARATE session from Library and has a DIFFERENT login form: fields are input[name=Uid] / input[name=Pwd] (not username/password) and the submit is input[value=Login] (name='3054'). A browser context with no BI Web session lands on a guest session and hits the 'public-reports' privilege wall on any evt=2001 URL, which looks like an ACL problem rather than 'you are not logged in'. The login form is not linked from the wall - reach it via the welcome page's project link URL shape.

```text
# The privilege wall is what an UNAUTHENTICATED BI Web context looks like:
#   "Access denied ... The following privilege is required ...: public-reports"
# Get the real login form (evt=3010 + loginReq=true), project name URL-encoded:
playwright-cli goto "https://<host>/MicroStrategy/servlet/mstrWeb?evt=3010&src=mstrWeb.3010&loginReq=true&Server=<SRV>&ServerAlias=<SRV>&Project=MicroStrategy+Tutorial&Port=34952"
playwright-cli fill 'input[name=Uid]' "$USER"
playwright-cli fill 'input[name=Pwd]' "$PASS" --submit --raw    # -> title 'Home. Strategy'

# Discover the exact link (Server/Port vary per env) from the welcome page:
playwright-cli goto "https://<host>/MicroStrategy/servlet/mstrWeb"
playwright-cli --raw eval '() => [...document.querySelectorAll("a")].map(a=>a.getAttribute("href")).filter(h=>h&&/evt=3010/.test(h))'
# NOTE: evt=3007 is NOT logout here - it returns 'Error page ... unknown runtime error'.
```

Evidence: an earlier run unit USR_NoMidLevelPerm. A freshly re-opened headless context hit the public-reports wall on evt=2001 both before AND after a successful Library login as administrator; only after the evt=3010 form login did the same evt=2001 URL render the folder listing (title 'RestrictedMid. Strategy').
## The Library login page's submit control is <input type=submit id="loginButton" name=""> - the NAME IS EMPTY, so input[name=loginButton] matches ZERO elements. The page also carries THREE forms (#loginForm visible, #miscLoginForm and #changePwdForm hidden), so a bare input[name=username] / input[name=password] matches 3 elements each and is a strict-mode violation that can bind to a hidden form. Scope every login fill to #loginForm and submit from the password field.

```text
# WRONG - matches nothing (name is empty; loginButton is the ID)
# playwright-cli click 'input[name=loginButton]'
# WRONG - 3 matches each (visible #loginForm + hidden #miscLoginForm + #changePwdForm)
# playwright-cli fill 'input[name=username]' "$USER"

# RIGHT - scope to the visible form, submit from the password field
playwright-cli fill '#loginForm input[name=username]' "$USER"
playwright-cli fill '#loginForm input[name=password]' "$PASS" --submit --raw

# proof:
playwright-cli --raw eval '() => ({byName: document.querySelectorAll("input[name=loginButton]").length, byId: document.querySelectorAll("#loginButton").length, users: document.querySelectorAll("input[name=username]").length})'
# => {"byName":0,"byId":1,"users":3}
```

Evidence: an earlier run unit USR_NoMidLevelPerm. DOM probe of https://tec-l-1265449.labs.microstrategy.com/MicroStrategyLibrary/auth/ui/loginPage returned loginButtonCount 0, and the element dump showed {tag:'INPUT', id:'loginButton', name:'', type:'submit'}; usernameMatches 3, passwordMatches 3. Screenshot 006-login-usr-nomidlevelperm.png.
## Login-page count probes lie: the page has ZERO `<button>` elements and FIVE `input[type=password]`

`document.querySelectorAll("button")` returns `[]` while the snapshot shows `button "Log in with Credentials"` (an `INPUT` with `aria-disabled`), so a `<button>` text scan reads as a missing control. A hidden change-password form ships beside the login form (four `<form>`s: `#loginForm`, `#miscLoginForm`, `#changePwdForm`, one unnamed), giving `password`, `password`, `oldPassword`, `newPassword`, `confirmNewPassword` — an "exactly one password input" assertion fails on a healthy page. The name-scoped counts above are unaffected.

```text
playwright-cli --raw eval '() => ({btn: document.querySelectorAll("[role=button], input[type=submit]").length, pw: document.querySelectorAll("#loginForm input[name=password]").length})'
```

## The Strategy-branded login page has visible `#username` / `#password` OUTSIDE `#loginForm`

Newer builds render visible `#username` and `#password` controls outside the older `#loginForm`, alongside the hidden duplicate forms. Keep old-form selectors `#loginForm`-scoped and require `:visible` on every global fallback. Use the Library root (`…/MicroStrategyLibrary`) as the app URL, not `…/auth/ui/loginPage`: an origin check against the login-page URL navigates back to the login page and misreads a successful login as failed.

```text
playwright-cli --raw eval '() => ({old: !!document.querySelector("#loginForm input[name=password]")?.offsetParent, branded: [...document.querySelectorAll("#username, #password")].filter(e => e.offsetParent && !e.closest("#loginForm")).length})'
```

Evidence: tec-l-1183620 Library login page, 2026-07/08.

## Library login fill --submit can TimeoutError on the password Enter press because navigation already tore down #loginForm, while the session is already on Library home.

The Enter press submits; only the press's own wait times out. Wait ~8s, then probe — a retry spends an attempt against the account lockout (~5 failures).

```text
playwright-cli fill '#loginForm input[name=username]' "$USER"
playwright-cli fill '#loginForm input[name=password]' "$PASS" --submit --raw
# if TimeoutError, probe — do NOT retry login:
playwright-cli --raw eval '() => ({ href: location.href, title: document.title, loginForm: !!document.querySelector("#loginForm"), incorrect: /incorrect username and\/or password/i.test(document.body.innerText||""), search: !!document.querySelector("[data-feature-id=navbar-search-input]"), account: !!document.querySelector("[data-feature-id=navbar-account]") })'
# success only when href includes /MicroStrategyLibrary/app, loginForm is gone, incorrect is false, AND search (or account) is present. Title "Library | Login" with a Server Error dialog is not login success — dismiss OK and recover from a healthy tab.
```

Evidence: Tokyo fresh session: fill #loginForm username mstr1, then fill password --submit --raw. CLI printed TimeoutError 5000ms waiting for locator('#loginForm input[name=password]') then elementHandle.press(Enter). Immediate eval after that showed href /MicroStrategyLibrary/app, title Library, loginForm false, incorrect false. Home search/account hydrated on the next poll. One login attempt; did not retry.
## Privilege hide-Edit-Description/Rename scenarios cannot authenticate as editor-ineligible when Stage 5 left that account created:false; there is no Environment Pool slot or password, and mstr1's QA_LIBRARY_DEFAULT_PASS must not be reused.

```text
python3 -c 'import json; from pathlib import Path; d=json.loads(Path("objects_to_create/metadata.json").read_text()); print([p for p in d["environment_prerequisites"] if p["name"]=="editor-ineligible"][0]["created"])'
# => False. Then block with failure_kind=fixture / DEPENDENCY_BLOCKED; do not fill #loginForm as mstr1 and do not guess a password. Leave leftover session as mstr1.
```

Evidence: objects_to_create/metadata.json environment_prerequisites editor-ineligible has created:false and feasibility.status=unverified. context/environment.json and .env expose only library.default mstr1 / QA_LIBRARY_DEFAULT_PASS. No Stage-5 account artifact or QA_LIBRARY_* ineligible slot exists. Leftover session qa-an earlier run remained on /MicroStrategyLibrary/app as the eligible user with CubeReport item-info showing visible library-item-info-rename pencil and library-item-info-edit-description Add description.
## A Library login after a mid-task 401 on item-info save restores the pre-expiry Browse Folders location via /app?continue.

```text
# after #loginForm submit:
# location.href includes /MicroStrategyLibrary/app?continue
# ol.mstrd-folderPath === 'MicroStrategy Tutorial > Shared Reports > 02_Users > xuyin > report'
# do not assume Home; check breadcrumb before re-walking the tree
```

Evidence: After JSESSIONID-clear + description Save redirected to /auth/ui/loginPage, filling #loginForm as ai-admin-2 landed on /MicroStrategyLibrary/app?continue. Browse Folders was already aria-selected=true, sidebar width 240, breadcrumb 'MicroStrategy Tutorial > Shared Reports > 02_Users > xuyin > report', and the grid still listed CubeReport (description cell empty). No extra folder walk was required.
## Persist loggers that record request postData must skip /auth/login (and any password form POST); otherwise the logger leaks the credential into the unit scratch dump.

```text
page.on('requestfinished', async req => {
  const url = req.url();
  if (/\/auth\/login(?:\?|$)/i.test(url) || /password=/i.test(req.postData() || '')) return;
  /* then record method/url/status/postData for object persist only */
});
```

Evidence: A page.on('requestfinished') persist logger that stored req.postData() for every PUT/PATCH/POST captured the #loginForm submit as POST /MicroStrategyLibrary/auth/login with the password in postData. That value must never be copied into result.json, findings, screenshots, or transcripts.
## Privilege hide-Edit-Description/Rename on a lane already authed as ai-admin-N must block fixture when editor-ineligible is uncreated; do not consume the one login attempt or attest as the eligible lane user.

```text
python3 -c 'import json; from pathlib import Path; d=json.loads(Path("objects_to_create/metadata.json").read_text()); print([p for p in d["environment_prerequisites"] if p["name"]=="editor-ineligible"][0]["created"])'
# => False. Block failure_kind=fixture / DEPENDENCY_BLOCKED. Leave qa-an earlier run-wN open as ai-admin-N.
```

Evidence: objects_to_create/metadata.json environment_prerequisites editor-ineligible has created:false and feasibility.status=unverified. context/environment.json users.default is only mstr1. .env LIBRARY keys are QA_LIBRARY_DEFAULT_URL/USER/PASS plus QA_LANE_1..5_USER/PASS; no editor-ineligible slot. Lane session qa-an earlier run-w3 leftover is signed in as ai-admin-3 on /MicroStrategyLibrary/app (#loginForm absent). Parent addendum forbids substituting ai-admin-3 or consuming the one login attempt.
## Re-login after a seamless Report Editor session timeout restores the unsaved /edit instance via ?continue (Data Retrieval Paused) instead of Library home.

```text
/* after #loginForm submit from a 401'd .../K53--K46/edit */ location.href includes '/edit?continue'; document.querySelector('[data-feature-id=navbar-search-input]') === null; document.querySelector('[data-feature-id=report-authoring-toolbar-resume]') !== null; /* not Library home */
```

Evidence: After the seamless-editor 401 redirected to bare /auth/ui/loginPage (empty search, empty hash), one #loginForm submit as ai-admin-3 rewrote the same tab to https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary/app/B7CA92F04B9FAE8D941C3E9B7E0CD754/0C8EF0EE9F4988A505BC08B2A2E1D2DD/K53--K46/edit?continue title RPT_NormalObjectPrompt. Polled 4 times over ~20s: #loginForm absent, navbar-search-input absent, navbar-account absent, a.mstrd-LibraryNavItem-link navbar-go-to-home present, [data-feature-id=report-authoring-toolbar-resume] aria-label Resume Data Retrieval, body text Data Retrieval Paused, report-authoring-toolbar-save present, vizKey grid rows []. Did not File > Save. Did not click navbar-authoring-enter. Screenshot 008-after-relogin-restored-editor.png.
## Slot-based credentials

Read from env (see SKILL.md § Credential contract). The pattern is the same across all three surfaces — substitute the appropriate prefix:

| Surface | URL var | User var | Pass var |
|---------|---------|----------|----------|
| Library | `QA_LIBRARY_<SLOT>_URL` | `QA_LIBRARY_<SLOT>_USER` | `QA_LIBRARY_<SLOT>_PASS` |
| Webstation | `QA_WEBSTATION_<SLOT>_URL` | `QA_WEBSTATION_<SLOT>_USER` | `QA_WEBSTATION_<SLOT>_PASS` |
| BI Web | `QA_BI_<SLOT>_URL` | `QA_BI_<SLOT>_USER` | `QA_BI_<SLOT>_PASS` |

Example guard (Library, default slot):

```bash
: "${QA_LIBRARY_DEFAULT_URL:?set QA_LIBRARY_DEFAULT_URL}"
: "${QA_LIBRARY_DEFAULT_USER:?set QA_LIBRARY_DEFAULT_USER}"
: "${QA_LIBRARY_DEFAULT_PASS:?set QA_LIBRARY_DEFAULT_PASS}"
```

Missing env vars → stop and escalate. strategy-test never prompts for or persists credentials. (A consumer that dispatches subagents must load the vars for them first — a dispatched agent inherits no environment, so these guards fire on every unit otherwise.)

## `--raw` is MANDATORY on any password fill — without it the CLI prints the password

`playwright-cli fill` echoes the Playwright code it generated, with the filled value inline, into its own stdout — so a unit that never echoes a password still leaks it into its transcript. This is the `fill` command's own output, **not** something `--submit` adds: the bare `fill` used as a submit-fallback echoes it identically. `--raw` suppresses the block entirely and changes nothing else.

```text
# LEAKS — verbatim stdout of `playwright-cli fill '#p' '<pw>' --submit`:
#   ### Ran Playwright code
#   await page.locator('#p').fill('<the real password>');
# SAFE — same effect, no echo:
playwright-cli fill '#loginForm input[name=password]' "$PASS" --submit --raw
```

Measured against playwright-cli v1.60.0-alpha.

**`snapshot` is a SEPARATE leak that `--raw` does not cover.** The accessibility snapshot renders every textbox's current value, `type=password` included, as `- textbox "pass" [ref=e4]: <the real password>` — inline in stdout, or into `.playwright-cli/<page>.yml` when the CLI writes the snapshot to a file. `--raw`, and scoping the snapshot to the form element, both still print it. So **never take a snapshot while a password field is filled**: snapshot BEFORE filling (to get refs), and if a submit fails, clear the field or re-navigate before snapshotting to debug. The documented flow below is already in the safe order.

Also: the keypress command is **`press`**, not `key`. `key` exits 1 with `Unknown command: key`, so a `fill`-then-`key Enter` fallback never submits — see [./waits.md](./waits.md), which recorded this verb trap earlier.

## Default UI flow

The login page UI is the same for Library, Webstation, and BI Web — substitute the appropriate env vars. Example for Library:

```bash
playwright-cli goto "$QA_LIBRARY_DEFAULT_URL"
playwright-cli snapshot
# refs are illustrative — take your own snapshot to get actual ref numbers
playwright-cli fill e5 "$QA_LIBRARY_DEFAULT_USER"
playwright-cli fill e6 "$QA_LIBRARY_DEFAULT_PASS" --submit --raw
```

On success, the target surface home renders and the `JSESSIONID` cookie is set. For Library, the redirect may pass through `/auth/ui/loginPage?applicationId=<id>` when reaching a custom application URL.

## BI Web — license-warning interstitial

In lab and dev environments, BI Web may interpose a license-compliance warning between the login submit and Home (page title still `Login. Strategy`, single visible **Continue** button). Production envs typically skip it. Always dismiss with a tolerant click — skipping leaves the session pinned to the warning page.

```bash
playwright-cli click "button=Login"
# Dismiss the warning if it appears (no-op when production-licensed).
playwright-cli click "button=Continue" 2>/dev/null || true
playwright-cli --raw eval '() => document.title'   # expect "Home. Strategy"
```

## After language change — full re-login required

Changing a user's language preference does NOT take effect until the user signs out and signs back in. See [../domain-skills/library/preferences.md](../domain-skills/library/preferences.md).

## First-run onboarding overlay (new users)

A brand-new user's first login interposes an onboarding carousel that overlays the home and intercepts clicks until dismissed. Dismiss it tolerantly before any home interaction (no-op for already-onboarded users):

```bash
playwright-cli click 'button[class*="OnboardingCarousel"]' 2>/dev/null || true   # the "Skip" button
```

## Home hydrates slowly — poll, don't click immediately

The Library home can take 10–20s to become interactive, and nav controls (e.g. the Account button `[data-feature-id="navbar-account"]`) exist in the DOM **before** their handlers are wired — an early click is a no-op, or a re-render closes a just-opened menu. Wait for the control AND poll the result (e.g. open the Account menu, then confirm the Preferences item `[data-feature-id="account-preferences-select"]` actually appeared) instead of firing clicks back-to-back. See [./waits.md](./waits.md).

## TODO

- [ ] SSO flows (SAML / OIDC) — not yet exercised in this lab.
- [ ] MFA handling — escalate to the user; never guess TOTP codes.

> **Rejected:** a POST `/api/auth/login` fallback for when the UI is unreachable was proposed here and removed — it would bypass the UI-first rule. If the UI login is genuinely broken, escalate; an API-based re-auth is last-resort only and requires explicit user confirmation (see [../SKILL.md](../SKILL.md) § Non-negotiables).
