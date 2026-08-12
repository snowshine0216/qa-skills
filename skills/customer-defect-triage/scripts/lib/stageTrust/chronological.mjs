import { rfc3339 } from "./observation.mjs";

const values = (bytes, key) => [...bytes.matchAll(new RegExp(`^\\s*(?:-\\s*)?${key}:\\s*(.+)$`, "gm"))].map(([, value]) => value.trim());
const number = (bytes, key) => {
  const [value] = values(bytes, key);
  return /^\d+$/.test(value ?? "") ? Number(value) : null;
};
const distinct = (items, count) => items.length === count && new Set(items).size === count;
const headers = (bytes, commit, tree, title) => bytes.includes(`# ${title}`) && bytes.includes("schemaVersion: customer-defect-triage/stage-2-eyeball-review/v2")
  && bytes.includes(`candidateCommit: ${commit}`) && bytes.includes(`candidateTree: ${tree}`) && /status:\s*green\b/.test(bytes);
const chronological = (items) => items.every((value, index) => index === 0 || Date.parse(items[index - 1]) <= Date.parse(value));

export const validChronologicalReview = (bytes, commit, tree, index, safe) => {
  if (!safe(bytes)) return false;
  if (index === 0) {
    const issues = values(bytes, "issueKey"), evidence = values(bytes, "evidenceId"), timestamps = values(bytes, "createdAt");
    const expected = number(bytes, "expectedHumanObservationCount"), preserved = number(bytes, "preservedHumanObservationCount");
    return headers(bytes, commit, tree, "Stage 2 Chronological Evidence") && number(bytes, "issueCount") === 6 && number(bytes, "chronologicalObservationCount") === evidence.length
      && distinct(issues, 6) && distinct(evidence, evidence.length) && evidence.length > 0 && timestamps.length === evidence.length && timestamps.every(rfc3339) && chronological(timestamps)
      && values(bytes, "authorKind").includes("human") && values(bytes, "authorKind").includes("automation") && values(bytes, "sourceKind").includes("jira_comment")
      && values(bytes, "sourceKind").includes("jira_description") && expected > 0 && preserved === expected && number(bytes, "lostHumanObservationCount") === 0;
  }
  const comments = values(bytes, "commentId"), timestamps = values(bytes, "createdAt");
  return index === 1 && headers(bytes, commit, tree, "Comment Author Provenance") && number(bytes, "acceptedFactCount") === 16 && distinct(comments, 16)
    && timestamps.length === 16 && timestamps.every(rfc3339) && values(bytes, "authorKind").every((value) => value === "human")
    && values(bytes, "sourceKind").every((value) => value === "jira_comment");
};
