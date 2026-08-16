import { expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import { completeProtectedPaths, STAGE2_ACTIVE_RUNTIME_ROOTS } from "../../../lib/stageTrust/amendment/protectedSurface.mjs";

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
