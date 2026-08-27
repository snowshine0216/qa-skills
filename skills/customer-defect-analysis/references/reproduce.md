**Purpose:** Reproduce on the ticket env, then on a healthy in-house project, without leaking passwords or misreading lab limits as product bugs.
**Related:** [../SKILL.md](../SKILL.md), [./jira-comment.md](./jira-comment.md), [../../strategy-test/SKILL.md](../../strategy-test/SKILL.md), [../../playwright-cli/SKILL.md](../../playwright-cli/SKILL.md)

Read strategy-test topics lazily. Do not copy their selectors wholesale.

## Session name ≤ 17 chars (macOS)

A longer `playwright-cli -s=` name registers `status: open` but the control socket never binds. Use a short name:

```bash
SESSION=cda-BCFR-5960   # 14 chars
playwright-cli -s="$SESSION" open --headed
playwright-cli -s="$SESSION" --raw eval '() => 1' >/dev/null
export PLAYWRIGHT_CLI_SESSION="$SESSION"
```

Screenshots:

```bash
KEY=BCFR-5960
playwright-cli screenshot --filename=output/customer-defect-analysis/$KEY/customer-env/repro.png
# in-house:
playwright-cli screenshot --filename=output/customer-defect-analysis/$KEY/inhouse/check.png
```

## BI Web login — `#Uid` / `#Pwd`, `--raw` on password

Ticket env may be BI Web (`/MicroStrategy`). Fields are `input[name=Uid]` / `input[name=Pwd]`, not Library's username/password.

```bash
playwright-cli goto "$CUSTOMER_BI_URL"
playwright-cli fill 'input[name=Uid]' "$CUSTOMER_USER"
playwright-cli fill 'input[name=Pwd]' "$CUSTOMER_PASS" --submit --raw
```

`--raw` is mandatory on any password fill. Without it, playwright-cli echoes the password into stdout.

## License Continue

Lab/dev BI Web may show a license warning after login. Dismiss it or the session stays on the warning page:

```bash
playwright-cli click "button=Continue" 2>/dev/null || true
playwright-cli --raw eval '() => document.title'
```

## Open without data vs Run

Opening a dossier/report **without data** is not a repro of a run-time failure. If the ticket says the object fails when executed, use Run (or the ticket's execute path), not preview-without-data.

## Lab limits are not the product bug

Warehouse **ODBC** timeouts and **I-Server memory** exhaustion on a lab box are environment limits. Record `scopeDomain: environment-config` when evidence ties the failure to those limits. A healthy in-house reproduction rules against a customer-only environment, but product-code versus unsupported capability stays unresolved until authoritative contract evidence is found; it never proves regression history by itself.

## In-house URLs

Resolve in-house hosts from `QA_BI_*` / `QA_LIBRARY_*` or `skills/strategy-test/env.json`. Never hardcode a `tec-l-*` lab host. Did-not-repro is a valid result — screenshot the healthy state.

Topic map when you need selectors or waits: `skills/strategy-test/SKILL.md` (login, named-session, waits, BI Web / Library READMEs).

## Paste-ready in-house steps

`analysis/repro.md` in-house steps must be paste-ready for [jira-comment.md](./jira-comment.md) section 1: env URL, project, user slot, object name/id/folder, numbered steps.

## After a confirmed repro

Stay on the same playwright-cli session and capture requests: [inspect.md](./inspect.md).

When the skill ends without inspect, or after inspect/publish/stop, close the named session (`playwright-cli -s="$SESSION" close`). Do not close-all.
