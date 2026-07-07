**Purpose:** Logging into MicroStrategy Library / Webstation / BI Web via the login page, using slot-based env credentials from the SKILL.md credential contract.
**Related:** [../SKILL.md](../SKILL.md), [./named-session.md](./named-session.md), [./session-handling.md](./session-handling.md), [../domain-skills/library/preferences.md](../domain-skills/library/preferences.md)

> **Non-negotiables:** No REST/`fetch()` without explicit user confirmation. Never `click <x> <y>` (raw-coordinate click crashes the CLI). Pace browser actions 2–4s apart.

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

Missing env vars → stop and escalate. strategy-test never prompts for or persists credentials.

## Default UI flow

The login page UI is the same for Library, Webstation, and BI Web — substitute the appropriate env vars. Example for Library:

```bash
playwright-cli goto "$QA_LIBRARY_DEFAULT_URL"
playwright-cli snapshot
# refs are illustrative — take your own snapshot to get actual ref numbers
playwright-cli fill e5 "$QA_LIBRARY_DEFAULT_USER"
playwright-cli fill e6 "$QA_LIBRARY_DEFAULT_PASS" --submit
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
