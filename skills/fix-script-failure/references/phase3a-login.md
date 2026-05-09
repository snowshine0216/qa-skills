---
name: phase3a-login
description: Full login interaction patterns — credential lookup, form fill, SSO handling, success detection. Uses playwright-cli via CDP attachment.
type: reference
---

# Phase 3a — Login Interaction Patterns

> **FALLBACK ONLY.** Default Phase 3 uses WDIO replay (see `phase3-wdio-replay.md`).
> Use this only when WDIO replay can't even reach login (LOGIN_ERROR or env-cred missing).

Uses `playwright-cli` attached to the user's running Chrome via CDP. Attach first:

```bash
playwright-cli attach --cdp=chrome
```

## Opening the page

```bash
playwright-cli goto "$baseUrl"
```

After opening, use `playwright-cli snapshot` to confirm the login form is visible.

## Credential lookup

Credentials live in `{wdioRoot}/constants/`. Common files:

- `{wdioRoot}/constants/users.js` or `users.ts`
- `{wdioRoot}/constants/config.js` or `config.ts`

The spec's imports point to the exact constant (e.g. `import { mstrUser, mstrUserPwd } from '../constants/users'`).
Read that file to find the actual username and password strings.

## Form fill — standard login

```bash
# 1. Snapshot to find form elements
playwright-cli snapshot
# Look for username input, password input, submit button

# 2. Fill username
playwright-cli fill 'input[name="username"], #username, input[type="text"]' "$mstrUser"

# 3. Fill password (if non-empty)
playwright-cli fill 'input[name="password"], #password, input[type="password"]' "$mstrUserPwd"

# 4. Submit
playwright-cli click 'button[type="submit"], input[type="submit"]'
```

## SSO / empty password handling

If the password constant is an empty string `""`, the environment uses SSO or
no-password login. In this case:

- Fill only the username field
- Submit immediately — do NOT fill or interact with the password field
- The server will redirect to SSO or auto-authenticate

## Confirming login success

After submit, snapshot to check for successful login:

```bash
playwright-cli snapshot
```

Signs of success:
- Navigation elements: `navigation`, `menubar`, `link "Home"`
- Library grid: `grid`, `list`, `heading "MicroStrategy Library"`
- Absence of the login form fields

If the login form is still visible, check for an error message:

```bash
playwright-cli eval '() => document.body.innerText'
```

## Common gotchas

| Situation | Handling |
|-----------|----------|
| Login page shows CAPTCHA or 2FA prompt | `playwright-cli screenshot /tmp/captcha.png`, then ask user to complete manually |
| Password field is hidden/disabled (SSO redirect) | Skip password fill entirely |
| Login redirects to a different subdomain | `playwright-cli goto` follows redirects automatically |
| Session already active (page skips login) | Proceed directly to Phase 3b |
| Username field label differs | Use `playwright-cli snapshot` to identify the actual selector, then fill |

<!-- Updated to use playwright-cli instead of gstack browse -->
