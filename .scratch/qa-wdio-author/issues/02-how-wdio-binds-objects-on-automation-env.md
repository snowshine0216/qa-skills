# How do existing WDIO tests bind objects on the Automation environment?

Type: research
Status: resolved
Blocked by:

## Question

How do specs under `/Users/xuyin/Documents/Repository/web-dossier/tests/wdio` bind reports, dossiers, documents, and folders when they run on `u6btx` / `pq2sm`?

Hardcoded Tutorial GUIDs in `constants/`? Name search? Per-env maps? REST lookup? Do those IDs exist on both hypernow images? Can a BCED-5250 item-info Tracer suite reuse already-present Tutorial / Shared Reports objects on `u6btx`, or must the operator supply a bind map?

Do **not** treat QBT shard IDs from `tec-l-1183620` as transferable unless a primary source shows they are. The skill will not create objects.

Cite spec + constants + API helpers + Jenkins `TestURL` defaults.

## Answer

WDIO does not look objects up per environment: specs bake `{projectId, objectId, name}` into `constants/` or spec-local literals, then either open `app/{projectId}/{objectId}` on Jenkins `--baseUrl` or click an already-published Home/Content Discovery tile by name; there is no per-env map. Library Web CI defaults to u6btx and uses Tutorial project `9D8A…` plus names like `Dossier General` and folder path `Shared Reports > _REGRESSION TEST_`. QBT IDs from tec-l-1183620 are not in WDIO and must not transfer. A BCED-5250 Tracer may reuse a standing u6btx WDIO object only if the operator’s Automation user can already see it; otherwise halt for an operator bind map — do not create. Live object presence on u6btx/pq2sm was not verified.

Findings: [02-how-wdio-binds-objects-on-automation-env.md](../research/02-how-wdio-binds-objects-on-automation-env.md) on `research/qa-wdio-author-02-object-binding` (`1adbb44e449a788814aa1b0a7a886a96daa75dca`).
