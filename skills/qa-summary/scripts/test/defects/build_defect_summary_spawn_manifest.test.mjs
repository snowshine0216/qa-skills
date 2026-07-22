import { describe, it, expect } from 'vitest';
import { buildSubagentPrompt } from '../../lib/defects/build_defect_summary_spawn_manifest.mjs';

describe('build_defect_summary_spawn_manifest — feature key exclusion', () => {
  it('instructs the subagent to exclude the feature key from defects[]', () => {
    const prompt = buildSubagentPrompt({
      featureKey: 'BCIN-7624',
      runDir: '/tmp/run',
      defectsRunDir: '/tmp/defects',
      schemaRefPath: '/tmp/schema.md',
      featurePrsPath: null,
    });
    expect(prompt).toMatch(/BCIN-7624/);
    expect(prompt.toLowerCase()).toContain('exclude');
    expect(prompt).toMatch(/feature key.*defects/i);
  });
});
