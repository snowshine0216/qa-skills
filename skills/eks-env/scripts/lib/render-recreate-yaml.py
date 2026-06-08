#!/usr/bin/env python3
"""Render a clean MstrEnvironment create manifest from a live CR.

Used by migrate-nfs.sh to recreate the SAME environment on a DIFFERENT
storage class (NFS migration). Reads the live CR JSON on stdin
(`kubectl get mstrenvironment <ns> -o json`) and writes an apply-ready
manifest (JSON — `kubectl apply -f` accepts it) to stdout that:

  - preserves metadata.name / metadata.namespace and all metadata.labels
    (e.g. env-owner)
  - preserves the ENTIRE spec verbatim (microstrategyVersion, buildNumber,
    imageRegistry, imagePullSecrets, imageTags, dnsEntry, environmentSize,
    serviceConfigOverrides, ingressController, networkPolicies,
    volumePermissions, managedRedis, ...) — i.e. "keep current settings"
  - OVERRIDES spec.persistentVolumeClaimSpecOverrides.storageClassName with
    the migration target (other PVC-override fields like the storage request
    are preserved)
  - REPLACES spec.restoreFrom with a curl preset pointing at --restore-url
  - STRIPS server/runtime fields that must not be re-applied: top-level
    status, metadata.{resourceVersion,uid,generation,creationTimestamp,
    finalizers,managedFields,ownerReferences,selfLink} and the last-applied
    annotation, plus the operator-managed spec.internalRevision.

Pure: no I/O beyond stdin/stdout. `render()` is unit-tested directly.
"""
import argparse
import json
import sys

_STRIP_META_KEYS = {
    "resourceVersion",
    "uid",
    "generation",
    "creationTimestamp",
    "finalizers",
    "managedFields",
    "ownerReferences",
    "selfLink",
}
_LAST_APPLIED = "kubectl.kubernetes.io/last-applied-configuration"


def render(cr, storage_class, restore_url):
    """Transform a live CR dict into a clean create-manifest dict.

    Raises ValueError on malformed input (not a MstrEnvironment, missing
    name/namespace, or empty spec).
    """
    if not isinstance(cr, dict) or cr.get("kind") != "MstrEnvironment":
        raise ValueError("input is not a MstrEnvironment CR")
    md = cr.get("metadata") or {}
    name = md.get("name")
    namespace = md.get("namespace")
    if not name or not namespace:
        raise ValueError("CR missing metadata.name/metadata.namespace")
    spec = dict(cr.get("spec") or {})
    if not spec:
        raise ValueError("CR missing spec")
    if not storage_class:
        raise ValueError("storage_class is required")
    if not restore_url:
        raise ValueError("restore_url is required")

    # Override storage class, preserving any other PVC-override fields.
    pvc = dict(spec.get("persistentVolumeClaimSpecOverrides") or {})
    pvc["storageClassName"] = storage_class
    spec["persistentVolumeClaimSpecOverrides"] = pvc

    # Restore source becomes the migration backup.
    spec["restoreFrom"] = {"preset": "curl", "presetSettings": {"url": restore_url}}

    # The operator manages this counter; a fresh create must not carry it.
    spec.pop("internalRevision", None)

    clean_md = {"name": name, "namespace": namespace}
    labels = md.get("labels")
    if labels:
        clean_md["labels"] = dict(labels)
    annotations = {
        k: v
        for k, v in (md.get("annotations") or {}).items()
        if k != _LAST_APPLIED
    }
    annotations.pop("", None)
    if annotations:
        clean_md["annotations"] = annotations

    return {
        "apiVersion": cr.get("apiVersion", "cloud.microstrategy.com/v1"),
        "kind": "MstrEnvironment",
        "metadata": clean_md,
        "spec": spec,
    }


def main(argv=None):
    ap = argparse.ArgumentParser(
        description="Render a recreate manifest for an EKS-env NFS migration"
    )
    ap.add_argument("--storage-class", required=True, help="target storageClassName")
    ap.add_argument("--restore-url", required=True, help="curl restoreFrom URL")
    args = ap.parse_args(argv)

    try:
        cr = json.load(sys.stdin)
    except json.JSONDecodeError as exc:
        print(f"ERROR: invalid JSON on stdin: {exc}", file=sys.stderr)
        return 2
    try:
        out = render(cr, args.storage_class, args.restore_url)
    except ValueError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 2

    json.dump(out, sys.stdout, indent=2)
    sys.stdout.write("\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
