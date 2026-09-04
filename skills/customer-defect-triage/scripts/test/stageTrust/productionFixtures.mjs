import { chmod, copyFile, lstat, mkdir, mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { CANONICAL_REPOSITORY_ROOT } from "../../lib/runtime/canonicalRoot.mjs";

const outputTree = (root) => join(root, "output/customer-defect-triage");
const listed = (manifest) => (manifest.endsWith("\n") ? manifest.slice(0, -1).split("\n") : []).map((line) => {
  const path = /^[a-f0-9]{64}  \.\/((?:[^/\n]+\/)*[^/\n]+)$/.exec(line)?.[1];
  if (!path) throw new Error("RELOCATED_ARTIFACT_TREE_INVALID");
  return path;
});
const copySealed = async (source, dest, path) => {
  const from = join(source, path), to = join(dest, path), mode = (await lstat(from)).mode & 0o777;
  await mkdir(dirname(to), { recursive: true, mode: 0o700 });
  await copyFile(from, to);
  await chmod(to, mode);
};

export const sealedProductionHome = async (sourceRoot = CANONICAL_REPOSITORY_ROOT) => {
  const home = await mkdtemp(join(tmpdir(), "stage-trust-production-seal-"));
  const source = outputTree(sourceRoot), dest = outputTree(home);
  const manifest = await readFile(join(source, "migration-manifest.sha256"), "utf8");
  await mkdir(dest, { recursive: true, mode: 0o700 });
  await Promise.all(["migration-manifest.sha256", ...listed(manifest)].map((path) => copySealed(source, dest, path)));
  return home;
};
