import { describe, expect, it } from 'vitest';
import { modelFiles } from '../../lib/model/modelFiles.mjs';

const tla = (name, text) => ({ name, text });
const report = { id: 'report-editor', module: 'ReportWorkingInstance', view: 'view.ts', status: 'active' };
const dash = { id: 'dashboard', module: 'DashboardInstance', view: 'view-base.ts', status: 'candidate' };
const registry = { surfaces: [report, dash] };

describe('modelFiles', () => {
  it('picks the module that extends a registered base, its cfg, the feature view and the surface', () => {
    const files = [
      tla('DerivedElementsOnBase.tla', 'EXTENDS ReportWorkingInstance\n'),
      { name: 'DerivedElementsOnBase.cfg' }, { name: 'DerivedElementsOnBaseChart.cfg' },
      { name: 'view-de.ts' }, { name: 'coverage.md' }, { name: 'report.md' },
    ];
    expect(modelFiles(files, registry)).toEqual({
      spec: 'DerivedElementsOnBase.tla', cfg: 'DerivedElementsOnBase.cfg', view: 'view-de.ts', surface: report,
    });
  });

  it('ignores the base view, a copy of a base module and modules that do not extend a base', () => {
    const files = [tla('Helper.tla', 'EXTENDS Naturals'), tla('F.tla', 'EXTENDS Naturals, ReportWorkingInstance'),
      tla('ReportWorkingInstance.tla', '---- MODULE ReportWorkingInstance ----\nEXTENDS Naturals'),
      { name: 'F.cfg' }, { name: 'view.ts' }, { name: 'view-f.ts' }];
    expect(modelFiles(files, registry)).toEqual({ spec: 'F.tla', cfg: 'F.cfg', view: 'view-f.ts', surface: report });
  });

  it('finds the base by EXTENDS, so another surface uses its own base view name', () => {
    const files = [tla('D.tla', 'EXTENDS DashboardInstance'), { name: 'D.cfg' }, { name: 'view-base.ts' }, { name: 'view-d.ts' }];
    expect(modelFiles(files, registry)).toEqual({ spec: 'D.tla', cfg: 'D.cfg', view: 'view-d.ts', surface: dash });
  });

  it('explains what is missing or ambiguous', () => {
    expect(() => modelFiles([{ name: 'notes.md' }], registry))
      .toThrow('no .tla module that EXTENDS a registered base (ReportWorkingInstance, DashboardInstance)');
    expect(() => modelFiles([tla('A.tla', 'EXTENDS ReportWorkingInstance'), tla('B.tla', 'EXTENDS ReportWorkingInstance')], registry))
      .toThrow('more than one module extends a registered base: A.tla, B.tla');
    expect(() => modelFiles([tla('A.tla', 'EXTENDS ReportWorkingInstance'), { name: 'view-a.ts' }], registry)).toThrow('A.cfg is missing');
    expect(() => modelFiles([tla('A.tla', 'EXTENDS ReportWorkingInstance'), { name: 'A.cfg' }], registry)).toThrow('no feature view (view-*.ts)');
  });
});
