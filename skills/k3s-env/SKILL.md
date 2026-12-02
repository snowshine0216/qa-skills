---
name: k3s-env
disable-model-invocation: true
description: "Diagnose single-node MicroStrategy k3s hosts: service and API readiness, expired kubeconfig credentials, and control-plane certificates."
version: 0.1.0
command: bash skills/k3s-env/scripts/run.sh
---

# Single-node k3s environment operations

Use this skill for MicroStrategy hosts that run k3s directly. These hosts do
not have an EKS Anywhere `MstrEnvironment` CR or a namespace kubeconfig under
the EKS inventory.

## Scope check

Before changing context or restarting anything:

```bash
bash skills/k3s-env/scripts/run.sh doctor <tec-l-host>
```

If the target exposes `MstrEnvironment` resources on the internal EKS API,
stop and use `eks-env`. Do not apply EKS operator recovery to a host-local k3s
control plane.

## Read-only commands

```bash
bash skills/k3s-env/scripts/run.sh doctor <host>
bash skills/k3s-env/scripts/run.sh cert-status <host>
```

Both commands connect over SSH and make read-only checks. They never rotate
certificates, restart k3s, or overwrite kubeconfig files.

The report covers:

- k3s presence and version
- `k3s.service` state
- Kubernetes API `/readyz`
- embedded client-certificate/key parity between
  `/etc/rancher/k3s/k3s.yaml` and the user's kubeconfig; endpoint-only changes
  do not count as credential mismatch
- every server TLS certificate, classified as `OK`, `ROTATE_SOON`, or
  `EXPIRED`; `ROTATE_SOON` is a proactive 120-day warning policy, not a claim
  that every installed K3s version will automatically renew at that horizon

CA warnings produce `CA_ATTENTION`, never the leaf `ROTATION_REQUIRED`
verdict. CA rotation is a separate procedure and is not automated here.
Unreadable or malformed certificates produce `CERT_SCAN_ERROR`; resolve the
scan or dependency problem before considering any rotation.

Exit codes follow the repository contract: `0` healthy, `1` usage error,
`2` missing dependency, `3` unhealthy or probe failure.

## Authentication-error decision

When kubectl says the server asked for client credentials:

1. Confirm the host runs k3s.
2. Check certificate status before replacing kubeconfig.
3. Inspect `journalctl -u k3s` when leaf certificates are expired. If the API
   server, controller-manager, scheduler, and local clients fail at the same
   instant, the control plane's leaves expired together.
4. Do not treat serving workload traffic as proof that the control plane is
   healthy. Containerd can keep workloads alive while Kubernetes self-healing
   is unavailable.

Copying `/etc/rancher/k3s/k3s.yaml` over `~/.kube/config` does not repair an
expired certificate when both files contain the same embedded client
credential.

## Rotation

Certificate rotation is disruptive and deliberately manual. Read
[references/certificate-rotation.md](references/certificate-rotation.md),
confirm the exact host and outage window, back up the TLS directory, rotate,
start k3s, and verify the new dates and control-plane health.

Never store credentials in this skill or pass passwords as command arguments.
