import { describe, expect, it } from 'vitest';
import { parseRegistry } from '../../lib/registry/parseRegistry.mjs';

const surface = (over = {}) => ({
  id: 'report-editor', module: 'ReportWorkingInstance', dir: 'report-editor', view: 'view.ts', contract: 'R1',
  status: 'active', build: { env: 'tec-l-1183620', probedOn: '2026-11-24', build: null },
  probes: 'probes.md', backlog: 'backlog.md', ...over,
});
const doc = (surfaces, contracts = { R1: { hooks: ['Denied(_)'] } }) => JSON.stringify({ contracts, surfaces });

describe('parseRegistry', () => {
  it('returns the registry when every entry is well formed', () => {
    const { registry, problems } = parseRegistry(doc([surface()]));
    expect(problems).toEqual([]);
    expect(registry.surfaces[0].id).toBe('report-editor');
    expect(registry.contracts.R1.hooks).toEqual(['Denied(_)']);
  });

  it('reports JSON that does not parse', () => {
    const { registry, problems } = parseRegistry('{ nope');
    expect(registry).toBeNull();
    expect(problems[0]).toMatch(/^registry\.json does not parse/);
  });

  it('reports a missing surfaces list', () => {
    expect(parseRegistry('{}').problems).toEqual(['registry.json: "surfaces" must be a non-empty array']);
  });

  it('reports a missing field, a bad status and an unknown contract', () => {
    const { problems } = parseRegistry(doc([surface({ view: undefined, status: 'beta', contract: 'R9' })]));
    expect(problems).toEqual([
      'report-editor: "view" must be a non-empty string',
      'report-editor: status "beta" is not active or candidate',
      'report-editor: contract "R9" is not in "contracts"',
    ]);
  });

  it('reports a malformed build record', () => {
    const { problems } = parseRegistry(doc([surface({ build: { env: 'x' } })]));
    expect(problems).toEqual(['report-editor: "build" must be { env, probedOn, build } with build a string or null']);
  });

  it('reports a duplicate id and a duplicate module', () => {
    const { problems } = parseRegistry(doc([surface(), surface()]));
    expect(problems).toEqual(['duplicate surface id "report-editor"', 'duplicate base module "ReportWorkingInstance"']);
  });

  it('reports a contract without hooks', () => {
    const { problems } = parseRegistry(doc([surface()], { R1: {} }));
    expect(problems).toEqual(['contract "R1": "hooks" must be a non-empty array of strings']);
  });
});
