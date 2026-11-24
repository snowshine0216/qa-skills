import { describe, expect, it } from 'vitest';
import { extendsOf, moduleOf, resolveBase } from '../../lib/registry/resolveBase.mjs';

const report = { id: 'report-editor', module: 'ReportWorkingInstance', status: 'active' };
const dashboard = { id: 'dashboard', module: 'DashboardInstance', status: 'candidate' };
const registry = { surfaces: [report, dashboard] };

describe('extendsOf', () => {
  it('lists the modules on the EXTENDS line', () => {
    expect(extendsOf('---- MODULE F ----\nEXTENDS Naturals, ReportWorkingInstance\n====')).toEqual(['Naturals', 'ReportWorkingInstance']);
  });

  it('drops a trailing comment and handles no EXTENDS', () => {
    expect(extendsOf('  EXTENDS ReportWorkingInstance \\* the base\n')).toEqual(['ReportWorkingInstance']);
    expect(extendsOf('---- MODULE F ----\n====')).toEqual([]);
  });
});

describe('moduleOf', () => {
  it('reads the module name from the header', () => {
    expect(moduleOf('----------- MODULE ReportWorkingInstance -----------\n')).toBe('ReportWorkingInstance');
    expect(moduleOf('no header')).toBeNull();
  });
});

describe('resolveBase', () => {
  it('finds the surface whose module the feature extends', () => {
    expect(resolveBase('EXTENDS Naturals, ReportWorkingInstance\n', registry)).toEqual({ surface: report });
  });

  it('resolves the base module itself to its own surface', () => {
    expect(resolveBase('---- MODULE ReportWorkingInstance ----\nEXTENDS Naturals, Sequences\n', registry)).toEqual({ surface: report });
  });

  it('reports no base and more than one base', () => {
    expect(resolveBase('EXTENDS Naturals\n', registry)).toEqual({ error: 'EXTENDS_NO_BASE' });
    expect(resolveBase('EXTENDS ReportWorkingInstance, DashboardInstance\n', registry)).toEqual({ error: 'EXTENDS_MANY_BASES' });
  });
});
