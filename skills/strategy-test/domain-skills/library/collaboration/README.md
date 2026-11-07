**Purpose:** Library collaboration (comments, discussions, notifications) — index. Start here, then
read only the sub-topic your task touches. Built from the BCIN-10482 moderation API run on
tec-l-1183620 (Library 11.6.1200.00327, Collaboration Server image 11.6.1200.00033), 2026-11-07.

**Related:** [../README.md](../README.md), [../api-patterns.md](../api-patterns.md), [../subscriptions/delivery-oracles.md](../subscriptions/delivery-oracles.md), [../../../interaction-skills/session-handling.md](../../../interaction-skills/session-handling.md)

## Topic map

| file | read it when |
|---|---|
| [moderation-api.md](moderation-api.md) | you call the moderation (purge) REST API: routes, parameters, validation messages, observed response shapes |
| [socket-seeding.md](socket-seeding.md) | you need comments, discussions or topics as test data — there is no REST create API |
| [oracles.md](oracles.md) | you must prove a delete really cascaded, a notification was or was not sent, or what an email looked like |
| [outage-injection.md](outage-injection.md) | you need the Library server, Collaboration Server or collaboration database down on purpose (k3s envs) |
| [postman/README.md](postman/README.md) | a person wants to test the API by hand: Postman collection + environment, which folders change data, how to seed |

## Orientation

- **Two transports.** Library talks to the Collaboration Server over **socket.io** for every
  create/read/delete a user does in the comments or discussion panel. The moderation (admin) API is
  **REST**, reached only through the Library proxy `{{library}}/api/mstrServices/collabServerSettings/...`.
- **Topic = container.** A *public topic* holds the comments of one dashboard; a *discussion* is a
  private topic with members. Both live in `mstr_collab.topics`; messages live in `mstr_collab.comments`.
- **`dashboardId` / `topicDssId` format is `<projectId>:<dashboardId>`** — the two IDs from the Library
  URL `{{library}}/app/<projectId>/<dashboardId>/...` joined by a colon. `B7CA92F04B9FAE8D941C3E9B7E0CD754`
  is the MicroStrategy Tutorial project.
- **Build a harness, not a browser run.** For an API-only plan, drive REST with `fetch` and seed with
  `socket.io-client`; keep the harness in the run folder (`runs/<id>/harness/`) so a reader can replay it.
  The BCIN-10482 harness is the reference implementation:
  `output/qa-test-run/BCIN-10482/runs/20261107-1002/harness/` in the primary checkout.

## Accounts seen on tec-l-1183620

- `xuyin` (blank password) has Administer Environment and can call the moderation proxy, but is refused
  `comment.new` (`Access Denied: user does not have the privileges.`) — seed content as another user.
- `mstr1` / `123456` can create comments and discussions; its default email address is
  `xuyin@microstrategy.com`, so moderation emails for `mstr1` arrive addressed to that mailbox in Mailpit.
