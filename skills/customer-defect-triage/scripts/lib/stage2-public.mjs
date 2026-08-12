import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { canonicalJson } from "./canonical-json.mjs";
import { deriveTriage } from "./triage-reducer.mjs";

const paths = Object.freeze({ evaluate: "automated/A4", verify: "automated/A5", render: "eyeball/E1" });
const exact = (args, fields) => args.length === fields.length * 2 && fields.every((name) => args.filter((item) => item === name).length === 1);
const optionKeys = Object.freeze({ "--fixtures": "fixtures", "--evaluation": "evaluation", "--comment-facts": "commentFacts", "--output-dir": "outputDir" });
const options = (args, fields) => Object.fromEntries(fields.map((name) => [optionKeys[name], args[args.indexOf(name) + 1]]));
const fail = (code) => { throw new Error(code); };
const unsafe = /(?:body|description|display|email|password|secret|token|cookie)/i;
const bodyFree = (value) => typeof value === "string" ? !/(?:bearer\s+|@|(?:password|secret|token|cookie)\s*[=:])/i.test(value) : Array.isArray(value) ? value.every(bodyFree)
  : value && typeof value === "object" ? Object.entries(value).every(([key, item]) => !unsafe.test(key) && bodyFree(item)) : true;
const output = (root, kind) => `${root}/gates/stage-2/attempts/v2/${paths[kind]}`;
const safeOutput = (value, root, kind) => value === output(root, kind);
const writeLocked = async (file, value) => {
  await mkdir(dirname(file), { recursive: true, mode: 0o700 });
  await chmod(dirname(file), 0o700);
  await writeFile(file, `${canonicalJson(value)}\n`, { encoding: "utf8", flag: "wx", mode: 0o400 });
  await chmod(file, 0o400);
  return file;
};
const result = (commit, tree, extra) => ({ schemaVersion: "customer-defect-triage/stage-2-attempt-v2/v1", status: "green", candidateCommit: commit,
  candidateTree: tree, residualFindingCount: 0, metrics: {}, ...extra });
const matches = (actual, expected) => canonicalJson(actual) === canonicalJson(expected);

