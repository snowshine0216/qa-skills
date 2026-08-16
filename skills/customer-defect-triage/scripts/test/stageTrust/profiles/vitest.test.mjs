import { expect, it } from "vitest";
import { validEvidenceProfile } from "../../../lib/stageTrust/profiles.mjs";
import { evidenceBytes } from "../evidenceFixtures.mjs";
import { oid, root, tree, vitestReport } from "../profileFixtures.mjs";

const valid = (profile, report) => validEvidenceProfile(profile, JSON.stringify(report), oid, tree, 0, [], root);

it("requires rooted Vitest suites, aggregates, and passing assertions", () => {
  const report = vitestReport("stage3-summary-tests");
  expect(valid("stage3-summary-tests", report)).toBe(true);
  const copies = [{ ...report, testResults: report.testResults.map((suite) => ({ ...suite, name: suite.name.split("/").at(-1) })) },
    { ...report, numPassedTests: 2, numTotalTests: 2 }, { ...report, success: false },
    { ...report, testResults: [{ ...report.testResults[0], assertionResults: [{ ...report.testResults[0].assertionResults[0], status: "failed" }] }] }];
  expect(copies.every((copy) => !valid("stage3-summary-tests", copy))).toBe(true);
  expect(validEvidenceProfile("stage4-owner-evaluation", evidenceBytes("stage4-owner-evaluation", oid, tree), oid, tree, 0, [], root)).toBe(true);
});

it("binds A1 suite identities to documented repository-relative paths", () => {
  const report = vitestReport("stage2-a1-tests");
  expect(valid("stage2-a1-tests", report)).toBe(true);
  const copied = structuredClone(report);
  copied.testResults[2].name = `${root}/skills/customer-defect-triage/scripts/test/gateCapsule.test.mjs`;
  expect(valid("stage2-a1-tests", copied)).toBe(false);
  const counterfeit = structuredClone(report);
  counterfeit.testResults[2].name = `${root}/skills/counterfeit/scripts/test/stageTrust/gateCapsule.test.mjs`;
  expect(valid("stage2-a1-tests", counterfeit)).toBe(false);
});

it("accepts authentic Vitest 4 logical suite counters", () => {
  const report = vitestReport("stage2-a1-tests", root);
  report.numPassedTestSuites = 12;
  report.numTotalTestSuites = 12;
  expect(valid("stage2-a1-tests", report)).toBe(true);
  report.numTotalTestSuites = 11;
  expect(valid("stage2-a1-tests", report)).toBe(false);
});

it("rejects file, assertion, and status drift in active Vitest JSON", () => {
  const mutations = [(value) => ({ ...value, testResults: [...value.testResults, value.testResults[0]] }),
    (value) => ({ ...value, testResults: value.testResults.slice(1) }),
    (value) => ({ ...value, testResults: [...value.testResults, { ...value.testResults[0], name: `${root}/skills/customer-defect-triage/scripts/test/extra.test.mjs` }] }),
    (value) => ({ ...value, numPendingTests: 1 }), (value) => ({ ...value, numTodoTests: 1 }),
    (value) => ({ ...value, testResults: [{ ...value.testResults[0], assertionResults: [{ ...value.testResults[0].assertionResults[0], status: "failed" }] }, ...value.testResults.slice(1)] }),
    (value) => ({ ...value, testResults: value.testResults.map((suite, index) => index === 1 ? { ...suite, assertionResults: [{ ...suite.assertionResults[0], fullName: value.testResults[0].assertionResults[0].fullName }] } : suite) })];
  expect(mutations.every((mutate) => !valid("stage2-a1-tests", mutate(vitestReport("stage2-a1-tests", root))))).toBe(true);
});
