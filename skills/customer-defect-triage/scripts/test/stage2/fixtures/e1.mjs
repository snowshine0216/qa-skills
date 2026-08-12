import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { observationBindingSha256 } from "../../../lib/stage2/observation-binding.mjs";

const here = dirname(fileURLToPath(import.meta.url));
export const goldenFixture = resolve(here, "../../fixtures/golden-adjudications.json");
const timestamps = ["2026-07-16T08:42:29.216-0400", "2026-08-05T05:01:28.144-0400", "2026-08-05T05:08:11.074-0400",
  "2026-08-05T06:05:06.956-0400", "2026-08-05T08:34:59.824-0400", "2026-08-05T10:48:31.712-0400",
  "2026-08-05T10:50:55.268-0400", "2026-08-05T11:17:00.488-0400", "2026-08-05T13:25:29.651-0400",
  "2026-08-05T15:12:47.978-0400", "2026-08-05T15:15:43.701-0400", "2026-08-05T15:38:25.547-0400",
  "2026-08-05T16:20:48.497-0400", "2026-08-05T16:50:06.445-0400", "2026-08-06T12:28:13.223-0400",
  "2026-08-07T04:01:07.930-0400"];
const authorKind = (index) => index === 0 ? "integration" : index === 15 ? "human" : "automation";
export const representativeFacts = (commit, tree) => ({ schemaVersion: "customer-defect-triage/comment-author-facts/v1",
  candidateCommit: commit, candidateTree: tree, renderedFactCount: 16, facts: timestamps.map((commentCreatedAt, index) => ({
    issueKey: "BCDA-10700", commentId: `comment-${index + 1}`, authorKind: authorKind(index), sourceKind: "jira_comment", commentCreatedAt })) });
export const goldenObservationCount = async () => JSON.parse(await readFile(goldenFixture, "utf8"))
  .flatMap(({ observations }) => observations).length;
const observations = [
  ["BCDA-10700", "10700-description", "human", "jira_description", "00:00", "customer", "confirmed", 0.9],
  ["BCDA-10742", "10742-earlier", "human", "jira_comment", "00:00", "in-house", "not_reproduced", 0.9],
  ["BCDA-10877", "10877-description", "human", "jira_description", "00:00", "customer", "confirmed", 0.9],
  ["BCDA-10880", "10880-human", "human", "jira_comment", "00:00", "customer", "confirmed", 0.9],
  ["BCDA-10891", "10891-human", "human", "jira_comment", "00:00", "customer", "confirmed", 0.9],
  ["BCFR-5851", "5851-mcg", "human", "jira_comment", "00:00", "MCG", "confirmed", 0.9],
  ["BCDA-10742", "10742-later", "human", "jira_comment", "00:01", "in-house", "confirmed", 0.9],
  ["BCDA-10880", "10880-gamma", "automation", "jira_comment", "00:01", "Gamma", "root_cause_identified", 0.8],
  ["BCDA-10891", "10891-gamma", "automation", "jira_comment", "00:01", "Gamma", "environment_blocked", 0.8],
  ["BCFR-5851", "5851-vra", "human", "jira_comment", "00:01", "vRA", "not_reproduced", 0.9],
  ["BCFR-5851", "5851-request", "human", "jira_comment", "00:02", "MCG", "information_requested", 0.8]
].map(([issueKey, evidenceId, authorKind, sourceKind, time, environment, outcome, confidence]) => ({ issueKey, evidenceId, authorKind,
  sourceKind, createdAt: `2026-08-10T${time}:00.000Z`, environment, outcome, confidence }));
const reviewHeader = (title, commit, tree) => `# ${title}\nschemaVersion: customer-defect-triage/stage-2-eyeball-review/v2\ncandidateCommit: ${commit}\ncandidateTree: ${tree}\nstatus: green\n`;
const chronologyRows = () => observations.map(({ issueKey, evidenceId, authorKind, sourceKind, createdAt, environment, outcome, confidence }) =>
  `- issueKey: ${issueKey}\n  - createdAt: ${createdAt}\n    evidenceId: ${evidenceId}\n    authorKind: ${authorKind}\n    sourceKind: ${sourceKind}\n    environment: ${environment}\n    outcome: ${outcome}\n    confidence: ${confidence}`).join("\n");
const provenanceRows = (commit, tree) => representativeFacts(commit, tree).facts.map(({ commentId, authorKind, sourceKind, commentCreatedAt }) =>
  `- commentId: ${commentId}\n  authorKind: ${authorKind}\n  sourceKind: ${sourceKind}\n  createdAt: ${commentCreatedAt}`).join("\n");
export const e1EvidenceBytes = (commit, tree, index) => index === 0
  ? `${reviewHeader("Stage 2 Chronological Evidence", commit, tree)}issueCount: 6\nchronologicalObservationCount: 11\nobservationBindingSha256: ${observationBindingSha256(observations)}\nexpectedHumanObservationCount: 9\npreservedHumanObservationCount: 9\nlostHumanObservationCount: 0\nobservations:\n${chronologyRows()}\n`
  : `${reviewHeader("Comment Author Provenance", commit, tree)}acceptedFactCount: 16\nacceptedFacts:\n${provenanceRows(commit, tree)}\n`;
