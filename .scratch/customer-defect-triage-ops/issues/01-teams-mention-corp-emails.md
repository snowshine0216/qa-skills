# Which corp emails do Teams mentions use for sxiong, yaolli, and live-roster QEs?

Type: research
Status: resolved
Blocked by:

## Question

Teams `@` tags in this repo already use corp email as `mentioned.id` (`lib/teams/mentions.mjs` `createMentionEntity(email, displayName)` → `<at>email</at>`). Customer Defect Triage operator-directory, eligible-roster, and live-eligible-roster have **no** email fields; journal sanitizer forbids `email`.

What is the corp email for:

- CSS-leads `sxiong` (Shuai) and `yaolli` (Yaoli)
- every other live-roster QE that can appear as `proposedQePOC` at ≥ 80% (`lizhu`, `pchen`, `xuyin`, `xuezhang`, `bxu`, `yatong`, `yihu`, `miyan`, `bizhu`, `shuanwang`, `nwang`)

Primary sources only: Jira user search (`skills/jira-cli` / `jira-user-lookup.sh` `emailAddress`), existing approved directories, or operator-confirmed records. Do not invent `@microstrategy.com` from username. Record missing/null emails as missing — Incoming Webhooks cannot mention without an email.

Account IDs are in `skills/customer-defect-triage/scripts/lib/owner/candidateUniverse.mjs` plus live `nwang` `5c044c2fd8fae3561c1966c0`.

## Answer

Every live-roster account has a non-empty Jira `emailAddress`. None missing. Teams Incoming Webhooks mention by that corp email as `mentioned.id`; Jira accountId cannot mention. Bind `pchen`, `yihu`, and `nwang` by accountId (username search is ambiguous). Do not put emails on operator-directory or the journal.

| Roster | Email |
|---|---|
| `sxiong` | `sxiong@microstrategy.com` |
| `yaolli` | `yaolli@microstrategy.com` |
| `lizhu` | `lizhu@microstrategy.com` |
| `pchen` | `pchen@microstrategy.com` |
| `xuyin` | `xuyin@microstrategy.com` |
| `xuezhang` | `xuezhang@microstrategy.com` |
| `bxu` | `bxu@microstrategy.com` |
| `yatong` | `yatong@microstrategy.com` |
| `yihu` | `yihu@microstrategy.com` |
| `miyan` | `miyan@microstrategy.com` |
| `bizhu` | `bizhu@microstrategy.com` |
| `shuanwang` | `shuanwang@microstrategy.com` |
| `nwang` | `nwang@microstrategy.com` |

Entra UPN was not verified for `bxu`, `yatong`, `yihu`, `miyan`, `bizhu`. If Jira mailbox ≠ Entra UPN, the mention renders as plain text.

Findings: [01-teams-mention-corp-emails.md](../research/01-teams-mention-corp-emails.md) on `research/cdt-ops-01-mention-emails` (`cf5da2fae89047fd929496b3ef4189c67c8ca309`).
