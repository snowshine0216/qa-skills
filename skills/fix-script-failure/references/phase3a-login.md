---
name: phase3a-login
description: Full login interaction patterns for the VS Code internal browser — credential lookup, form fill, SSO handling, success detection
type: reference
---

# Phase 3a — Login Interaction Patterns

Use `open_browser_page` to open the base URL, then follow these patterns.

## Opening the page

```
open_browser_page(baseUrl)
```

After opening, use `read_page()` to confirm the login form is visible. Look for
`textbox` or `input` elements for username and password.

## Credential lookup

Credentials live in `{wdioRoot}/constants/`. Common files:

- `{wdioRoot}/constants/users.js` or `users.ts`
- `{wdioRoot}/constants/config.js` or `config.ts`

The spec's imports point to the exact constant (e.g. `import { mstrUser, mstrUserPwd } from '../constants/users'`).
Read that file to find the actual username and password strings.

## Form fill — standard login

```js
// 1. Find and fill username
await page.fill('input[name="username"], #username, input[type="text"]', mstrUser);

// 2. Fill password (if non-empty)
await page.fill('input[name="password"], #password, input[type="password"]', mstrUserPwd);

// 3. Submit
await page.click('button[type="submit"], input[type="submit"], button:has-text("Log In")');
```

Use `click_element` or `type_in_page` tools equivalently if `run_playwright_code` is not used.

## SSO / empty password handling

If the password constant is an empty string `""`, the environment uses SSO or
no-password login. In this case:

- Fill only the username field
- Submit immediately — do NOT fill or interact with the password field
- The server will redirect to SSO or auto-authenticate

## Confirming login success

After submit, wait up to 5s for the dashboard or library page to appear.
Signs of success in `read_page()` output:
- Navigation elements: `navigation`, `menubar`, `link "Home"`
- Library grid: `grid`, `list`, `heading "MicroStrategy Library"`
- Absence of the login form fields

If after 5s the login form is still visible, check for an error message element
and report it to the user.

## Common gotchas

| Situation | Handling |
|-----------|----------|
| Login page shows CAPTCHA or 2FA prompt | Screenshot and ask user to complete manually |
| Password field is hidden/disabled (SSO redirect) | Skip password fill entirely |
| Login redirects to a different subdomain | Follow the redirect — `navigate_page` will track it |
| Session already active (page skips login) | Proceed directly to Phase 3b |
| Username field label differs (e.g. "User Name" vs "Username") | Use `read_page()` to find the actual element ref and click by ref |

<!-- Added initial content from fix-script-failure skill authoring -->
