# tec-l-1183620

Shared k3s lab and the default QA environment. `inventory/` is the reusable-object inventory owned by
`strategy-object-inventory` (never edit its shards by hand; see that skill). `archive/` holds the superseded v1
inventory for audit only.

| Surface | URL |
|---|---|
| Library | `https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary` |
| BI Web | `https://tec-l-1183620.labs.microstrategy.com/MicroStrategy` (same accounts as Library) |
| Workstation web | `<Library>/apps/workstation/` (Caches at `#/caches`) |
| Mail sink (Mailpit) | `http://10.23.33.67:8025` |

Credentials live only in the main checkout's gitignored `.env`, referenced by variable name.

## Network

The host is reachable only through the HTTP proxy `http://10.27.7.110:8080`; without it the host times out and
looks powered off. Rule that out before calling anything an outage. Each tool takes the proxy differently:

| Tool | How |
|---|---|
| curl | `-x http://10.27.7.110:8080` |
| Node `fetch` | `HTTPS_PROXY=… NODE_USE_ENV_PROXY=1`, plus `node --use-system-ca` (the MicroStrategy Root CA is in the macOS System keychain; otherwise `SELF_SIGNED_CERT_IN_CHAIN`) |
| newman | `HTTPS_PROXY=…` |
| playwright-cli | `launchOptions.proxy.server` in the `--config` file of the first `open`; mapping env vars alone does not prove the browser used the proxy |

## Shared-environment hazards

- Other teams use this env. Custom applications get deleted by others without notice: re-check that an
  application fixture still exists before each session, and prefer creating it inside the run.
- Lane accounts collect sessions. `ai-admin-1` (`QA_LANE_1`) has hit "Maximum number of interactive session per
  user for project exceeded" in MicroStrategy Tutorial, and those sessions stay open for hours. Every browser or
  REST helper must log out when it finishes.

## Mail sink

Mailpit catches all subscription and notification mail from this env.

- REST: `GET /api/v1/messages?limit=1` (`messages_count`), `GET /api/v1/search?query=to:<addr>`,
  `GET /api/v1/message/<id>` (attachments).
- Subscription Run Now shows no toast. The oracle is the message-count delta (or a recipient- and time-scoped
  search) before and after the run.
- An email subscription reaches Mailpit only through the Webmail device `8D6C107EBD0F46EDB4365991E812C055`. A
  subscription on another Email device delivers nowhere Mailpit can see and yields a false fail.

Recipes and the schedule-boundary timing trap: `skills/strategy-test/domain-skills/library/subscriptions/delivery-oracles.md`.
