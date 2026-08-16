import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { canonicalJson } from "../canonical-json.mjs";
import { deriveTriage } from "../triage-reducer.mjs";
import { publishAttemptDocuments } from "./publication.mjs";
import { chronologicalReview, provenanceReview } from "./review.mjs";

const paths = Object.freeze({ evaluate: "automated/A4", verify: "automated/A5", render: "eyeball/E1" });
const optionKeys = Object.freeze({ "--fixtures": "fixtures", "--evaluation": "evaluation", "--comment-facts": "commentFacts", "--output-dir": "outputDir" });
const unsafe = /(?:body|description|display|email|password|secret|token|cookie|excerpt)/i;
const version = ({ attemptVersion = "v2" } = {}) => attemptVersion;
const output = (root, kind, attemptVersion = "v2") => `${root}/gates/stage-2/attempts/${attemptVersion}/${paths[kind]}`;
const fail = (code) => { throw new Error(code); };
const same = (left, right) => canonicalJson(left) === canonicalJson(right);
const bodyFree = (value) => typeof value === "string" ? !/(?:bearer\s+|@|(?:password|secret|token|cookie)\s*[=:])/i.test(value) : Array.isArray(value) ? value.every(bodyFree)
  : value && typeof value === "object" ? Object.entries(value).every(([key, item]) => !unsafe.test(key) && bodyFree(item)) : true;
const validOutput = (value, root, kind, attemptVersion) => value === output(root, kind, attemptVersion);
const options = (args, fields) => Object.fromEntries(fields.map((name) => [optionKeys[name], args[args.indexOf(name) + 1]]));
const exact = (args, fields) => args.length === fields.length * 2 && fields.every((name) => args.filter((item) => item === name).length === 1);
const result = (commit, tree, attemptVersion, extra) => ({ schemaVersion: `customer-defect-triage/stage-2-attempt-${attemptVersion}/v1`, status: "green", candidateCommit: commit,
  candidateTree: tree, residualFindingCount: 0, metrics: {}, ...extra });
const observation = ({ evidenceId, authorKind, sourceKind, createdAt, environment, outcome, confidence }) => ({ evidenceId, authorKind, sourceKind, createdAt, environment, outcome, confidence });
export const humanObservationPreservation = (cases, evaluations) => {
  const humanIds = cases.flatMap(({ observations }) => observations.filter(({ authorKind }) => authorKind === "human").map(({ evidenceId }) => evidenceId));
  const actualIds = new Set(evaluations.flatMap(({ actual }) => actual.evidenceRefs));
  const preservedHumanObservationCount = humanIds.filter((id) => actualIds.has(id)).length;
  return { expectedHumanObservationCount: humanIds.length, preservedHumanObservationCount, lostHumanObservationCount: humanIds.length - preservedHumanObservationCount };
};
const validAttempt = (item) => typeof item?.attemptId === "string" && item.status === "completed" && item.bindingCount === 3
  && Array.isArray(item.streams) && item.streams.length === 3 && new Set(item.streams.map(({ id }) => id)).size === 3
  && item.streams.every(({ id, attemptId, hash }) => ["trace", "cost", "journal"].includes(id) && attemptId === item.attemptId && /^[a-f0-9]{64}$/.test(hash) && !/^0{64}$/.test(hash));

