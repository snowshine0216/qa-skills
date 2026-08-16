import { relative, dirname, basename } from "node:path";
import { canonicalJson } from "../canonical-json.mjs";
import { runPublisher } from "../realEvidence/publisher.mjs";

const inside = (root, path) => {
  const offset = relative(root, path);
  return offset.length > 0 && !offset.startsWith("..") && !offset.startsWith("/");
};
const content = (value) => typeof value === "string" ? value : `${canonicalJson(value)}\n`;

export const publishAttemptDocuments = async (entries, root, publisher = runPublisher) => {
  if (!entries.length || entries.some(([path]) => !inside(root, path))) throw new Error("PATH_OUTSIDE_ALLOWED_ROOT");
  const directory = dirname(entries[0][0]);
  if (entries.some(([path]) => dirname(path) !== directory)) throw new Error("PATH_OUTSIDE_ALLOWED_ROOT");
  const parts = relative(root, directory).split("/").filter(Boolean);
  await publisher({ action: "prepare", root, parts });
  await publisher({ action: "publish", root, parts, documents: entries.map(([path, value]) => [basename(path), content(value)]) });
  return entries.map(([path]) => path);
};
