// surfaceDir: a registry entry's dir is one plain folder name beside registry.json, never a path out of it.
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { RegistryError, surfaceDir } from '../../lib/registry/readRegistry.mjs';

describe('surfaceDir', () => {
  it('resolves a plain folder name beside the registry', () => {
    expect(surfaceDir('/r/models/registry.json', { id: 's', dir: 'report-editor' })).toBe(join('/r/models', 'report-editor'));
  });

  it.each(['..', '.', '../x', '/abs', 'a/b', 'a\\b', ''])('refuses %j', (dir) => {
    expect(() => surfaceDir('/r/models/registry.json', { id: 's', dir })).toThrow(RegistryError);
    expect(() => surfaceDir('/r/models/registry.json', { id: 's', dir })).toThrow(/is not a plain folder name/);
  });
});
