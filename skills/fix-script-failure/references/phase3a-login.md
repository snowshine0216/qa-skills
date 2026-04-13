---
name: phase3a-login
description: Full login interaction patterns — credential lookup, form fill, SSO handling, success detection. Uses gstack browse ($B) as primary, MCP tools as fallback.
type: reference
---

# Phase 3a — Login Interaction Patterns

Uses gstack browse (`$B`) as the primary browser tool. Each section includes an **MCP fallback** note for environments where `BROWSER_MODE=mcp`.

## Opening the page

```bash
$B goto "$baseUrl"
```

After opening, use `$B snapshot -i` to confirm the login form is visible. Look for
`textbox` or `input` elements for username and password — they appear as `@e` refs.

> **MCP fallback:** `open_browser_page(baseUrl)` then `read_page()` to confirm the login form.

## Credential lookup

Credentials live in `{wdioRoot}/constants/`. Common files:

- `{wdioRoot}/constants/users.js` or `users.ts`
- `{wdioRoot}/constants/config.js` or `config.ts`

The spec's imports point to the exact constant (e.g. `import { mstrUser, mstrUserPwd } from '../constants/users'`).
Read that file to find the actual username and password strings.

## Form fill — standard login

```bash
# 1. Snapshot to find form elements
$B snapshot -i
# Look for @e refs for username input, password input, submit button

# 2. Fill username (use the @ref from snapshot, or CSS selector)
$B fill 'input[name="username"], #username, input[type="text"]' "$mstrUser"

# 3. Fill password (if non-empty)
$B fill 'input[name="password"], #password, input[type="password"]' "$mstrUserPwd"

# 4. Submit
$B click 'button[type="submit"], input[type="submit"]'
# Or click by ref: $B click @e5
```

> **MCP fallback:**
> ```js
> await page.fill('input[name="username"], #username, input[type="text"]', mstrUser);
> await page.fill('input[name="password"], #password, input[type="password"]', mstrUserPwd);
> await page.click('button[type="submit"], input[type="submit"], button:has-text("Log In")');
> ```
> Use `click_element` or `type_in_page` tools equivalently if `run_playwright_code` is not used.

## SSO / empty password handling

If the password constant is an empty string `""`, the environment uses SSO or
no-password login. In this case:

- Fill only the username field
- Submit immediately — do NOT fill or interact with the password field
- The server will redirect to SSO or auto-authenticate

## Confirming login success

After submit, wait up to 5s for the dashboard or library page to appear:

```bash
$B wait --load
$B snapshot -i
```

Signs of success in the snapshot output:
- Navigation elements: `navigation`, `menubar`, `link "Home"`
- Library grid: `grid`, `list`, `heading "MicroStrategy Library"`
- Absence of the login form fields

If after 5s the login form is still visible, check for an error message:

```bash
$B text
# Look for error messages in the page text
```

> **MCP fallback:** `read_page()` after 5s wait. Same success indicators apply.

## Common gotchas

| Situation | gstack browse handling | MCP fallback |
|-----------|----------------------|--------------|
| Login page shows CAPTCHA or 2FA prompt | `$B screenshot /tmp/captcha.png` then `$B handoff "CAPTCHA on login"` — user completes, then `$B resume` | Screenshot and ask user to complete manually |
| Password field is hidden/disabled (SSO redirect) | Skip password fill entirely | Same |
| Login redirects to a different subdomain | `$B goto` will follow redirects automatically | `navigate_page` will track it |
| Session already active (page skips login) | Proceed directly to Phase 3b | Same |
| Username field label differs (e.g. "User Name" vs "Username") | Use `$B snapshot -i` to find the actual `@e` ref, then `$B click @eN` / `$B fill @eN "value"` | Use `read_page()` to find the actual element ref and click by ref |

<!-- Added initial content from fix-script-failure skill authoring -->
