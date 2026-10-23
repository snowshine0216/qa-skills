import { plainCell } from '../tableCells.mjs';
import { planError } from '../errors.mjs';

function enumValue(row, key, values, filePath, label = key) {
  if (!values.includes(row[key])) throw planError(filePath, `unknown ${label} at line ${row.source.line}: ${row[key]}`);
}

export function validateRun(run) {
  const filePath = run.filePath;
  for (const row of run.summary) {
    enumValue(row, 'priority', ['P0', 'P1', 'P2', 'All'], filePath, 'Summary priority');
    for (const key of ['pass', 'fail', 'blocked', 'notRun', 'total']) {
      if (!/^\d+$/.test(plainCell(row.rawCells[['priority', 'pass', 'fail', 'blocked', 'notRun', 'total'].indexOf(key)]))) {
        throw planError(filePath, `malformed Summary ${key} at line ${row.source.line}: expected nonnegative integer`);
      }
    }
  }
  for (const row of [...run.results, ...run.automationCandidates]) {
    enumValue(row, 'priority', ['P0', 'P1', 'P2'], filePath, 'priority');
    if (!/^TC-[\w-]+$/.test(row.case)) throw planError(filePath, `malformed Case at line ${row.source.line}`);
  }
  for (const row of run.results) enumValue(row, 'result', ['pass', 'fail', 'blocked', 'not run', 'running'], filePath, 'Result');
  for (const row of run.findings) {
    enumValue(row, 'kind', ['product (confirmed)', 'product (suspected)', 'tool', 'automation', 'blocker', 'excluded', 'setup', 'manual'], filePath, 'Kind');
    enumValue(row, 'verdict', ['', 'real', 'duplicate', 'false-alarm', 'needs-info'], filePath, 'Verdict');
  }
  for (const row of run.defectCandidates) {
    enumValue(row, 'verdict', ['', 'real', 'duplicate', 'false-alarm', 'needs-info'], filePath, 'Verdict');
    enumValue(row, 'reason', ['', 'env', 'test-object', 'plan', 'tool', 'by-design'], filePath, 'Reason');
  }
  for (const row of run.testObjects) {
    enumValue(row, 'planStatus', ['existing', 'to-create', 'to-create (unverified)', 'prerequisite'], filePath, 'Plan status');
  }
  return run;
}
