"""Unit tests for lib/render-recreate-yaml.py.

The script reads a live MstrEnvironment CR (JSON on stdin) and renders a clean
apply-ready manifest for recreating the env on a different storage class.
These tests cover the deterministic transform rules and input guards.
"""

import json
import subprocess
import sys
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
SKILL_ROOT = HERE.parent
SCRIPT = SKILL_ROOT / "lib" / "render-recreate-yaml.py"


def _sample_cr():
    """A realistic live CR with server/runtime cruft that must be stripped."""
    return {
        "apiVersion": "cloud.microstrategy.com/v1",
        "kind": "MstrEnvironment",
        "metadata": {
            "name": "env-h3j8i7mvvjo85j7g",
            "namespace": "env-h3j8i7mvvjo85j7g",
            "labels": {"env-owner": "xuyin_at_strategy.com"},
            "annotations": {
                "kubectl.kubernetes.io/last-applied-configuration": "{...}"
            },
            "resourceVersion": "70915288",
            "uid": "72518d5b-a85e-4944-8adc-65106e5316d2",
            "generation": 45,
            "creationTimestamp": "2026-04-24T02:29:29Z",
            "finalizers": ["mstrenvironments.cloud.microstrategy.com/finalizer"],
            "managedFields": [{"manager": "fabric8"}],
        },
        "spec": {
            "microstrategyVersion": "26.06",
            "buildNumber": "11.6.0600.0231",
            "environmentType": "sandbox",
            "environmentSize": 64,
            "dnsEntry": "mci-pq2sm-dev.hypernow.microstrategy.com",
            "imageRegistry": "jfrog.internal.microstrategy.com/mstr-docker-ci-virtual",
            "imagePullSecrets": ["jfrog-secret"],
            "imageTags": {"iserver": "m2606-.-11.6.0600.00362"},
            "internalRevision": "20",
            "volumePermissions": {"enabled": True},
            "serviceConfigOverrides": [
                {"name": "iserver", "replicas": 1,
                 "resources": {"limits": {"memory": "32Gi"}}},
            ],
            "persistentVolumeClaimSpecOverrides": {
                "resources": {"requests": {"storage": "100"}},
                "storageClassName": "nfs-client-provisioner-storage-class",
            },
            "restoreFrom": {
                "preset": "curl",
                "presetSettings": {"url": "https://old/april.tar.gz?sig=old"},
            },
        },
        "status": {"controllerState": "RUNNING", "installedGeneration": 45},
    }


def run_render(cr, storage_class="nfs-client-provisioner-storage-class-103",
               restore_url="https://new/june.tar.gz?sig=new", args=None,
               stdin=None):
    """Invoke the script; return (returncode, parsed_json_or_None, stderr)."""
    argv = [sys.executable, str(SCRIPT)]
    if args is not None:
        argv += args
    else:
        argv += ["--storage-class", storage_class, "--restore-url", restore_url]
    payload = stdin if stdin is not None else json.dumps(cr)
    proc = subprocess.run(argv, input=payload, capture_output=True, text=True)
    parsed = None
    if proc.returncode == 0 and proc.stdout.strip():
        parsed = json.loads(proc.stdout)
    return proc.returncode, parsed, proc.stderr


class TransformTest(unittest.TestCase):
    def setUp(self):
        rc, out, err = run_render(_sample_cr())
        self.assertEqual(rc, 0, err)
        self.out = out

    def test_kind_and_identity_preserved(self):
        self.assertEqual(self.out["kind"], "MstrEnvironment")
        self.assertEqual(self.out["apiVersion"], "cloud.microstrategy.com/v1")
        self.assertEqual(self.out["metadata"]["name"], "env-h3j8i7mvvjo85j7g")
        self.assertEqual(self.out["metadata"]["namespace"], "env-h3j8i7mvvjo85j7g")
        self.assertEqual(
            self.out["metadata"]["labels"]["env-owner"], "xuyin_at_strategy.com"
        )

    def test_storage_class_overridden_request_preserved(self):
        pvc = self.out["spec"]["persistentVolumeClaimSpecOverrides"]
        self.assertEqual(
            pvc["storageClassName"], "nfs-client-provisioner-storage-class-103"
        )
        self.assertEqual(pvc["resources"]["requests"]["storage"], "100")

    def test_restore_url_replaced(self):
        rf = self.out["spec"]["restoreFrom"]
        self.assertEqual(rf["preset"], "curl")
        self.assertEqual(rf["presetSettings"]["url"], "https://new/june.tar.gz?sig=new")

    def test_settings_preserved(self):
        spec = self.out["spec"]
        self.assertEqual(spec["microstrategyVersion"], "26.06")
        self.assertEqual(spec["buildNumber"], "11.6.0600.0231")
        self.assertEqual(spec["imageRegistry"],
                         "jfrog.internal.microstrategy.com/mstr-docker-ci-virtual")
        self.assertEqual(spec["imageTags"]["iserver"], "m2606-.-11.6.0600.00362")
        self.assertEqual(spec["dnsEntry"], "mci-pq2sm-dev.hypernow.microstrategy.com")
        self.assertEqual(spec["volumePermissions"], {"enabled": True})
        self.assertEqual(spec["serviceConfigOverrides"][0]["name"], "iserver")

    def test_internal_revision_dropped(self):
        self.assertNotIn("internalRevision", self.out["spec"])

    def test_runtime_metadata_stripped(self):
        md = self.out["metadata"]
        for k in ("resourceVersion", "uid", "generation", "creationTimestamp",
                  "finalizers", "managedFields"):
            self.assertNotIn(k, md)
        self.assertNotIn(
            "kubectl.kubernetes.io/last-applied-configuration",
            md.get("annotations", {}),
        )

    def test_status_dropped(self):
        self.assertNotIn("status", self.out)


class GuardTest(unittest.TestCase):
    def test_missing_storage_class_exits_nonzero(self):
        rc, _, _ = run_render(_sample_cr(), args=["--restore-url", "https://x"])
        self.assertNotEqual(rc, 0)

    def test_missing_restore_url_exits_nonzero(self):
        rc, _, _ = run_render(_sample_cr(), args=["--storage-class", "sc-103"])
        self.assertNotEqual(rc, 0)

    def test_invalid_json_exits_nonzero(self):
        rc, _, err = run_render(None, stdin="not json{")
        self.assertEqual(rc, 2)
        self.assertIn("invalid JSON", err)

    def test_wrong_kind_exits_nonzero(self):
        rc, _, err = run_render({"kind": "ConfigMap", "metadata": {}}, stdin=None)
        self.assertEqual(rc, 2)
        self.assertIn("not a MstrEnvironment", err)


if __name__ == "__main__":
    unittest.main()
