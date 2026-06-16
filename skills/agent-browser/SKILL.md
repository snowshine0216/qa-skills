---
name: agent-browser
description: >
  Browser automation skill using the agent-browser CLI (Rust, CDP-based, no Playwright).
  Use this skill whenever you need to: navigate web pages, click elements, fill forms,
  take screenshots, extract page content, automate login flows, or interact with any
  website in a browser. Prefer this over raw shell commands or ad-hoc browser hacks.
  Also use when asked to "open a page", "click a button", "fill in a form",
  "screenshot this URL", "scrape this page", or "automate this website".
allowed-tools: Bash(agent-browser:*)
---

# agent-browser

Fast browser automation CLI for AI agents. Controls Chrome via CDP using a persistent
Rust daemon — no Node.js or Playwright required. Accessibility-tree snapshots with
`@eN` refs give reliable, token-efficient element targeting.

## The core loop

```bash
agent-browser open <url>        # 1. Navigate
agent-browser snapshot -i       # 2. See interactive elements with refs
agent-browser click @e3         # 3. Act on refs
agent-browser snapshot -i       # 4. Re-snapshot after any page change
```

Refs (`@e1`, `@e2`, …) are **assigned fresh on every snapshot** and go stale the
moment the page changes. Always re-snapshot before your next interaction.

## Common commands

```bash
# Navigation
agent-browser open <url>
agent-browser back / forward / reload

# Reading
agent-browser snapshot -i              # interactive elements only (preferred)
agent-browser snapshot -i -u           # include href URLs on links
agent-browser get text @e1             # visible text of element
agent-browser get url                  # current URL
agent-browser get title                # page title

# Interacting
agent-browser click @e1
agent-browser fill @e2 "text"          # clear then type
agent-browser type @e2 " more"         # append without clearing
agent-browser press Enter
agent-browser press Control+a
agent-browser select @e4 "option"
agent-browser check @e3
agent-browser upload @e5 /path/file    # file upload

# Waiting (pick the right one — don't use bare waits)
agent-browser wait @e1                 # until element appears
agent-browser wait --text "Success"   # until text appears
agent-browser wait --url "**/dashboard"
agent-browser wait --load networkidle  # catch-all for SPA nav

# Output
agent-browser screenshot path.png
agent-browser screenshot --full path.png
agent-browser pdf path.pdf

# Cleanup
agent-browser close
agent-browser close --all
```

## When refs don't work

Use semantic locators as fallback (no snapshot required):

```bash
agent-browser find role button click --name "Submit"
agent-browser find text "Sign In" click
agent-browser find label "Email" fill "user@test.com"
agent-browser find placeholder "Search" type "query"
agent-browser find testid "submit-btn" click
```

Or raw CSS as last resort:

```bash
agent-browser click "#submit"
agent-browser fill "input[name=email]" "user@test.com"
```

## Waiting — the most common failure point

After any page-changing action (click, form submit, navigation), pick one:

- Specific element expected: `wait @ref` or `wait --text "..."`
- URL change: `wait --url "**/new-page"`
- General SPA navigation: `wait --load networkidle`

Avoid `wait 2000` (bare milliseconds) except as a last resort — it's slow and flaky.

## Login flow

```bash
agent-browser open https://app.example.com/login
agent-browser wait --load networkidle
agent-browser snapshot -i
# Note refs from snapshot, then:
agent-browser fill @e3 "$APP_USER"
agent-browser fill @e4 "$APP_PASS"
agent-browser click @e5
agent-browser wait --url "**/dashboard"
```

Use environment variables for credentials — never hardcode them.

To persist a session across runs:

```bash
agent-browser state save ./auth-state.json   # save after login
agent-browser state load ./auth-state.json   # restore in next run
```

## Multi-tab workflows

```bash
agent-browser tab new
agent-browser tab list
agent-browser tab 2              # switch to tab 2
agent-browser tab close
```

## Advanced reference

For less common features — network interception, HAR recording, cookies,
geolocation, device emulation, parallel sessions, cloud browsers — read the
built-in skills:

```bash
agent-browser skills get core --full     # full command reference + templates
agent-browser skills get dogfood         # exploratory/QA testing pattern
agent-browser skills get electron        # Electron app automation
agent-browser skills list                # all available skills
```

## MicroStrategy Library context

When automating MicroStrategy Library (`/MicroStrategyLibrary/app`), combine
this skill with `strategy-test` for domain-specific patterns (login flow,
dashboard/report authoring, filter panels, prompt dialogs). Use `agent-browser`
for the raw browser interactions; read `strategy-test` topic files for
MicroStrategy-specific selectors and quirks.

## Quick troubleshooting

| Symptom | Fix |
|---|---|
| Ref not found after click | Re-snapshot — refs go stale on page change |
| Element not interactable | `agent-browser scrollintoview @e1` then retry |
| Page not loaded | `agent-browser wait --load networkidle` |
| Login state lost | Use `state save/load` to persist cookies |
| Wrong element clicked | Use `find role/label/text` instead of ref |
| Daemon not responding | `agent-browser close --all` then retry |
