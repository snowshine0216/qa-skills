# API execution

Use this when the approved plan's cases are API, contract, or service cases (surfaces such as `REST API`, `Admin REST API`, `contract`). Everything in the [execution rules](execution-rules.md) still applies; this page only replaces the browser mechanics.

## Before you start

Read the API's topic folder under `skills/strategy-test/domain-skills/` first — for example `library/collaboration/` for comments, discussions and moderation. It holds the auth flow, routes, validation messages, observed response shapes, data-seeding recipes and oracles a previous run already paid for. Check the plan's endpoint list against the server, not only the design page: read the deployed spec (`/api/openapi.json?visibility=all` on Library) and probe each route unauthenticated (a `401` means it exists, a `404` that it does not).

Ask the owner only for what the topic folder and environment cannot give you: accounts, the target objects, the mail sink, and infrastructure access with permission to break it for outage cases.

## Harness

Run the plan in one lane from a small script harness kept in the run folder at `runs/<YYYYMMDD-HHMM>/harness/`, so a reader can replay any case. Split it by responsibility: session/auth, data seeding, independent oracles, a per-case step recorder, and one module per case group. Read credentials from `.env` by variable name; never print a token.

For every planned step the recorder writes `evidence/<TC-NN>/stepNN.json` (request method, URL with the host replaced by `{{library}}`, status, the `x-mstr*` response headers, and body) and appends `Action`, `Expected`, `Actual`, `Outcome`, `Timestamp`, and `Evidence` to `audit/cases/<TC-NN>.md`. An unreachable variant is recorded as a `gap` step, not skipped silently.

## Data

Create every delete target fresh inside its case, on disposable containers (for example a synthetic dashboard ID), so pre-existing user content is never touched and cases never depend on each other's deletes. Tag every created record with the issue key and a timestamp so stray fixtures can be found and removed. Never call a bulk delete endpoint on a shared environment, not even to test its guard.

## Oracles

Never let the API under test be its own only witness. Prove each mutation with an independent oracle: the database row counts (topic, children and notifications), the mail sink (correlated by a unique note, re-read after a pause to catch duplicates, polled for the full window to prove no mail), and what the affected user would see (for example the notification feed at sign-in).

## Reproduction

A fresh session for the reproduction gate means: log out the API session, log in again, and replay the written steps verbatim. Race conditions get three independent tries with fresh data each time; report `Seen N of M` honestly when a race is intermittent.

## Outage cases

Inject one fault at a time, restore it in a `finally` block before anything else runs, wait until the service answers normally, and only then check that the target survived and no notification was sent. Record the exact status, body and error header seen during each outage.

## Knowledge capture

At the end of the run, append every durable API fact you had to discover (auth quirk, route, validation message, payload rule, oracle recipe) to `skills/strategy-test/drafts/inbox.md` with `type: api`, or promote it directly into the API's topic file when you own the consolidation. Product defects stay in `findings/`; the topic file records how the API behaves, with the build it was observed on.