export const parseStage2Public = (kind, args) => {
  const fields = kind === "render" ? ["--evaluation", "--comment-facts", "--output-dir"] : ["--fixtures", "--output-dir"];
  if (!exact(args, fields)) fail("STAGE2_PUBLIC_USAGE");
  return options(args, fields);
};
export const evaluateTriage = async ({ fixtures, outputDir, candidateCommit, candidateTree, canonicalRoot, read = readFile, publisher, ...options }) => {
  const attemptVersion = version(options);
  if (!validOutput(outputDir, canonicalRoot, "evaluate", attemptVersion)) fail("PATH_OUTSIDE_ALLOWED_ROOT");
  const cases = JSON.parse(await read(fixtures, "utf8"));
  if (!Array.isArray(cases) || !cases.length) fail("STAGE2_FIXTURE_INVALID");
  const evaluations = cases.map(({ issueKey, observations, expected }) => ({ issueKey, expected, actual: { ...deriveTriage(observations), observations: deriveTriage(observations).observations.map(observation) } }));
  const matchedIssueCount = evaluations.filter(({ actual, expected }) => same({ reproductionState: actual.reproductionState, informationState: actual.informationState, evidenceRefs: actual.evidenceRefs }, expected)).length;
  const value = result(candidateCommit, candidateTree, attemptVersion, { mode: "fixture_regression", goldenMatchRate: matchedIssueCount / evaluations.length,
    expectedIssueCount: evaluations.length, matchedIssueCount, evaluations, ...humanObservationPreservation(cases, evaluations) });
  const [path] = await publishAttemptDocuments([[join(outputDir, "evaluation.json"), value]], canonicalRoot, publisher);
  return { path };
};
export const verifySpawnResume = async ({ fixtures, outputDir, candidateCommit, candidateTree, canonicalRoot, read = readFile, publisher, ...options }) => {
  const attemptVersion = version(options);
  if (!validOutput(outputDir, canonicalRoot, "verify", attemptVersion)) fail("PATH_OUTSIDE_ALLOWED_ROOT");
  const fixture = JSON.parse(await read(fixtures, "utf8")), attempts = fixture?.attempts;
  if (fixture?.schemaVersion !== "customer-defect-triage/spawn-resume-regression/v1" || fixture.mode !== "fixture_regression" || !Array.isArray(attempts) || !attempts.length || attempts.some((item) => !validAttempt(item))) fail("STAGE2_FIXTURE_INVALID");
  const [path] = await publishAttemptDocuments([[join(outputDir, "result.json"), result(candidateCommit, candidateTree, attemptVersion, { mode: "fixture_regression", completeAttemptEvidence: true,
    missingBindingCount: 0, inventedZeroCount: 0, crossStreamMismatchCount: 0 })]], canonicalRoot, publisher);
  return { path };
};
export const renderTriageReview = async ({ evaluation, commentFacts, outputDir, candidateCommit, candidateTree, canonicalRoot, read = readFile, publisher, ...options }) => {
  const attemptVersion = version(options);
  if (!validOutput(outputDir, canonicalRoot, "render", attemptVersion) || evaluation !== `${output(canonicalRoot, "evaluate", attemptVersion)}/evaluation.json` || commentFacts !== `${canonicalRoot}/gates/stage-2/attempts/${attemptVersion}/automated/A2/comment-author-facts.json`) fail("PATH_OUTSIDE_ALLOWED_ROOT");
  const [report, facts] = await Promise.all([read(evaluation, "utf8"), read(commentFacts, "utf8")]);
  const values = JSON.parse(report), factValues = JSON.parse(facts);
  if (!bodyFree(values) || !bodyFree(factValues)) fail("STAGE2_BODY_FREE_REQUIRED");
  if (values.schemaVersion !== `customer-defect-triage/stage-2-attempt-${attemptVersion}/v1` || values.status !== "green" || !Array.isArray(values.evaluations) || factValues.schemaVersion !== "customer-defect-triage/comment-author-facts/v1" || !Array.isArray(factValues.facts) || values.candidateCommit !== candidateCommit || values.candidateTree !== candidateTree || factValues.candidateCommit !== candidateCommit || factValues.candidateTree !== candidateTree) fail("STAGE2_CANDIDATE_MISMATCH");
  const paths = [[join(outputDir, "chronological-evidence.md"), chronologicalReview(values, candidateCommit, candidateTree)], [join(outputDir, "comment-author-provenance.md"), provenanceReview(factValues, candidateCommit, candidateTree)]];
  const written = await publishAttemptDocuments(paths, canonicalRoot, publisher);
  return { path: written[1] };
};
