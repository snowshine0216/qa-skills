import { expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import { completeProtectedPaths, completeSealedProtectedPaths, STAGE2_ACTIVE_RUNTIME_ROOTS } from "../../../lib/stageTrust/amendment/protectedSurface.mjs";

it("carries prior v4 paths and the complete active execution closure into v5", async () => {
  const paths = await completeProtectedPaths({
    changedPaths: ["changed.mjs"],
    priorProtectedPaths: ["historical.mjs"],
    roots: STAGE2_ACTIVE_RUNTIME_ROOTS,
    readModule: (path) => readFile(path, "utf8"),
  });
  expect(paths).toEqual([...paths].sort());
  expect(paths).toEqual(expect.arrayContaining([
    "changed.mjs", "historical.mjs", "skills/customer-defect-triage/scripts/lib/stageTrust/amendment/successor.mjs",
    "skills/customer-defect-triage/scripts/lib/stageTrust/fs.mjs", "skills/customer-defect-triage/scripts/lib/realEvidence/adapters/index.mjs",
  ]));
});

it("unions every sealed predecessor contract before adding active v5 closure paths", async () => {
  const history = ["v1", "v2", "v3", "v4"], reads = [];
  const contracts = {
    v1: ["skills/customer-defect-triage/config/comment-author-policy.json", "skills/customer-defect-triage/scripts/lib/realEvidence/publisher.py"],
    v2: ["skills/customer-defect-triage/config/real-evidence/rate-authority-v2.json", "skills/customer-defect-triage/scripts/lib/stageTrust/publisher.py"],
    v3: ["skills/customer-defect-triage/scripts/lib/version-bundle.mjs", "skills/customer-defect-triage/scripts/test/stageTrust/gateCapsule.test.mjs"],
    v4: ["v4-only.mjs"],
  };
  const paths = await completeSealedProtectedPaths({ changedPaths: ["v5-only.mjs"], priorContracts: history,
    readContract: async (path) => { reads.push(path); return { protectedPaths: contracts[path] }; }, roots: [], readModule: async () => "" });
  expect(reads).toEqual(history);
  expect(paths).toEqual(expect.arrayContaining([...Object.values(contracts).flat(), "v5-only.mjs"]));
});
