**Purpose:** Reproduce on the ticket env, then on a healthy in-house project. Record the lab URL/project in reproduction notes and Jira Environment. Keep login passwords out of comments, notes, JSON, network and console files; resolve credentials privately from the environment. Do not misread lab limits as product bugs.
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

## In-house environment and object selection

Use environment ID `tec-l-1183620` by default. An operator may explicitly override the ID, but must resolve its actual host, project, and credentials from `QA_BI_*` / `QA_LIBRARY_*` or `skills/strategy-test/env.json`. Record the lab URL/project in reproduction notes and Jira Environment. Keep login passwords out of comments, notes, JSON, network and console files; resolve credentials privately from the environment. Did-not-repro is a valid result — screenshot the healthy state.

After each real login, persist a `logins` row in `analysis/repro-status.json` (`env`, `url`, `project`, `user` — never password).

Judge inventory adequacy and the in-house fixture against the
**customer-complaint contract**, not TSE reconstruction steps. A Category-trend
control of a Date-trend customer object is a control, not the fixture. Confirmed
reproduction requires every load-bearing dimension — including v2 `surface` and
`objectKind` — to match the locked primary; a load-bearing mismatch is
nearby-split and does not start RCA. Consumption field-group Submit against an
authoring-grid editor contract is nearby-split.

Authoring-editor product defects stay `reproduce-and-diagnose` on the editor
surface. The live action is the editor action named in `lock.primary`
(Transaction Conditions Required vs Disable), not Presentation-mode Submit.
`artifact-only` remains customer-configuration / native-mobile skip only.

Before creating or importing any fixture, derive search keywords, object type, and feature capability from the ticket and attachment review, then query the object inventory:

```bash
ENV_ID="${CDA_ENV_ID:-tec-l-1183620}"
bash skills/strategy-object-inventory/scripts/run.sh query \
  --env-id "$ENV_ID" --keywords '<ticket-derived keywords>' --type '<object type>'
```

Persist `analysis/object-selection.json` with every effective query input: environment ID, normalized keyword terms, `type`, optional single `feature`, and the effective limit (`20`, the CLI default). The inventory CLI has no capability filter; keep required capabilities in `criteria` and assess them against each returned row. For a selected reusable object, add `adequacyRationale` as `{ "statement": "...", "evidence": ["ticket/..." ] }`: the statement must explain adequacy and every evidence locator must resolve under the run. For `outcome: "no-match"`, do not add that field. Reuse an adequate match. Creation/import is allowed only after that recorded miss; preserve the normal inventory `record` or `sync-run` flow for any newly created object.

Topic map when you need selectors or waits: `skills/strategy-test/SKILL.md` (login, named-session, waits, BI Web / Library READMEs).

## Paste-ready in-house steps

`analysis/repro.md` in-house steps must be paste-ready for [jira-comment.md](./jira-comment.md) Environment and Steps to reproduce: env URL, project, object name/id/folder and numbered steps. Usernames are optional; never password.

## Confirm gate

Write `analysis/repro.md` and ask the human to confirm with `reproduced` / `yes`.
The confirm prompt must quote `lock.primary` (`surface`, `objectKind`, `symptom`)
verbatim. `reproduced` / `yes` applies only to that statement. Do not ask whether a secondary observation matches the ticket. This is the reproduce.md confirm
gate, not the publish `approve` gate.

## After a confirmed repro

Stay on the same playwright-cli session and replay the same failing action with network and console hooks already installed: [inspect.md](./inspect.md). A confirmed reproduction whose load-bearing dimensions — including v2 `surface` and `objectKind` — are equivalent to the locked primary is the only condition that starts diagnosis-only RCA; it does not prove product scope, regression, or an introducing change. Nearby-split cannot start RCA.

When the skill ends without inspect, or after inspect/publish/stop, close the named session (`playwright-cli -s="$SESSION" close`). Do not close-all.
