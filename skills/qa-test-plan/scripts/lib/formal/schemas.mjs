// Schema ids of the formal records and the small checks their validators share. Pure.
export const TLC_RUN = 'formal-tlc-run/v1';
export const TLC_RUN_POINTER = 'formal-tlc-run-pointer/v1';
export const COVERAGE = 'formal-coverage/v1';
export const PBT_RUN = 'formal-pbt-run/v1';
export const FIXTURE_CATALOG = 'formal-fixture-catalog/v1';

export const PURPOSES = Object.freeze(['check', 'able-to-fail', 'base']);
export const TRIAGE = Object.freeze(['real', 'noise', 'tool', 'lead', 'untriaged']);

const RULE = /^\w+$/;
const ISO = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/;

export const isCount = value => Number.isInteger(value) && value >= 0;
export const countOrNull = value => value === null || isCount(value);
export const isoOrNull = value => value === null || (typeof value === 'string' && ISO.test(value));
export const isExit = value => value === null || Number.isInteger(value);
// A path a record may hold: relative (to the main checkout) with no parent steps, or null.
export const relativeOrNull = value => value === null
  || (typeof value === 'string' && value !== '' && !value.startsWith('/') && !/^[A-Za-z]:/.test(value)
    && !value.split('/').includes('..') && !value.startsWith('~'));
export const isRuleName = value => typeof value === 'string' && RULE.test(value);
export const ruleSteps = list => list === null
  || (Array.isArray(list) && list.every(item => isRuleName(item?.name) && countOrNull(item?.steps)));
export const ruleNames = list => list === null || (Array.isArray(list) && list.every(isRuleName));

// One problem message per failed check, in order.
export const problemsOf = checks => checks.filter(([ok]) => !ok).map(([, message]) => message);
