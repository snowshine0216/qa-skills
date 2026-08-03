# Offline Confluence corpus contract

This contract defines the boundaries shared by `strategy-knowledge`,
`qa-plan-orchestrator`, the evaluation harness, and the knowledge inventory
dashboard.

## Canonical locations

- Runtime knowledge lives only under repository-root `knowledge/`.
- `skills/strategy-knowledge/knowledge/` is a retired legacy location and must
  contain no Markdown artifacts.
- Confluence source definitions live in
  `skills/strategy-knowledge/config/confluence-sources.json`.
- Backend service identities and aliases live in
  `skills/strategy-knowledge/config/backend-components.json`.
- Credentials never live in either registry. They continue to use the shared
  environment/profile loader.

`sync-confluence` resolves its default source and `root_page_id` from the source
registry. A caller may select a configured source but cannot supply a root page
ID directly.

## Three governed lanes

1. The source mirror is immutable, versioned evidence from Confluence and its
   attachments.
2. Production domain, operational, and cross-functional knowledge is published
   only from a digest-bound approved proposal.
3. Golden plans are admitted only after coverage obligations and the normalized
   plan have been adjudicated.

Syncing source evidence does not, by itself, publish production knowledge or
declare a golden plan.

## Structured facets

Facets are orthogonal so a service is not confused with a UI surface:

| Facet | Meaning | Examples |
|---|---|---|
| `execution_planes` | Where behavior executes | `client`, `server`, `api`, `data`, `integration` |
| `client_surfaces` | User-facing entry point | `library-web`, `workstation-native`, `ios` |
| `backend_components` | Server/service ownership | `intelligence-server`, `modeling-service` |
| `product_objects` | Product object under test | `report`, `document`, `dashboard` |
| `quality_dimensions` | Coverage/risk dimension | `functional`, `recovery`, `security` |
| `source_artifact_kinds` | Evidence representation | `confluence-page`, `xmindmark`, `document-file` |

“Server” is therefore an execution plane. iServer and Modeling Service are
backend components. A MicroStrategy document is a product object, while an
attached Word/PDF-like file is a `document-file` source artifact.

The backend registry is intentionally extensible. It validates unique aliases
and lifecycle status (`active`, `planned`, or `deprecated`). Unknown service
mentions are preserved for review and are never silently turned into new IDs.

## Compatibility tags

Structured facets are authoritative. Flat tags are deterministic projections
for current consumers:

- `plane:server`
- `surface:library-web`
- `backend:modeling-service`
- `object:document`
- `quality:recovery`
- `artifact:xmindmark`

Projection uses a stable family order and sorted, de-duplicated values. Existing
legacy flat tags remain readable during migration.

## Stage 0 operator checks

```bash
bash skills/strategy-knowledge/scripts/run.sh sync-confluence --show-config
node skills/strategy-knowledge/scripts/verify-knowledge-root.mjs \
  --evidence output/verification/confluence-corpus/s0/root-migration.json
```

The first command is read-only. Network discovery and mirroring are introduced
by Stage 1 of the approved implementation plan.