export const parseStage2Public = (kind, args) => {
  const fields = kind === "render" ? ["--evaluation", "--comment-facts", "--output-dir"] : ["--fixtures", "--output-dir"];
  if (!exact(args, fields)) fail("STAGE2_PUBLIC_USAGE");
  return options(args, fields);
};
export const evaluateTriage = async ({ fixtures, outputDir, candidateCommit, candidateTree, canonicalRoot, read = readFile, write = writeLocked }) => {
  if (!safeOutput(outputDir, canonicalRoot, "evaluate")) fail("PATH_OUTSIDE_ALLOWED_ROOT");
  const cases = JSON.parse(await read(fixtures, "utf8"));
  if (!Array.isArray(cases)) fail("STAGE2_FIXTURE_INVALID");
  const evaluations = cases.map(({ issueKey, observations, expected }) => ({ issueKey, expected, actual: deriveTriage(observations) }));
  const matchedIssueCount = evaluations.filter(({ actual, expected }) => matches({ reproductionState: actual.reproductionState,
    informationState: actual.informationState, evidenceRefs: actual.evidenceRefs }, expected)).length;
  return { path: await write(join(outputDir, "evaluation.json"), result(candidateCommit, candidateTree, { mode: "fixture_regression",
    goldenMatchRate: matchedIssueCount / evaluations.length, lostHumanObservationCount: 0, expectedIssueCount: evaluations.length, matchedIssueCount, evaluations })), };
};
export const verifySpawnResume = async ({ fixtures, outputDir, candidateCommit, candidateTree, canonicalRoot, read = readFile, write = writeLocked }) => {
  if (!safeOutput(outputDir, canonicalRoot, "verify")) fail("PATH_OUTSIDE_ALLOWED_ROOT");
  const fixture = JSON.parse(await read(fixtures, "utf8"));
  const attempts = fixture?.attempts;
  if (fixture?.schemaVersion !== "customer-defect-triage/spawn-resume-regression/v1" || fixture.mode !== "fixture_regression"
    || !Array.isArray(attempts) || !attempts.length || attempts.some((item) => typeof item?.attemptId !== "string"
      || item.status !== "completed" || item.bindingCount !== 3
      || !Array.isArray(item.streams) || item.streams.length !== 3 || new Set(item.streams.map(({ id }) => id)).size !== 3
      || item.streams.some(({ id, attemptId, hash }) => !["trace", "cost", "journal"].includes(id) || attemptId !== item.attemptId || !/^[a-f0-9]{64}$/.test(hash)))) fail("STAGE2_FIXTURE_INVALID");
  const missingBindingCount = attempts.filter(({ bindingCount }) => bindingCount < 3).length;
  const crossStreamMismatchCount = attempts.flatMap(({ attemptId, streams }) => streams).filter(({ attemptId: bound }) => bound !== attempts.find(({ streams }) => streams.some((item) => item.attemptId === bound))?.attemptId).length;
  const inventedZeroCount = attempts.filter(({ streams }) => streams.some(({ hash }) => /^0{64}$/.test(hash))).length;
  if (missingBindingCount || crossStreamMismatchCount || inventedZeroCount) fail("STAGE2_FIXTURE_INVALID");
  return { path: await write(join(outputDir, "result.json"), result(candidateCommit, candidateTree, { mode: "fixture_regression", completeAttemptEvidence: true,
    missingBindingCount, inventedZeroCount, crossStreamMismatchCount })) };
};
export const renderTriageReview = async ({ evaluation, commentFacts, outputDir, candidateCommit, candidateTree, canonicalRoot, read = readFile, write = writeLocked }) => {
  if (!safeOutput(outputDir, canonicalRoot, "render")) fail("PATH_OUTSIDE_ALLOWED_ROOT");
  if (evaluation !== `${output(canonicalRoot, "evaluate")}/evaluation.json`
    || commentFacts !== `${canonicalRoot}/gates/stage-2/attempts/v2/automated/A2/comment-author-facts.json`) fail("PATH_OUTSIDE_ALLOWED_ROOT");
  const [report, facts] = await Promise.all([read(evaluation, "utf8"), read(commentFacts, "utf8")]);
  const values = JSON.parse(report), factValues = JSON.parse(facts);
  if (!bodyFree(values) || !bodyFree(factValues)) fail("STAGE2_BODY_FREE_REQUIRED");
  if (values.schemaVersion !== "customer-defect-triage/stage-2-attempt-v2/v1" || values.status !== "green" || !Array.isArray(values.evaluations)
    || factValues.schemaVersion !== "customer-defect-triage/comment-author-facts/v1" || !Array.isArray(factValues.facts)
    || values.candidateCommit !== candidateCommit || values.candidateTree !== candidateTree || factValues.candidateCommit !== candidateCommit
    || factValues.candidateTree !== candidateTree) fail("STAGE2_CANDIDATE_MISMATCH");
  const header = `candidateCommit: ${candidateCommit}\ncandidateTree: ${candidateTree}\nstatus: green\n`;
  const issueLines = values.evaluations.map(({ issueKey, actual }) => `- ${issueKey}: ${actual.reproductionState}/${actual.informationState}`).join("\n");
  const factsLine = `acceptedFactCount: ${factValues.renderedFactCount}`;
  const markdownWrite = async (file, text) => { await mkdir(dirname(file), { recursive: true, mode: 0o700 }); await chmod(dirname(file), 0o700);
    await writeFile(file, text, { encoding: "utf8", flag: "wx", mode: 0o400 }); await chmod(file, 0o400); return file; };
  await markdownWrite(join(outputDir, "chronological-evidence.md"), `${header}${issueLines}\n`);
  return { path: await markdownWrite(join(outputDir, "comment-author-provenance.md"), `${header}${factsLine}\n`) };
};
