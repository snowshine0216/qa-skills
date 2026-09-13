import { createHash } from 'node:crypto';
import { posix } from 'node:path';
export const CANONICAL_NODE_LABELS = Object.freeze([
  'Customer issue',
  'Introducing change',
  'Affected artifact',
  'Applicable tests',
  'Investigation',
  'Learning action',
]);
const DERIVATIVE_ROOT = 'docs/design/customer-defect-trends/recovery-reference';
const SOURCE_ROOT = '.scratch/customer-defect-enhancements/followup-2026-09-11/prototypes/dashboard-followup/';
const REQUIREMENTS_PATH = 'docs/plans/customer-defect-trends-recovery/requirements-and-evidence.md';
const REQUIRED_ROWS = new Map([
  ['README.md', 'operator-notes'],
  ['index.html', 'portable-entrypoint'],
  ['app.mjs', 'restored-c-layout'],
  ['styles.css', 'restored-c-presentation'],
  ['assets/source-sans-3-latin-400.woff2', 'font'],
  ['assets/source-sans-3-latin-600.woff2', 'font'],
  ['assets/source-serif-4-latin-700.woff2', 'font'],
  ['licences/OFL-1.1.txt', 'font-licence'],
]);
const HASH = /^[a-f0-9]{64}$/;
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const issue = (code, path, expected, actual) => ({ code, path, expected, actual });
const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isSafeRelativePath = (value) => typeof value === 'string'
  && value.length > 0
  && !posix.isAbsolute(value)
  && !value.includes('\\')
  && !value.split('/').includes('..')
  && posix.normalize(value) === value;
const isText = (value) => typeof value === 'string' && value.trim().length > 0;
const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
const isApprovedSource = (path) => isSafeRelativePath(path) && path.startsWith(SOURCE_ROOT);
const isApprovedAcceptance = (path) => isSafeRelativePath(path) && (
  path.startsWith('docs/plans/')
  || path === '.scratch/customer-defect-enhancements/quantitative-contract.md'
  || path.startsWith('.scratch/customer-defect-enhancements/issues/')
  || path.startsWith(SOURCE_ROOT)
);
const readDigest = (readBytes, path) => {
  try {
    const bytes = readBytes(path);
    return bytes === undefined || bytes === null ? null : digest(bytes);
  } catch {
    return null;
  }
};
const checkDigest = ({ readBytes, path, expected, code }) => {
  const actual = readDigest(readBytes, path);
  return actual === expected ? [] : [issue(code, path, expected, actual)];
};
const checkNodeOrder = (manifest) => {
  const actual = manifest?.restoredC?.nodeLabels;
  return JSON.stringify(actual) === JSON.stringify(CANONICAL_NODE_LABELS)
    ? []
    : [issue('NODE_ORDER_MISMATCH', 'restoredC.nodeLabels', CANONICAL_NODE_LABELS, actual)];
};
const checkAcceptanceInputs = (manifest, readBytes) => (
  Array.isArray(manifest.acceptanceInputs) ? manifest.acceptanceInputs : []
).flatMap((entry, index) => {
  if (!isObject(entry)) return [issue('INVALID_REFERENCE_INPUT', `acceptanceInputs.${index}`, 'object', entry)];
  if (!isApprovedAcceptance(entry?.path)) {
    return [issue('INVALID_REFERENCE_PATH', `acceptanceInputs.${index}.path`, 'approved acceptance-input path', entry?.path)];
  }
  if (!isText(entry.purpose) || !HASH.test(entry.sha256 ?? '')) {
    return [issue('INVALID_REFERENCE_INPUT', `acceptanceInputs.${index}`, 'path, purpose and digest', entry)];
  }
  return checkDigest({
    readBytes,
    path: entry.path,
    expected: entry.sha256,
    code: 'ACCEPTANCE_DIGEST_MISMATCH',
  });
});
const derivativePath = (manifest, row) => posix.join(manifest.derivativeRoot, row.relativePath);
const checkFileDigests = (manifest, readBytes) => (
  Array.isArray(manifest.files) ? manifest.files : []
).flatMap((row, index) => {
  if (!isSafeRelativePath(row?.relativePath)) {
    return [issue('INVALID_REFERENCE_PATH', `files.${index}.relativePath`, 'safe relative path', row?.relativePath)];
  }
  const sourceIssues = row.sourcePath === null || !isApprovedSource(row.sourcePath)
    ? []
    : checkDigest({ readBytes, path: row.sourcePath, expected: row.sourceSha256, code: 'SOURCE_DIGEST_MISMATCH' });
  return [...sourceIssues, ...checkDigest({
    readBytes,
    path: derivativePath(manifest, row),
    expected: row.derivativeSha256,
    code: 'DERIVATIVE_DIGEST_MISMATCH',
  })];
});
const checkLicences = (manifest, readBytes) => {
  const rows = Array.isArray(manifest.files) ? manifest.files : [];
  const rowByPath = new Map(rows.filter(isObject).map((row) => [row.relativePath, row]));
  return rows.filter((row) => row?.purpose === 'font').flatMap((row) => {
    const licence = rowByPath.get(row.licenceRef);
    const readable = manifest.derivativeRoot === DERIVATIVE_ROOT && licence && isSafeRelativePath(licence.relativePath);
    const licenceDigest = readable ? readDigest(readBytes, derivativePath(manifest, licence)) : null;
    return licence && licence.purpose === 'font-licence' && licenceDigest === licence.derivativeSha256
      ? []
      : [issue('MISSING_LICENCE', row.relativePath, row.licenceRef, licenceDigest)];
  });
};
const checkRequiredInputs = (manifest) => {
  const inputs = Array.isArray(manifest.acceptanceInputs) ? manifest.acceptanceInputs : [];
  const paths = inputs.map((entry) => entry?.path);
  const duplicateIssues = new Set(paths).size === paths.length
    ? [] : [issue('DUPLICATE_REFERENCE_PATH', 'acceptanceInputs', 'unique paths', paths)];
  const required = inputs.some((entry) => entry?.path === REQUIREMENTS_PATH && entry?.purpose === 'R01-R15 acceptance baseline')
    ? [] : [issue('REQUIRED_ACCEPTANCE_INPUT_MISSING', 'acceptanceInputs', REQUIREMENTS_PATH, paths)];
  return [...duplicateIssues, ...required];
};
const checkRequiredRows = (manifest) => {
  const rows = Array.isArray(manifest.files) ? manifest.files : [];
  const paths = rows.map((row) => row?.relativePath);
  const sourcePaths = rows.map((row) => row?.sourcePath).filter(Boolean);
  const duplicates = new Set(paths).size === paths.length && new Set(sourcePaths).size === sourcePaths.length
    ? [] : [issue('DUPLICATE_REFERENCE_PATH', 'files', 'unique relative and source paths', { paths, sourcePaths })];
  const missing = [...REQUIRED_ROWS].flatMap(([path, purpose]) => rows.some((row) => row?.relativePath === path && row?.purpose === purpose)
    ? [] : [issue('REQUIRED_REFERENCE_ROW_MISSING', 'files', { path, purpose }, null)]);
  return [...duplicates, ...missing];
};
const checkRowShape = (row, index) => {
  const path = `files.${index}`;
  if (!isObject(row)) return [issue('INVALID_REFERENCE_ROW', path, 'object', row)];
  const licenceValid = has(row, 'licenceRef') && (row.purpose === 'font' ? isSafeRelativePath(row.licenceRef) : row.licenceRef === null);
  const sourceValid = row.purpose === 'font-licence'
    ? row.sourcePath === null && row.sourceSha256 === null
    : isApprovedSource(row.sourcePath) && HASH.test(row.sourceSha256 ?? '');
  const valid = isSafeRelativePath(row.relativePath)
    && isText(row.purpose)
    && sourceValid
    && HASH.test(row.derivativeSha256 ?? '')
    && isObject(row.sanitization)
    && isText(row.sanitization.policy)
    && isText(row.sanitization.version)
    && licenceValid;
  const pathIssues = [
    ...(!isSafeRelativePath(row.relativePath) ? [issue('INVALID_REFERENCE_PATH', `${path}.relativePath`, 'safe relative path', row.relativePath)] : []),
    ...(row.sourcePath !== null && !isApprovedSource(row.sourcePath) ? [issue('INVALID_REFERENCE_PATH', `${path}.sourcePath`, SOURCE_ROOT, row.sourcePath)] : []),
    ...(row.purpose === 'font' && !isSafeRelativePath(row.licenceRef) ? [issue('INVALID_REFERENCE_PATH', `${path}.licenceRef`, 'safe relative path', row.licenceRef)] : []),
  ];
  return valid ? [] : [...pathIssues, issue('INVALID_REFERENCE_ROW', path, 'complete immutable row', row)];
};
const checkRows = (manifest) => (Array.isArray(manifest.files) ? manifest.files : [])
  .flatMap(checkRowShape);
