import { expect, it } from "vitest";
import { AMENDMENT_FILES, validateSuccessorAmendment } from "../../../lib/stageTrust/amendment/successor.mjs";

it("requires an append-only v2 package chained to the immutable v1 seal", async () => {
  const priorSeal = "f".repeat(64), files = Object.fromEntries(AMENDMENT_FILES.map((name) => [name, "{}"]));
  expect(() => validateSuccessorAmendment({ files, priorSealSha256: priorSeal })).toThrow("AMENDMENT_V2_INVALID");
  expect(AMENDMENT_FILES).toHaveLength(6);
});
