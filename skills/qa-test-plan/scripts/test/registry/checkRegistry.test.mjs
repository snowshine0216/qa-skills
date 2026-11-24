import { describe, expect, it } from 'vitest';
import { checkFeatures, checkRegistry, surfaceFiles } from '../../lib/registry/checkRegistry.mjs';

const surface = {
  id: 'report-editor', module: 'Base', dir: 'report-editor', view: 'view.ts', contract: 'R1', status: 'active',
  build: { env: 'e', probedOn: '2026-11-24', build: null }, probes: 'probes.md', backlog: 'backlog.md',
};
const registry = { contracts: { R1: { hooks: ['Denied(_)', 'SaveStep(_, _)'] } }, surfaces: [surface] };
const BACKLOG = '| ID | Opened | Kind | Item | Source | Status |\n|---|---|---|---|---|---|\n| BG-1 | 2026-11-24 | base-gap | a | s | open |\n';
const goodFiles = () => ({
  'report-editor/Base.tla': '---- MODULE Base ----\nCONSTANTS\n  Denied(_),\n  SaveStep(_, _)\nVARIABLES x\n====\n',
  'report-editor/view.ts': 'export const state = () => [];\n',
  'report-editor/probes.md': '# probes\n',
  'report-editor/backlog.md': BACKLOG,
  'report-editor/README.md': '# Base\n\nContract version **R1** (2026-11-24): hooks.\n',
});
const without = (files, key) => Object.fromEntries(Object.entries(files).filter(([k]) => k !== key));

describe('surfaceFiles', () => {
  it('lists the files a surface needs, relative to the registry folder', () => {
    expect(surfaceFiles(surface)).toEqual({
      module: 'report-editor/Base.tla', view: 'report-editor/view.ts', probes: 'report-editor/probes.md',
      backlog: 'report-editor/backlog.md', readme: 'report-editor/README.md',
    });
  });
});

describe('checkRegistry', () => {
  it('passes a complete surface', () => {
    expect(checkRegistry({ registry, files: goodFiles() })).toEqual([]);
  });

  it('reports a missing file', () => {
    expect(checkRegistry({ registry, files: without(goodFiles(), 'report-editor/probes.md') }))
      .toEqual(['report-editor: report-editor/probes.md is missing']);
  });

  it('reports a module whose header names another module', () => {
    const files = { ...goodFiles(), 'report-editor/Base.tla': goodFiles()['report-editor/Base.tla'].replace('MODULE Base', 'MODULE Other') };
    expect(checkRegistry({ registry, files })).toEqual(['report-editor: report-editor/Base.tla declares MODULE Other, not Base']);
  });

  it('reports a hook of the contract the module does not declare', () => {
    const files = { ...goodFiles(), 'report-editor/Base.tla': '---- MODULE Base ----\nCONSTANTS Denied(_)\n====\n' };
    expect(checkRegistry({ registry, files })).toEqual(['report-editor: Base does not declare hook SaveStep(_, _) of contract R1']);
  });

  it('reports a README contract version that differs from the registry, or none', () => {
    const files = { ...goodFiles(), 'report-editor/README.md': 'Contract version **R2** (2026-12-01)\n' };
    expect(checkRegistry({ registry, files })).toEqual(['report-editor: README contract version R2 differs from the registry (R1)']);
    const none = { ...goodFiles(), 'report-editor/README.md': '# Base\n' };
    expect(checkRegistry({ registry, files: none })).toEqual(['report-editor: README states no contract version (Contract version **<id>**)']);
  });

  it('reports backlog problems under the surface id', () => {
    const files = { ...goodFiles(), 'report-editor/backlog.md': `${BACKLOG}| BG-1 | 2026-11-24 | wish | b | s | open |\n` };
    expect(checkRegistry({ registry, files })).toEqual([
      'report-editor: backlog: duplicate id BG-1',
      'report-editor: backlog BG-1: kind "wish" is not one of base-gap, unreachable-escape, probe-drift, open-constant, open-question',
    ]);
  });
});

describe('checkFeatures', () => {
  const two = { ...registry, surfaces: [surface, { ...surface, id: 'dash', module: 'Dash', status: 'candidate' }] };

  it('accepts a feature on an active base, warns on a candidate base', () => {
    expect(checkFeatures({ registry: two, features: [{ path: 'F.tla', text: 'EXTENDS Base\n' }, { path: 'G.tla', text: 'EXTENDS Dash\n' }] }))
      .toEqual({ problems: [], warnings: ['G.tla: base dash is a candidate; plans use active bases only'] });
  });

  it('reports a feature that names no base or more than one', () => {
    expect(checkFeatures({ registry: two, features: [{ path: 'F.tla', text: 'EXTENDS Nope\n' }, { path: 'G.tla', text: 'EXTENDS Base, Dash\n' }] }))
      .toEqual({ problems: ['F.tla: EXTENDS names no registered base (Base, Dash)', 'G.tla: EXTENDS names more than one registered base'], warnings: [] });
  });
});
