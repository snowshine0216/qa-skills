import { readRecoveredAuthorityBytes } from '../cli/fixtures/recoveredAuthority.mjs';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  CANONICAL_NODE_LABELS,
  verifyReference,
} from '../../scripts/lib/contract/reference.mjs';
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
describe('verifyReference', () => {
  it('verifies the tracked sanitized reference against its frozen sources', () => {
    const manifestPath = join(repoRoot, 'docs/design/customer-defect-trends/recovery-reference/manifest.json');
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    expect(verifyReference({
      manifest,
      readBytes: readRecoveredAuthorityBytes,
    })).toEqual({ valid: true, issues: [] });
  });
  it('retains restored-C detail, PR, and later-test evidence interactions', () => {
    const app = readFileSync(join(repoRoot, `${derivativeRoot}/app.mjs`), 'utf8');
    expect(app).toContain('Open case detail');
    expect(app).toContain('Source PR #20507');
    expect(app).toContain('Later evidence: August 2026 Library 26.09 browser runs');
    expect(app).toContain('updateUrl({ detail:');
  });
  it('accepts a hash-bound portable restored-C reference', () => {
    expect(verify(makeFixture())).toEqual({ valid: true, issues: [] });
  });
  it('rejects a changed selected restored-C source', () => {
    const fixture = makeFixture();
    fixture.files.set(`${sourceRoot}/src/variant-c.mjs`, Buffer.from('changed selected C'));
    expect(verify(fixture)).toMatchObject({
      valid: false,
      issues: [expect.objectContaining({ code: 'SOURCE_DIGEST_MISMATCH' })],
    });
  });
  it('rejects a font whose required licence is absent', () => {
    const fixture = makeFixture();
    fixture.files.delete(`${derivativeRoot}/licences/OFL-1.1.txt`);
    expect(verify(fixture)).toMatchObject({
      valid: false,
      issues: expect.arrayContaining([
        expect.objectContaining({ code: 'MISSING_LICENCE' }),
      ]),
    });
  });
  it('rejects drift in an accepted requirement input', () => {
    const fixture = makeFixture();
    fixture.files.set(requirementPath, Buffer.from('R01 changed'));
    expect(verify(fixture)).toMatchObject({
      valid: false,
      issues: expect.arrayContaining([
        expect.objectContaining({ code: 'ACCEPTANCE_DIGEST_MISMATCH' }),
      ]),
    });
  });
  it('rejects reordered restored-C node labels', () => {
    const fixture = makeFixture();
    fixture.manifest.restoredC.nodeLabels = [
      CANONICAL_NODE_LABELS[0],
      CANONICAL_NODE_LABELS[2],
      CANONICAL_NODE_LABELS[1],
      ...CANONICAL_NODE_LABELS.slice(3),
    ];
    expect(verify(fixture)).toMatchObject({
      valid: false,
      issues: expect.arrayContaining([
        expect.objectContaining({ code: 'NODE_ORDER_MISMATCH' }),
      ]),
    });
  });
  it('does not read changing production facts outside the selected inputs', () => {
    const fixture = makeFixture();
    fixture.files.set('production/live-942-records.json', Buffer.from('changed'));
    const reads = [];
    const result = verifyReference({
      manifest: fixture.manifest,
      readBytes: (path) => {
        reads.push(path);
        return fixture.files.get(path);
      },
    });
    expect(result.valid).toBe(true);
    expect(reads).not.toContain('production/live-942-records.json');
  });
  it('rejects deletion or repurposing of any immutable reference row', () => {
    const deleted = makeFixture();
    deleted.manifest.files = deleted.manifest.files.filter(({ relativePath }) => relativePath !== 'app.mjs');
    const repurposed = makeFixture();
    repurposed.manifest.files.find(({ relativePath }) => relativePath === 'app.mjs').purpose = 'optional-note';
    for (const fixture of [deleted, repurposed]) {
      expect(verify(fixture).issues).toEqual(expect.arrayContaining([
        expect.objectContaining({ code: 'REQUIRED_REFERENCE_ROW_MISSING' }),
      ]));
    }
  });
  it('rejects missing R01-R15 input, non-positive revision and duplicate paths', () => {
    const noRequirements = makeFixture();
    noRequirements.manifest.acceptanceInputs = [];
    const badRevision = makeFixture();
    badRevision.manifest.revision = 0;
    const duplicate = makeFixture();
    duplicate.manifest.files = [...duplicate.manifest.files, duplicate.manifest.files[0]];
    const duplicateSource = makeFixture();
    duplicateSource.manifest.files[1].sourcePath = duplicateSource.manifest.files[0].sourcePath;
    expect(verify(noRequirements).issues).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'REQUIRED_ACCEPTANCE_INPUT_MISSING' })]));
    expect(verify(badRevision).issues).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'INVALID_MANIFEST_REVISION' })]));
    expect(verify(duplicate).issues).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'DUPLICATE_REFERENCE_PATH' })]));
    expect(verify(duplicateSource).issues).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'DUPLICATE_REFERENCE_PATH' })]));
  });
  it('rejects incomplete sanitization and licence metadata', () => {
    const noPolicy = makeFixture();
    delete noPolicy.manifest.files[0].sanitization.policy;
    const noLicenceField = makeFixture();
    delete noLicenceField.manifest.files.find(({ purpose }) => purpose === 'font').licenceRef;
    for (const fixture of [noPolicy, noLicenceField]) {
      expect(verify(fixture).issues).toEqual(expect.arrayContaining([
        expect.objectContaining({ code: 'INVALID_REFERENCE_ROW' }),
      ]));
    }
  });
  it.each([
    ['source traversal', (manifest) => { manifest.files[0].sourcePath = '../secret'; }],
    ['unapproved source root', (manifest) => { manifest.files[0].sourcePath = 'skills/customer-defect-trends/private.json'; }],
    ['licence traversal', (manifest) => { manifest.files.find(({ purpose }) => purpose === 'font').licenceRef = '../OFL.txt'; }],
    ['absolute licence', (manifest) => { manifest.files.find(({ purpose }) => purpose === 'font').licenceRef = '/tmp/OFL.txt'; }],
  ])('rejects unsafe reference paths: %s', (_label, mutate) => {
    const fixture = makeFixture();
    mutate(fixture.manifest);
    expect(verify(fixture).issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'INVALID_REFERENCE_PATH' }),
    ]));
  });
  it.each([
    ['null file row', (manifest) => { manifest.files[0] = null; }, 'INVALID_REFERENCE_ROW'],
    ['primitive file row', (manifest) => { manifest.files[0] = 'bad'; }, 'INVALID_REFERENCE_ROW'],
    ['null acceptance row', (manifest) => { manifest.acceptanceInputs[0] = null; }, 'INVALID_REFERENCE_INPUT'],
  ])('returns a typed issue without throwing for %s', (_label, mutate, code) => {
    const fixture = makeFixture();
    mutate(fixture.manifest);
    expect(() => verify(fixture)).not.toThrow();
    expect(verify(fixture).issues).toEqual(expect.arrayContaining([expect.objectContaining({ code })]));
  });
});
