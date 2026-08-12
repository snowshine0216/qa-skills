import { dirname, normalize } from "node:path";

export const STAGE2_ACTIVE_RUNTIME_ROOTS = Object.freeze([
  "skills/customer-defect-triage/scripts/cli.mjs",
  "skills/customer-defect-triage/scripts/run.sh",
  "skills/customer-defect-triage/scripts/stage-trust.mjs",
]);

const imports = (source) => [...source.matchAll(/(?:import|export)\s+(?:[^'"()]*?\s+from\s+)?["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g)]
  .map(([, statement, dynamic]) => statement ?? dynamic).filter((value) => value.startsWith("."));
const localPath = (from, specifier) => normalize(`${dirname(from)}/${specifier}`).replaceAll("\\", "/");

export const importClosure = async ({ roots, readModule }) => {
  const pending = [...roots], seen = new Set();
  while (pending.length) {
    const path = pending.pop();
    if (seen.has(path)) continue;
    seen.add(path);
    for (const specifier of imports(await readModule(path))) pending.push(localPath(path, specifier));
  }
  return Object.freeze([...seen].sort());
};

export const completeProtectedPaths = async ({ changedPaths, priorProtectedPaths, roots, readModule }) => Object.freeze([...new Set([
  ...changedPaths,
  ...priorProtectedPaths,
  ...await importClosure({ roots, readModule }),
])].sort());

export const completeSealedProtectedPaths = async ({ changedPaths, priorContracts, readContract, roots, readModule }) => {
  const contracts = await Promise.all(priorContracts.map(readContract));
  const protectedPaths = contracts.flatMap((contract) => contract?.protectedPaths ?? []);
  if (contracts.some((contract) => !Array.isArray(contract?.protectedPaths))) throw new Error("AMENDMENT_V5_INVALID");
  return completeProtectedPaths({ changedPaths, priorProtectedPaths: protectedPaths, roots, readModule });
};
