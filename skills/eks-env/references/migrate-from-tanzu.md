# migrate-from-tanzu.sh — Tanzu → EKS migration

Migrates a MicroStrategy environment from a Tanzu TKGS cluster to the on-prem
EKS Anywhere cluster. Default mode merges only `configOverride.properties`;
full mode covers the whole library + web persisted-files surface.

## Prerequisites

1. The EKS `MstrEnvironment` already exists and is at least `RUNNING` (or
   `SERVICE_DISRUPTION` for unrelated reasons — Library + biweb pods
   themselves must be `Running`).
2. You have authenticated to all relevant tanzu clusters via `login_auto`
   (in `~/.zshrc`) and the matching EKS kubeconfig is in `~/Documents/Repository/eks/`
   (convention: `~/Documents/Repository/eks/<eks_namespace>.kubeconfig`).
3. The alias has an entry in `skills/eks-env/scripts/migration-config.json`.

## Quick start

```bash
# Default — only configOverride.properties; safe + fast
eks-migrate jlonq

# Preview without pushing
eks-migrate jlonq --dry-run

# Full migration
eks-migrate jlonq --mode full

# Unattended (no y/N prompt; still snapshots EKS-current first)
eks-migrate jlonq --yes
```

## What gets created

```
output/eks-env/migration-tanzu-to-eks/<alias>/
  progress.md                          # final stage-level report
  migration.log                        # full chatter
  .stages.tsv                          # ledger feeding progress.md
  tanzu-source/configOverride.properties
  eks-current/configOverride.properties
  eks-current/configOverride.properties.b64    # for one-line rollback
  configOverride.properties.merged
  manifest.tsv                         # full mode only
  eks-backup-libweb-<ts>.tar.gz        # full mode only
```

## Auto-merge rules (`configOverride.properties`)

1. Start from tanzu source.
2. Replace `mci-<alias>-dev-` → `mstr-env-<eks-env-id>-`. Public DNS
   (`mci-<alias>-dev.hypernow…`) is preserved because it uses `.`, not `-`.
3. Force-overwrite EKS-side secrets from `eks-current`:
   `iserver.trustToken`, `identityToken.secretKey`, `trustStore.passphrase`.
4. Abort if any of those secrets is missing on either side.
5. Abort if merged file size < 0.5 × tanzu source.

## Rollback

The footer of `progress.md` always contains a copy-pasteable rollback
command using the EKS-current snapshot. Run it and `kubectl rollout restart`
the Library deployment to revert.

## Adding a new alias

Append a block to `skills/eks-env/scripts/migration-config.json`:

```json
"newalias": {
  "tanzu_context": "tkgs-cluster-X",
  "tanzu_namespace": "mstr-env-mci-newalias-dev",
  "eks_kubeconfig": "~/Documents/Repository/eks/env-XYZ.kubeconfig",
  "eks_namespace": "env-XYZ",
  "dns": "mci-newalias-dev.hypernow.microstrategy.com"
}
```

The EKS env-id is discovered at runtime — no entry needed.

## Known limits

- Static asset trees (`images/`) are skipped by default in full mode because they exceed
  istio's ~67 MB stdout truncation. Enable via `--include-images-plugins` if you need them.
- **Plugin directories** (`/usr/local/tomcat/webapps/0/plugins/`) **are now copied
  automatically in full mode** (phase 5b) — one subdirectory at a time to stay under the
  istio limit. Plugins land in the freshly-restarted library and biweb pods after the
  rollout phases (5/5a). They live in the container FS so they will be lost on the next
  pod replacement (upgrade, node recycling).
- Host-specific files (`AdminServers.xml`, `i-server_nodes.properties`,
  `OidcConfig.json`) are pulled to `tanzu-source/` for human review but
  the EKS values are kept (decided per jlonq + pkb3f).
- Smoke test gates on DNS having cut over. If DNS hasn't, smoke check 1
  fails — re-run after DNS update.

## Persisted-file coverage (full mode)

Full mode copies all files listed in the [Library/Web Container Persisted
Files Location](https://microstrategy.atlassian.net/wiki/spaces/~jchen/pages/5215781807)
Confluence page, **including**:

- **SAML** — `web/webapps/web-wa-default/WEB-INF/classes/resources/SAML/`
  (IDPMetadata.xml, MstrSamlConfig.xml, SamlKeystore.jks, SPMetadata.xml, custom/)
  — phase 4a (manifest)
- **Auth** — `web/webapps/web-wa-default/WEB-INF/classes/auth/` (OidcConfig.json, custom/)
  — phase 4a (manifest)
- **Token files** — `web/webapps/web-wa-default/persist/*.token`
  — phase 4d (glob copy; skipped gracefully when none present)
