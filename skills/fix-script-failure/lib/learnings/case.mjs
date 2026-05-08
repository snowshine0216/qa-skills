import { join } from 'node:path';
import { writePattern } from './pattern.mjs';

export function buildCaseId({ date, tcId, status, commitSha }) {
  const sha7 = String(commitSha).slice(0, 7);
  return `${date}__${tcId}__${status}__${sha7}`;
}

export function writeCase(rootDir, caseData) {
  const id = buildCaseId(caseData);
  const filePath = join(rootDir, 'cases', `${id}.md`);

  const data = {
    id,
    tc_id: caseData.tcId,
    spec_file: caseData.specFile,
    status: caseData.status,
    iterations: caseData.iterations,
    matched_pattern: caseData.matchedPattern || '',
    verify_signal: caseData.verifySignal || '',
    commit_sha: caseData.commitSha,
  };

  const body =
    `# Error\n\n${caseData.errorMsg}\n\n` +
    `# Diff summary\n\n${caseData.diffSummary}\n`;

  writePattern(filePath, data, body);
  return filePath;
}
