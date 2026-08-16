import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { SMALL_BINARY_TIMEOUT_MS } from "../../../../../test-support/childTimeouts.mjs";

const verifier = fileURLToPath(new URL("../../authorityVerifier/verifier.py", import.meta.url));

it("keeps the verifier valid Python with no non-system dependency", () => {
  expect(() => execFileSync("/usr/bin/python3", ["-I", "-S", "-m", "py_compile", verifier], { env: { PATH: "/usr/bin:/bin", LANG: "C", LC_ALL: "C", TZ: "UTC" }, timeout: SMALL_BINARY_TIMEOUT_MS })).not.toThrow();
  expect(readFileSync(verifier, "utf8")).not.toContain("site-packages");
});
