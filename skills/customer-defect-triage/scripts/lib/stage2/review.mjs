import { observationBindingSha256 } from "./observation-binding.mjs";

const header = (commit, tree, title) => `# ${title}\nschemaVersion: customer-defect-triage/stage-2-eyeball-review/v2\ncandidateCommit: ${commit}\ncandidateTree: ${tree}\nstatus: green\n`;
const observationLine = ({ evidenceId, authorKind, sourceKind, createdAt, environment, outcome, confidence }) =>
  `  - createdAt: ${createdAt}\n    evidenceId: ${evidenceId}\n    authorKind: ${authorKind}\n    sourceKind: ${sourceKind}\n    environment: ${environment}\n    outcome: ${outcome}\n    confidence: ${confidence}`;

export const chronologicalReview = (evaluation, commit, tree) => {
  const observations = evaluation.evaluations.flatMap(({ issueKey, actual }) => actual.observations.map((value) => ({ issueKey, ...value })))
    .toSorted((left, right) => left.createdAt.localeCompare(right.createdAt) || left.issueKey.localeCompare(right.issueKey) || left.evidenceId.localeCompare(right.evidenceId));
  const issueLines = observations.map(({ issueKey, ...value }) => `- issueKey: ${issueKey}\n${observationLine(value)}`).join("\n");
  const bindingSha256 = observationBindingSha256(observations);
  return `${header(commit, tree, "Stage 2 Chronological Evidence")}issueCount: ${evaluation.evaluations.length}\nchronologicalObservationCount: ${observations.length}\nobservationBindingSha256: ${bindingSha256}\nexpectedHumanObservationCount: ${evaluation.expectedHumanObservationCount}\npreservedHumanObservationCount: ${evaluation.preservedHumanObservationCount}\nlostHumanObservationCount: ${evaluation.lostHumanObservationCount}\nobservations:\n${issueLines}\n`;
};

export const provenanceReview = (facts, commit, tree) => {
  const lines = facts.facts.map(({ commentId, authorKind, sourceKind, commentCreatedAt }) => `- commentId: ${commentId}\n  authorKind: ${authorKind}\n  sourceKind: ${sourceKind}\n  createdAt: ${commentCreatedAt}`).join("\n");
  return `${header(commit, tree, "Comment Author Provenance")}acceptedFactCount: ${facts.renderedFactCount}\nacceptedFacts:\n${lines}\n`;
};
