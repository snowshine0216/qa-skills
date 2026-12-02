import { plainCell } from '../tableCells.mjs';
import { planError } from '../errors.mjs';

const PRIORITIES = ['P0', 'P1', 'P2', 'P3'];
const FALSE_ALARM_REASONS = ['env', 'test-object', 'plan', 'tool', 'by-design'];
const FALSE_ALARM_REASON_PATTERN = new RegExp(`^(${FALSE_ALARM_REASONS.join('|')})(?=$|[:\\-–—\\s])`);

function enumValue(row, key, values, filePath, label = key) {
  if (!values.includes(row[key])) throw planError(filePath, `unknown ${label} at line ${row.source.line}: ${row[key]}`);
}

function reasonCategory(reason, row, filePath) {
  if (!reason || row.verdict !== 'false-alarm') return null;
  const match = FALSE_ALARM_REASON_PATTERN.exec(reason);
  if (!match) throw planError(filePath, `unknown Reason at line ${row.source.line}: ${reason}`);
  return match[1];
}

export function validateRun(run) {
  const filePath = run.filePath;
  for (const row of run.summary) {
    enumValue(row, 'priority', [...PRIORITIES, 'All'], filePath, 'Summary priority');
    for (const key of ['pass', 'fail', 'blocked', 'notRun', 'total']) {
      if (!/^\d+$/.test(plainCell(row.rawCells[['priority', 'pass', 'fail', 'blocked', 'notRun', 'total'].indexOf(key)]))) {
        throw planError(filePath, `malformed Summary ${key} at line ${row.source.line}: expected nonnegative integer`);
      }
    }
  }
  for (const row of [...run.results, ...run.automationCandidates]) {
    enumValue(row, 'priority', PRIORITIES, filePath, 'priority');
    if (!/^TC-[\w-]+$/.test(row.case)) throw planError(filePath, `malformed Case at line ${row.source.line}`);
  }
  for (const row of run.results) enumValue(row, 'result', ['pass', 'fail', 'blocked', 'not run', 'running'], filePath, 'Result');
  for (const row of run.findings) {
    enumValue(row, 'kind', ['product (confirmed)', 'product (suspected)', 'product (intermittent)', 'tool', 'automation', 'blocker', 'excluded', 'setup', 'manual'], filePath, 'Kind');
    enumValue(row, 'verdict', ['', 'real', 'duplicate', 'false-alarm', 'needs-info'], filePath, 'Verdict');
  }
  const defectCandidates = run.defectCandidates.map(row => {
    enumValue(row, 'verdict', ['', 'real', 'duplicate', 'false-alarm', 'needs-info'], filePath, 'Verdict');
    return { ...row, reasonCategory: reasonCategory(row.reason, row, filePath) };
  });
  for (const row of run.testObjects) {
    enumValue(row, 'planStatus', ['existing', 'to-create', 'to-create (unverified)', 'prerequisite'], filePath, 'Plan status');
  }
  return { ...run, defectCandidates };
}
