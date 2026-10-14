
import { createHash } from 'node:crypto'

import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { CANONICAL_NODE_LABELS, verifyReference } from '../../scripts/lib/contract/reference.mjs'

const digest = (value) => createHash('sha256').update(value).digest('hex');

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '../../../..');

const derivativeRoot = 'docs/design/customer-defect-trends/recovery-reference';

const sourceRoot = '.scratch/customer-defect-enhancements/followup-2026-09-11/prototypes/dashboard-followup';

const requirementPath = 'docs/plans/customer-defect-trends-recovery/requirements-and-evidence.md';

const requiredRows = [
  ['README.md', 'README.md', 'operator-notes'],
  ['index.html', 'index.html', 'portable-entrypoint'],
  ['app.mjs', 'src/variant-c.mjs', 'restored-c-layout'],
  ['styles.css', 'variants.css', 'restored-c-presentation'],
  ['assets/source-sans-3-latin-400.woff2', 'assets/source-sans-3-latin-400.woff2', 'font'],
  ['assets/source-sans-3-latin-600.woff2', 'assets/source-sans-3-latin-600.woff2', 'font'],
  ['assets/source-serif-4-latin-700.woff2', 'assets/source-serif-4-latin-700.woff2', 'font'],
  ['licences/OFL-1.1.txt', null, 'font-licence'],
];

const makeFixture = () => {
  const requirementBytes = Buffer.from('R01-R15 accepted');
  const files = new Map([[requirementPath, requirementBytes]]);
  const rows = requiredRows.map(([relativePath, sourceRelative, purpose]) => {
    const derivativeBytes = Buffer.from(`derivative:${relativePath}`);
    const sourcePath = sourceRelative === null ? null : `${sourceRoot}/${sourceRelative}`;
    const sourceBytes = sourcePath === null ? null : Buffer.from(`source:${sourceRelative}`);
    files.set(`${derivativeRoot}/${relativePath}`, derivativeBytes);
    if (sourcePath) files.set(sourcePath, sourceBytes);
    return {
      relativePath,
      sourcePath,
      purpose,
      sourceSha256: sourceBytes === null ? null : digest(sourceBytes),
      derivativeSha256: digest(derivativeBytes),
      sanitization: { policy: purpose === 'font' ? 'byte-preserving-font' : 'portable-restored-c-only', version: '1' },
      licenceRef: purpose === 'font' ? 'licences/OFL-1.1.txt' : null,
    };
  });
  const manifest = {
    schema: 'cdt-reference-manifest/v1',
    revision: 1,
    derivativeRoot,
    restoredC: { nodeLabels: CANONICAL_NODE_LABELS },
    acceptanceInputs: [
      { path: requirementPath, purpose: 'R01-R15 acceptance baseline', sha256: digest(requirementBytes) },
    ],
    files: rows,
  };
  return { files, manifest };
};

const verify = ({ files, manifest }) => verifyReference({
  manifest,
  readBytes: (path) => files.get(path),
});

export { repoRoot, derivativeRoot, sourceRoot, requirementPath, makeFixture, verify }
