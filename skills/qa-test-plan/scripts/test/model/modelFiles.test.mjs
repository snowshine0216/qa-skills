import { describe, expect, it } from 'vitest';
import { modelFiles } from '../../lib/model/modelFiles.mjs';

const tla = (name, text) => ({ name, text });

describe('modelFiles', () => {
  it('picks the module that extends the base, its cfg and the feature view', () => {
    const files = [
      tla('DerivedElementsOnBase.tla', 'EXTENDS ReportWorkingInstance\n'),
      { name: 'DerivedElementsOnBase.cfg' }, { name: 'DerivedElementsOnBaseChart.cfg' },
      { name: 'view-de.ts' }, { name: 'coverage.md' }, { name: 'report.md' },
    ];
    expect(modelFiles(files)).toEqual({ spec: 'DerivedElementsOnBase.tla', cfg: 'DerivedElementsOnBase.cfg', view: 'view-de.ts' });
  });

  it('ignores the base view and modules that do not extend the base', () => {
    const files = [tla('Helper.tla', 'EXTENDS Naturals'), tla('F.tla', 'EXTENDS Naturals, ReportWorkingInstance'),
      { name: 'F.cfg' }, { name: 'view.ts' }, { name: 'view-f.ts' }];
    expect(modelFiles(files)).toEqual({ spec: 'F.tla', cfg: 'F.cfg', view: 'view-f.ts' });
  });

  it('explains what is missing or ambiguous', () => {
    expect(() => modelFiles([{ name: 'notes.md' }])).toThrow('no .tla module that EXTENDS ReportWorkingInstance');
    expect(() => modelFiles([tla('A.tla', 'EXTENDS ReportWorkingInstance'), tla('B.tla', 'EXTENDS ReportWorkingInstance')]))
      .toThrow('more than one module extends ReportWorkingInstance: A.tla, B.tla');
    expect(() => modelFiles([tla('A.tla', 'EXTENDS ReportWorkingInstance'), { name: 'view-a.ts' }])).toThrow('A.cfg is missing');
    expect(() => modelFiles([tla('A.tla', 'EXTENDS ReportWorkingInstance'), { name: 'A.cfg' }])).toThrow('no feature view (view-*.ts)');
  });
});
