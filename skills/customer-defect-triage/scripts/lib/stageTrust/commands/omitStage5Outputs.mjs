const PREFIXES = Object.freeze([
  "gates/stage-5/", "gates/promotion-seals/stage-5/", "gates/stage-6/",
  "gates/stage-7/", "runtime/", "runs/", "assignment/", "run-lock/",
]);
const EXACT_PATHS = Object.freeze(["run-lease.json"]);
const omitted = (path) => EXACT_PATHS.includes(path) || PREFIXES.some((prefix) => path.startsWith(prefix));

export const omitStage5Outputs = (fs) => ({
  ...fs,
  listBoundFiles: async (root) => {
    const tree = await fs.listBoundFiles(root);
    const files = (tree.files ?? tree).filter((path) => !omitted(path));
    return Array.isArray(tree) ? files : { ...tree, files };
  },
});