const checkShape = (manifest) => {
  if (!isObject(manifest)) return [issue('INVALID_MANIFEST', '$', 'object', manifest)];
  const issues = [];
  if (manifest.schema !== 'cdt-reference-manifest/v1') {
    issues.push(issue('INVALID_MANIFEST', 'schema', 'cdt-reference-manifest/v1', manifest.schema));
  }
  if (manifest.derivativeRoot !== DERIVATIVE_ROOT) {
    issues.push(issue('INVALID_REFERENCE_PATH', 'derivativeRoot', DERIVATIVE_ROOT, manifest.derivativeRoot));
  }
  if (!Number.isInteger(manifest.revision) || manifest.revision < 1) {
    issues.push(issue('INVALID_MANIFEST_REVISION', 'revision', 'positive integer', manifest.revision));
  }
  if (!Array.isArray(manifest.files) || manifest.files.length === 0) {
    issues.push(issue('INVALID_MANIFEST', 'files', 'non-empty array', manifest.files));
  }
  if (!Array.isArray(manifest.acceptanceInputs) || manifest.acceptanceInputs.length === 0) {
    issues.push(issue('INVALID_MANIFEST', 'acceptanceInputs', 'non-empty array', manifest.acceptanceInputs));
  }
  return issues;
};
export const verifyReference = ({ manifest, readBytes }) => {
  const shapeIssues = checkShape(manifest);
  if (!isObject(manifest)) return { valid: false, issues: shapeIssues };
  const issues = [
    ...shapeIssues,
    ...checkNodeOrder(manifest),
    ...checkRequiredInputs(manifest),
    ...checkRequiredRows(manifest),
    ...checkRows(manifest),
    ...checkAcceptanceInputs(manifest, readBytes),
    ...(manifest.derivativeRoot === DERIVATIVE_ROOT ? checkFileDigests(manifest, readBytes) : []),
    ...checkLicences(manifest, readBytes),
  ];
  return { valid: issues.length === 0, issues };
};
