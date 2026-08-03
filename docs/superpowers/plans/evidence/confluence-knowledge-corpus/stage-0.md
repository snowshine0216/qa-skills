# Stage 0 evidence — canonical root, config contract, and facets

## Milestone

The default Confluence source resolves from committed configuration without a
root-page CLI argument. Repository-root `knowledge/` is the only runtime
knowledge root. Six structured facet families and deterministic compatibility
tag projection are validated.

## Delivery

- Branch: `codex/confluence-knowledge-corpus-s0`
- PR: [#612](https://github.com/xuyin_mstr/qa-skills/pull/612)
- Target: `main`
- Final merge: `1f1ae8f9296d3ba01a4c1b963457674d9dc42158` on 2026-08-03

## Automated evidence

| Gate | Result |
|---|---|
| Stage 0 config/taxonomy/migration unit tests | 5 files passed; 16 tests passed |
| Strategy-knowledge and retrieval regression | 59 files passed; 426 tests passed |
| `sync-confluence --show-config` | Exit 0; source `cqt-feature-qa`, root `4895441192`, release `26.08` |
| `sync-confluence --root-page-id 123` | Expected exit 1; root IDs reported as config-owned |
| Canonical-root verifier | Valid; 3 artifacts checked; 0 missing, mismatched, or legacy Markdown files |
| CLI router coverage | 1 file passed; 31 tests passed |
| Full repository gate after dependency reconciliation and security review | 17,067 Vitest tests passed; isolation passed; 138 Bats passed; 13 cleanup checks passed |
| Whitespace gate | `git diff --check` exit 0 |

The first full-repository attempt exposed an incomplete local `node_modules`
tree: the already-declared `markdown-it@14.1.0` package was absent. `npm install`
restored seven declared packages without a tracked dependency change. The two
affected run-dashboard suites then passed 91/91, followed by the clean full
repository result recorded above.

Pre-landing review then identified and fixed a nested-credential validation
gap. A red test proved `sync.api_token` was not rejected before the fix; the
recursive validator now rejects credential-like keys at any object depth. The
17,067-test repository result is the post-fix gate.

## Resolved source configuration

```json
{
  "source_id": "cqt-feature-qa",
  "kind": "confluence",
  "space_key": "CQT",
  "root_page_id": "4895441192",
  "pilot_release": "26.08",
  "publish_policy": "approved-only",
  "sync": {
    "page_workers": 4,
    "attachment_workers": 2,
    "xmind_workers": 2
  }
}
```

No credential or local absolute path is stored in the registry.

## Taxonomy review

| User concept | Canonical representation |
|---|---|
| Server | `execution_planes: [server]` |
| iServer | `backend_components: [intelligence-server]` |
| Modeling Service | `backend_components: [modeling-service]` |
| MicroStrategy document | `product_objects: [document]` |
| Attached document file | `source_artifact_kinds: [document-file]` |

Unknown backend mentions remain unmapped for review. The registry accepts only
unique aliases and lifecycle states `active`, `planned`, or `deprecated`.

## Digest-preserving migration

| Legacy artifact | Canonical artifact | SHA-256 |
|---|---|---|
| `skills/strategy-knowledge/knowledge/domain/library-dashboard-text-hyperlink.md` | `knowledge/domain/library-dashboard-text-hyperlink.md` | `a78d6620757d9c9c556f86ebbb9d61ccbc689e7876fe7c543767ce56b2d85b4d` |
| `skills/strategy-knowledge/knowledge/cross_functional/_template.md` | `knowledge/cross_functional/_template.md` | `364282b5ac66201cd6367b70dd354779a19d6cc6cfb707a1643d83337b0db3b9` |
| `skills/strategy-knowledge/knowledge/cross_functional/_template_cross_cut_ac.md` | `knowledge/cross_functional/_template_cross_cut_ac.md` | `f71837a5c28f9465de7bc883a4c97803e0ab817b225eb2002278b1f0aca7da2b` |

Verifier result: `valid: true`, `missing_canonical: []`,
`digest_mismatches: []`, `legacy_remaining: []`.

## Coverage map

- Config ownership: source-registry unit tests plus CLI show/reject/help tests.
- Server/document taxonomy: facet, alias, lifecycle, and compatibility projection tests.
- Canonical root: manifest-backed SHA-256 verifier plus retrieval regression.
- Existing consumers: full strategy-knowledge regression and repository-wide gate.

## Eyeball conclusion

The root is sourced only from committed config; server/service/surface/object
concepts are distinct; all migrated bytes match their recorded digests. No
unresolved Stage 0 evidence item remains.
