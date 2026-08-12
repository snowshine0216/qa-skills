import { expect, it } from "vitest";
import { chronologicalReview } from "../../lib/stage2/review.mjs";

const commit = "a".repeat(40);
const tree = "b".repeat(40);
const observation = (issueKey, evidenceId, createdAt) => ({ issueKey, actual: { reproductionState: "confirmed", informationState: "ready",
  observations: [{ evidenceId, authorKind: "human", sourceKind: "jira_comment", createdAt, environment: "customer", outcome: "confirmed", confidence: 0.9 }] } });

it("renders observations in one global chronological order", () => {
  const evaluation = { evaluations: [observation("BCDA-2", "second", "2026-08-10T00:01:00.000Z"), observation("BCDA-1", "first", "2026-08-10T00:00:00.000Z")],
    expectedHumanObservationCount: 2, preservedHumanObservationCount: 2, lostHumanObservationCount: 0 };
  const review = chronologicalReview(evaluation, commit, tree);
  expect(review.indexOf("evidenceId: first")).toBeLessThan(review.indexOf("evidenceId: second"));
});
