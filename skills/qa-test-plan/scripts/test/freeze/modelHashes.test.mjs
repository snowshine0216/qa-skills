import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { BASE_MODEL_FILES, modelHashes } from '../../lib/freeze/modelHashes.mjs';

const sha = text => createHash('sha256').update(text).digest('hex');

describe('modelHashes', () => {
  it('maps each feature and base file name to its sha256, sorted by name', () => {
    const result = modelHashes({
      feature: [{ name: 'view-de.ts', content: 'v' }, { name: 'DE.tla', content: Buffer.from('t') }, { name: 'coverage.md', content: 'c' }],
      base: [{ name: 'view.ts', content: 'bv' }, { name: 'ReportWorkingInstance.tla', content: 'bt' }],
    });
    expect(result).toEqual({
      feature: { 'DE.tla': sha('t'), 'coverage.md': sha('c'), 'view-de.ts': sha('v') },
      base: { 'ReportWorkingInstance.tla': sha('bt'), 'view.ts': sha('bv') },
    });
    expect(Object.keys(result.feature)).toEqual(['DE.tla', 'coverage.md', 'view-de.ts']);
  });

  it('names the base files a feature module depends on', () => {
    expect(BASE_MODEL_FILES).toEqual(['ReportWorkingInstance.tla', 'view.ts']);
  });
});
