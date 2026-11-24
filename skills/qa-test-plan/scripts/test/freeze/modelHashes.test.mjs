import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { baseModelFiles, modelHashes } from '../../lib/freeze/modelHashes.mjs';

const sha = text => createHash('sha256').update(text).digest('hex');
const surface = { id: 'report-editor', module: 'ReportWorkingInstance', view: 'view.ts', contract: 'R1' };

describe('modelHashes', () => {
  it('records the surface and contract, and maps each feature and base file name to its sha256, sorted by name', () => {
    const result = modelHashes({
      surface,
      feature: [{ name: 'view-de.ts', content: 'v' }, { name: 'DE.tla', content: Buffer.from('t') }, { name: 'coverage.md', content: 'c' }],
      base: [{ name: 'view.ts', content: 'bv' }, { name: 'ReportWorkingInstance.tla', content: 'bt' }],
    });
    expect(result).toEqual({
      surface: 'report-editor',
      contract: 'R1',
      feature: { 'DE.tla': sha('t'), 'coverage.md': sha('c'), 'view-de.ts': sha('v') },
      base: { 'ReportWorkingInstance.tla': sha('bt'), 'view.ts': sha('bv') },
    });
    expect(Object.keys(result.feature)).toEqual(['DE.tla', 'coverage.md', 'view-de.ts']);
  });

  it('records a null surface and contract when no module extends a registered base', () => {
    expect(modelHashes({ surface: null, feature: [], base: [] })).toEqual({ surface: null, contract: null, feature: {}, base: {} });
  });

  it('records why there is no surface when given a reason', () => {
    expect(modelHashes({ surface: null, surfaceReason: 'no module EXTENDS a registered base', feature: [], base: [] }))
      .toEqual({ surface: null, contract: null, surfaceReason: 'no module EXTENDS a registered base', feature: {}, base: {} });
  });

  it('names the base files a feature module depends on, keyed by file name', () => {
    expect(baseModelFiles(surface)).toEqual(['ReportWorkingInstance.tla', 'view.ts', 'ReportWorkingInstance.cfg']);
  });
});
