import { jiraTimestamp, rfc3339 } from "./observation.mjs";
import { GOLDEN_OBSERVATION_BINDING_SHA256, observationBindingSha256 } from "../stage2/observation-binding.mjs";

const values = (bytes, key) => [...bytes.matchAll(new RegExp(`^\\s*(?:-\\s*)?${key}:\\s*(.+)$`, "gm"))].map(([, value]) => value.trim());
const number = (bytes, key) => {
  const [value] = values(bytes, key);
  return /^\d+$/.test(value ?? "") ? Number(value) : null;
};
const distinct = (items, count) => items.length === count && new Set(items).size === count;
const mix = (items, expected) => Object.entries(expected).every(([value, count]) => items.filter((item) => item === value).length === count)
  && items.length === Object.values(expected).reduce((sum, count) => sum + count, 0);
const headers = (bytes, commit, tree, title) => bytes.includes(`# ${title}`) && bytes.includes("schemaVersion: customer-defect-triage/stage-2-eyeball-review/v2")
  && bytes.includes(`candidateCommit: ${commit}`) && bytes.includes(`candidateTree: ${tree}`) && /status:\s*green\b/.test(bytes);
const chronological = (items) => items.every((value, index) => index === 0 || Date.parse(items[index - 1]) <= Date.parse(value));
const observationPattern = /- issueKey: ([^\n]+)\n  - createdAt: ([^\n]+)\n    evidenceId: ([^\n]+)\n    authorKind: ([^\n]+)\n    sourceKind: ([^\n]+)\n    environment: ([^\n]+)\n    outcome: ([^\n]+)\n    confidence: ([^\n]+)/g;
const observationRows = (bytes) => [...bytes.matchAll(observationPattern)].map(([, issueKey, createdAt, evidenceId, authorKind,
  sourceKind, environment, outcome, confidence]) => ({ issueKey, evidenceId, sourceKind, authorKind, createdAt, environment, outcome, confidence: Number(confidence) }));
const exactGoldenBinding = (bytes, rows) => {
  const [declared] = values(bytes, "observationBindingSha256");
  const computed = observationBindingSha256(rows);
  return rows.length === 11 && declared === computed && computed === GOLDEN_OBSERVATION_BINDING_SHA256;
};

export const validChronologicalReview = (bytes, commit, tree, index, safe) => {
  if (!safe(bytes)) return false;
  if (index === 0) {
    const issues = values(bytes, "issueKey"), evidence = values(bytes, "evidenceId"), timestamps = values(bytes, "createdAt");
    const expected = number(bytes, "expectedHumanObservationCount"), preserved = number(bytes, "preservedHumanObservationCount");
    const rows = observationRows(bytes);
    return headers(bytes, commit, tree, "Stage 2 Chronological Evidence") && number(bytes, "issueCount") === 6 && number(bytes, "chronologicalObservationCount") === 11
      && issues.length === 11 && new Set(issues).size === 6 && distinct(evidence, 11) && timestamps.length === 11 && timestamps.every(rfc3339) && chronological(timestamps)
      && mix(values(bytes, "authorKind"), { human: 9, automation: 2 }) && mix(values(bytes, "sourceKind"), { jira_comment: 9, jira_description: 2 })
      && expected === 9 && preserved === expected && number(bytes, "lostHumanObservationCount") === 0 && exactGoldenBinding(bytes, rows);
  }
  const comments = values(bytes, "commentId"), timestamps = values(bytes, "createdAt");
  return index === 1 && headers(bytes, commit, tree, "Comment Author Provenance") && number(bytes, "acceptedFactCount") === 16 && distinct(comments, 16)
    && timestamps.length === 16 && timestamps.every(jiraTimestamp) && mix(values(bytes, "authorKind"), { automation: 14, human: 1, integration: 1 })
    && mix(values(bytes, "sourceKind"), { jira_comment: 16 });
};
