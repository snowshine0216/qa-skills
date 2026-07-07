# Backup Environment to S3

Creates an `MstrBackup` custom resource to back up an environment to S3-compatible storage.

## Prerequisites

- S3-compatible endpoint with valid credentials (Access Key + Secret Key)
- Target bucket and folder path in S3
- Network access from the cluster to the S3 endpoint

## Credentials & Config

Set these environment variables before running the script:

```bash
export BACKUP_ACCESS_KEY='YOUR_ACCESS_KEY'
export BACKUP_SECRET_KEY='YOUR_SECRET_KEY'
# Optional (script has defaults):
export BACKUP_S3_ENDPOINT='https://s3.us-east-1.amazonaws.com'
export BACKUP_S3_BUCKET='mci-dev-backups'
```

Or pass them inline:

```bash
BACKUP_ACCESS_KEY='...' \
BACKUP_SECRET_KEY='...' \
BACKUP_S3_ENDPOINT='...' \
BACKUP_S3_BUCKET='...' \
bash eks-backup-to-s3.sh o2fz9
```

**Defaults and credentials behavior:**
- **Default values (no need to pass every time):**
  - `BACKUP_S3_ENDPOINT=https://s3.us-east-1.amazonaws.com`
  - `BACKUP_S3_BUCKET=mci-dev-backups`
  - You can override either one only when needed
