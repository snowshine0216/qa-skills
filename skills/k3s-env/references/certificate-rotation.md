# k3s certificate rotation

Use this runbook only after the read-only doctor confirms a single-node k3s
host and reports expired or soon-to-expire leaf certificates.

## Why kubeconfig copying is insufficient

k3s client and server leaf certificates normally have a much shorter lifetime
than its CAs. The documented v1.32 behavior automatically renews expired
leaves, or leaves within 90 days of expiry, when K3s starts. K3s v1.34
increased that startup renewal window to 120 days.

The doctor uses 120 days as a proactive fleet-warning policy across supported
versions. On v1.32, `ROTATE_SOON` at 91–120 days does not mean a restart will
renew the leaf yet. Manual `certificate rotate` regenerates certificates and
keys when a complete rotation is required.

When the API server, controller-manager, scheduler, and local kubeconfig all
carry leaves from the same issuance event, they can expire together. Workload
containers may continue serving through containerd while scheduling,
self-healing, and API access are broken.

If `/etc/rancher/k3s/k3s.yaml` and `~/.kube/config` are identical, copying one
over the other preserves the same expired embedded credential.

## Preconditions

- Confirm the exact `tec-l-*` host.
- Obtain approval for roughly 30–90 seconds of control-plane downtime.
- Confirm workload traffic is stable enough for the maintenance window.
- Ensure `sudo` access and sufficient space for a TLS-directory backup.

## Recovery sequence

First inspect the installed K3s version and its certificate state. A controlled
service restart may perform the documented automatic renewal. Use the complete
manual rotation below when the incident requires regenerated certificates and
keys, or when the approved local recovery procedure calls for it.

Run on the k3s node:

```bash
sudo cp -a /var/lib/rancher/k3s/server/tls \
  "/var/lib/rancher/k3s/server/tls.bak-$(date +%F-%H%M%S)"
sudo systemctl stop k3s
sudo /usr/local/bin/k3s certificate rotate
sudo systemctl start k3s
sudo cp /etc/rancher/k3s/k3s.yaml ~/.kube/config
sudo chown "$(id -u):$(id -g)" ~/.kube/config
```

Use the full `/usr/local/bin/k3s` path because `sudo` secure paths may omit it.
The stop → rotate → start order matches the official
[K3s certificate documentation](https://docs.k3s.io/cli/certificate).

## Rotation gotchas

- `k3s certificate rotate` rotates client and server leaf certificates. It is
  not the CA procedure. If the doctor reports `CA_ATTENTION`, do not run this
  leaf recipe as a substitute; follow the official
  [CA rotation procedure](https://docs.k3s.io/cli/certificate#rotating-ca-certificates)
  with datastore backup and cluster-specific review.
- `certificate rotate` moves or removes the old leaf files and regenerates
  them during the next `k3s` start. Missing leaf files between rotate and start
  are expected.
- The TLS directory is root-only. A glob expanded by an unprivileged shell can
  report no files even when they exist. Expand it inside `sudo bash -c`.
- Do not restart repeatedly. One controlled rotate/start is the recovery;
  repeated restarts add downtime without fixing a failed rotation.

## Verify

```bash
sudo systemctl is-active k3s
sudo k3s kubectl get --raw=/readyz
sudo k3s kubectl get nodes
bash skills/k3s-env/scripts/run.sh doctor <host>
```

Inspect all new certificate end dates, not only `client-admin.crt`. Confirm the
doctor returns `VERDICT|HEALTHY`, then verify representative MicroStrategy
workloads and record the next leaf expiry for fleet maintenance.

The TLS backup is the rollback evidence. Keep it until the new control plane
and workloads have been verified.
