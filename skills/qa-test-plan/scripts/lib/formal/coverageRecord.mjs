// formal-coverage/v1: one check-model-coverage run over a feature folder, written to <feature-dir>/formal/coverage.json.
// Pure. An arrow is covered when its coverage.md row names cases, not tested when the row gives a disposition, and
// unmapped otherwise (no row, or a row with neither). casesUsed lists the cases named on rows of model arrows.
import { arrowKey } from '../model/modelArrows.mjs';
import { COVERAGE, countOrNull, isExit, isCount, isoOrNull, problemsOf } from './schemas.mjs';

const CASE = /^TC-\d+$/;

function statusOf(row) {
  if (row?.cases?.length) return 'covered';
  return row?.disposition ? 'notTested' : 'unmapped';
}

export function buildCoverage({ at, wallMs, graphStates, arrows, rows, exit }) {
  const byKey = new Map(rows.map(row => [arrowKey(row), row]));
  const matched = arrows.map(arrow => byKey.get(arrowKey(arrow)));
  const count = status => matched.filter(row => statusOf(row) === status).length;
  const casesUsed = [...new Set(matched.flatMap(row => row?.cases ?? []))].sort();
  return Object.freeze({
    schema: COVERAGE, at, wallMs, graphStates, arrows: arrows.length,
    covered: count('covered'), notTested: count('notTested'), unmapped: count('unmapped'), casesUsed, exit,
  });
}

export function validateCoverage(record) {
  const counts = ['arrows', 'covered', 'notTested', 'unmapped'].every(key => isCount(record?.[key]));
  return problemsOf([
    [record?.schema === COVERAGE, `schema must be ${COVERAGE}`],
    [isoOrNull(record.at) && record.at !== null, 'at must be an ISO time'],
    [countOrNull(record.wallMs) && countOrNull(record.graphStates), 'wallMs and graphStates must be counts or null'],
    [counts, 'arrows, covered, notTested and unmapped must be counts'],
    [!counts || record.covered + record.notTested + record.unmapped === record.arrows, 'covered, notTested and unmapped must add up to arrows'],
    [Array.isArray(record.casesUsed) && record.casesUsed.every(id => CASE.test(id)), 'casesUsed must list TC-n ids'],
    [isExit(record.exit) && record.exit !== null, 'exit must be an integer'],
  ]);
}