- **First run (secret doesn't exist):** `BACKUP_ACCESS_KEY` and `BACKUP_SECRET_KEY` are required
- **Subsequent runs (if secret already exists):** You can omit the credentials and reuse the existing secret
  ```bash
  # After first setup, no S3 vars needed in normal case:
  bash eks-backup-to-s3.sh o2fz9

  # Special case: override default S3 endpoint/bucket:
  BACKUP_S3_ENDPOINT='...' \
  BACKUP_S3_BUCKET='...' \
  bash eks-backup-to-s3.sh o2fz9
  ```
- You can override credentials by providing new ones (checks will detect the difference and update the secret)

## Script: scripts/backup-to-s3.sh

The script ships in the repo at **`skills/eks-env/scripts/backup-to-s3.sh`** — run
it there, do not re-embed a copy here. It resolves aliases through the shared
`scripts/resolve-ns.sh` (all 22 aliases) and reads kubeconfigs from `EKS_DIR`
(default `/Users/xuyin/Documents/Repository/eks`; override with the env var).

**Key behavior:**
- **First run:** Checks if the `s3-credentials` secret exists; if not, requires `BACKUP_ACCESS_KEY` and `BACKUP_SECRET_KEY` to create it
- **Subsequent runs:** If the secret exists, credentials can be omitted — the script reuses the existing secret
- **Credential override:** Providing new credentials detects the difference and updates the secret
- Generates a unique backup YAML with timestamp and applies the `MstrBackup` custom resource

Check progress after submitting:

```bash
kubectl get mstrbackup -n <namespace>
kubectl describe mstrbackup <backup-name> -n <namespace> | grep -E 'Backup Status|Handler Job Name|Backup Job Name:' -A 2
```

## Usage

### Setup (one-time - first run only)

On the first backup for an environment, provide credentials:

```bash
BACKUP_ACCESS_KEY='YOUR_ACCESS_KEY' \
BACKUP_SECRET_KEY='YOUR_SECRET_KEY' \
bash skills/eks-env/scripts/backup-to-s3.sh o2fz9
```

Or add to `~/.zshrc` for reuse:

```bash
cat >> ~/.zshrc << 'EOF'
# Backup to S3
export BACKUP_ACCESS_KEY="YOUR_ACCESS_KEY"
export BACKUP_SECRET_KEY="YOUR_SECRET_KEY"
# Optional override (defaults are already built in):
# export BACKUP_S3_ENDPOINT="https://s3.us-east-1.amazonaws.com"
# export BACKUP_S3_BUCKET="mci-dev-backups"
EOF

source ~/.zshrc
```

### Run backup

**Subsequent runs (credentials already in secret):**

```bash
# After first setup, just run directly (uses defaults):
bash skills/eks-env/scripts/backup-to-s3.sh o2fz9

# Special case: override default S3 settings:
BACKUP_S3_ENDPOINT='https://s3.us-east-1.amazonaws.com' \
BACKUP_S3_BUCKET='mci-dev-backups' \
bash skills/eks-env/scripts/backup-to-s3.sh o2fz9

# Or if you sourced ~/.zshrc, just run:
eks-backup o2fz9
eks-backup u6btx
eks-backup pq2sm
```

**Override credentials (if needed):**

```bash
# Provide new credentials to update the existing secret:
BACKUP_ACCESS_KEY='NEW_KEY' \
BACKUP_SECRET_KEY='NEW_SECRET' \
BACKUP_S3_ENDPOINT='https://s3.us-east-1.amazonaws.com' \
BACKUP_S3_BUCKET='mci-dev-backups' \
bash skills/eks-env/scripts/backup-to-s3.sh o2fz9
```

## Monitor progress

After submitting the backup, watch its status:

```bash
export KUBECONFIG=/Users/xuyin/Documents/Repository/eks/env-bbgp86oxt9myb7h9.kubeconfig

# List all backups in namespace
kubectl get mstrbackup -n env-bbgp86oxt9myb7h9

# Watch a specific backup
kubectl get mstrbackup backup-env-bbgp86oxt9myb7h9-<timestamp> -n env-bbgp86oxt9myb7h9 -w

# View details and status
kubectl get mstrbackup backup-env-bbgp86oxt9myb7h9-<timestamp> -n env-bbgp86oxt9myb7h9 -o yaml

# Check field: status.backupStatus
# Possible values: BACKING_UP, SUCCESS, FAILED, ERROR

# View recent namespace events
kubectl get events -n env-bbgp86oxt9myb7h9 --sort-by=.lastTimestamp | tail -n 40
```

Example output progression:

```
kubectl describe mstrbackup backup-env-bbgp86oxt9myb7h9-20260508113302 -n env-bbgp86oxt9myb7h9

Status:
  Backup Job ID:    b14f0ea5-3da2-49e4-aba1-51c9faa20379
  Backup Job Name:  mstr-env-1teh4-backup-b14f0ea5-3da2-49e4-aba1-51c9faa20379
  Backup Status:    BACKING_UP → SUCCESS
  Backup Result:
    File Path:      /opt/mstr/mstrbak-service/mstr-env-1teh4-iserver-0-2026-05-08-03_34_48.327155.tar.gz
  Handler Job Name: mstr-env-1teh4-handler-b14f0ea5-3da2-49e4-aba1-51c9faa2037kzrts
```

## Troubleshooting

### ErrImagePull / ImagePullBackOff

**Symptom:** Handler pod fails with `Failed to pull image "s3cmd:arch-stable"`.

**Fix:** Do not set custom image/imageRegistry in presetSettings. The script omits these fields to use the operator's default handler image.

### Webhook rejection: "Backup is in process, skip operation"

**Symptom:** Applying second backup YAML fails with admission webhook error.

**Fix:** Wait for the first backup to complete (BACKING_UP → SUCCESS/FAILED), then submit the new one. Or delete the old backup CR:

```bash
kubectl delete mstrbackup <name> -n <namespace> --wait=true
```

### Unknown field warnings

**Symptom:** Warning: `unknown field "spec.backupTemplate.fileHandler.presetSettings.bucket"`.

**Fix:** The script does not include a `bucket` field (it goes into the `url` instead). This warning can be ignored if it was already in place from a prior schema change.

### Backup stays BACKING_UP indefinitely

**Symptom:** `status.backupStatus` remains `BACKING_UP` for >30 min.

**Fix:** Check backup pod logs:

```bash
export KUBECONFIG=/Users/xuyin/Documents/Repository/eks/<namespace>.kubeconfig
kubectl logs -n <namespace> -l app.kubernetes.io/name=mstrbak-service -f --tail=100
```

Common causes:
- Network connectivity to S3 endpoint (firewall/routing)
- S3 credentials are expired or have insufficient permissions
- Bucket path does not exist or not writable

### S3 credential validation

After submitting a backup, the handler job runs and attempts to upload to S3. Check handler job logs:

```bash
kubectl logs job/mstr-env-1teh4-handler-<job-id> -n <namespace> -f
```

Example success log:
```
Uploading mstr-env-1teh4-iserver-0-2026-05-08-03_34_48.327155.tar.gz to s3://mci-dev-backups/env-bbgp86oxt9myb7h9/
Upload complete: https://s3.us-east-1.amazonaws.com/mci-dev-backups/env-bbgp86oxt9myb7h9/mstr-env-1teh4-iserver-0-2026-05-08-03_34_48.327155.tar.gz
```

## Alternative: upload with your local AWS SSO session (`backup-sso-s3.sh`)

The flow above relies on the operator's **in-cluster handler job**, which ships
the tarball using a **static** `ACCESS_KEY`/`SECRET_KEY` stored in the
`s3-credentials` secret. That cannot use AWS SSO temporary credentials — they
require a session token and expire hourly — and there is no place to inject one
into the handler secret.

When you authenticate locally with `aws sso login`, use `backup-sso-s3.sh`
instead. It keeps the heavy tarball creation in the cluster and uploads with your
SSO identity — but the data transfer runs **cluster → S3**, not through your
machine, because a `kubectl exec ... cat` of a multi-GB tarball truncates near the
end. Verified flow (pq2sm + u6btx, 2026-06-08):

1. Preflight — `aws sts get-caller-identity` and `aws s3 ls s3://<bucket>/` must
   succeed, so the run fails fast if the SSO session is missing/expired.
2. Submit a **fileHandler-less** `MstrBackup` (`spec.backupTemplate: {}`). With no
   handler the terminal status is `SUCCEEDED` and no `s3-credentials` secret is
   needed. **Observed:** `status.backupResult.filePath` is **empty**, and the
   tarball is **not** placed in `ContainerState/backup.tar.gz`. It stays in a
   per-run working dir on the shared NFS PVC:
   `<pvc>/<release>/logs/mstrbak-service/<backup-pod>/<release>-iserver-0-<ts>.tar.gz`.
   The backup Job pod ends `Completed` (cannot be `exec`'d).
3. Spawn a **read-only helper pod** that mounts the env NFS PVC. It reuses the
   backup Job pod's image (the `mstrbak-service` image — ships `python3`+`boto3`)
   and pull secret, disables istio injection, and **omits `fsGroup`** (an
   `fsGroup` on a large NFS PVC triggers a slow recursive ownership change of the
   whole env — use `fsGroupChangePolicy: OnRootMismatch` and a world-readable
   644 tarball instead).
4. Locate the newest `*-iserver-0-*.tar.gz` under the per-run logs dir, verify its
   mtime ≥ submit time (refuse a stale tarball), read `env_name` from the adjacent
   `mstrbak_backup_summary.json`, and run `gzip -t` for integrity.
5. **boto3 multipart upload from the pod** to `s3://<bucket>/<env_name>/<object>`
   using your exported SSO credentials (`aws configure export-credentials`),
   then verify the uploaded `ContentLength` equals the source size.
6. Delete the helper pod and (unless `--keep-cr`) the `MstrBackup` CR.

```bash
aws sso login                         # establish the local session
eks-backup-sso pq2sm                  # -> s3://mci-dev-mstrbak/mci-pq2sm-dev/mci-pq2sm-dev-iserver-0-<ts>.tar.gz
# or
bash skills/eks-env/scripts/backup-sso-s3.sh pq2sm \
  --s3-url s3://mci-dev-mstrbak/mci-pq2sm-dev/
```

Options / env:

| Flag / env | Default | Purpose |
|---|---|---|
| `--s3-url s3://bucket/prefix/` | — | Exact destination prefix; the object name is appended. Overrides bucket+env_name. |
| `--bucket NAME` / `BACKUP_S3_BUCKET` | `mci-dev-mstrbak` | Bucket when no `--s3-url`; folder defaults to `env_name`. |
| `--region` / `BACKUP_S3_REGION` | `us-east-1` | AWS region for the boto3 client. |
| `--image <img>` | (from backup Job pod) | Helper-pod image override if the Completed backup pod is already gone. |
| `--keep-cr` | (deletes CR) | Retain the `MstrBackup` CR after upload. |

**Notes:**
- A fileHandler-less backup is accepted **even when the env is in
  `SERVICE_DISRUPTION`** (e.g. a USL coordinator CrashLoop) as long as iserver-0
  is healthy — the metadata/iServer/DB components back up independently of USL.
- The on-PVC tarball is named after the pod (`<release>-iserver-0-<ts>.tar.gz`);
  the upload renames it to the `env_name` convention
  (`<env_name>-iserver-0-<ts>.tar.gz`) so it sits beside what the static-secret
  handler produces.
- The transfer goes cluster → S3 (one hop), uses your own SSO identity, and is
  size-verified end to end. The helper pod mounts the PVC **read-only**.

## Important notes

- **Backup name collision**: The script generates a unique name with timestamp (`backup-<namespace>-<YYYYMMDDHHMMSS>`) to avoid conflicts.
- **S3 path format**: Use `s3://bucket/namespace/` (trailing slash optional; script normalizes to with slash).
- **Credentials behavior**: After the first backup for an environment:
  - Secret is stored in the target namespace
  - Subsequent runs don't require credentials if you omit `BACKUP_ACCESS_KEY` and `BACKUP_SECRET_KEY`
  - You can rotate credentials by providing new ones
  - The secret persists across cluster operations but **not** across namespace recreation
- **Backup components**: By default, the backup includes iServer data, databases, and persistent volumes. Configuration is controlled by the `MstrBackupTemplate` referenced in the backup spec.
- **Retention**: S3 objects are not auto-deleted; manage retention via S3 lifecycle policies or manual cleanup.
