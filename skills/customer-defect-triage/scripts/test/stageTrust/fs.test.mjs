import { expect, it } from "vitest";
import { createStageTrustFs } from "../../lib/stageTrust/fs.mjs";
import { runtimeFs } from "../../stage-trust.mjs";

it("exposes the explicit repositoryRoot passed to createStageTrustFs", () => {
  const root = "/explicit-root";
  expect(createStageTrustFs(root).repositoryRoot).toBe(root);
});

it("binds runtimeFs repositoryRoot to process.cwd()", () => {
  expect(runtimeFs().repositoryRoot).toBe(process.cwd());
});
