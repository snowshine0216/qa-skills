**Purpose:** Logging into MicroStrategy Library / Webstation / BI Web via the login page, using slot-based env credentials from the SKILL.md credential contract.
**Related:** [../SKILL.md](../SKILL.md), [./cdp-attach.md](./cdp-attach.md), [./session-handling.md](./session-handling.md), [../domain-skills/library/preferences.md](../domain-skills/library/preferences.md)

## Slot-based credentials

Read from env (see SKILL.md § Credential contract):

```bash
: "${QA_LIBRARY_DEFAULT_URL:?set QA_LIBRARY_DEFAULT_URL}"
: "${QA_LIBRARY_DEFAULT_USER:?set QA_LIBRARY_DEFAULT_USER}"
: "${QA_LIBRARY_DEFAULT_PASS:?set QA_LIBRARY_DEFAULT_PASS}"
```

Missing env vars → stop and escalate. strategy-test never prompts for or persists credentials.

## Default UI flow

```bash
playwright-cli goto "$QA_LIBRARY_DEFAULT_URL"
playwright-cli snapshot
# refs are illustrative — take your own snapshot to get actual ref numbers
playwright-cli fill e5 "$QA_LIBRARY_DEFAULT_USER"
playwright-cli fill e6 "$QA_LIBRARY_DEFAULT_PASS" --submit
```

On success, the Library home (or the application URL from `/auth/ui/loginPage?applicationId=<id>`) renders and the `JSESSIONID` cookie is set.

## After language change — full re-login required

Changing a user's language preference does NOT take effect until the user signs out and signs back in. See [../domain-skills/library/preferences.md](../domain-skills/library/preferences.md).

## TODO

- [ ] Login API fallback (POST /api/auth/login) when the UI is not reachable — see [../domain-skills/library/api-patterns.md](../domain-skills/library/api-patterns.md).
- [ ] SSO flows (SAML / OIDC) — not yet exercised in this lab.
- [ ] MFA handling — escalate to the user; never guess TOTP codes.
