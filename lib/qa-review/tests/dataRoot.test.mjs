import { describe, expect, it } from 'vitest';
import { AREVIEW_OUTPUT_DIR, approvalsPath, knownIssuesPath, outcomesPath, registryDir, scheduleLogPath, scheduleSettingsPath } from '../dataRoot.mjs';

describe('automation-review data-root layout (shared by automation-review and harness-scorecard)', () => {
  it('puts every registry file under <dataRoot>/output/automation-review/registry', () => {
    expect(AREVIEW_OUTPUT_DIR).toBe('output/automation-review');
    expect(registryDir('/data')).toBe('/data/output/automation-review/registry');
    expect(knownIssuesPath('/data')).toBe('/data/output/automation-review/registry/known-issues.json');
    expect(outcomesPath('/data')).toBe('/data/output/automation-review/registry/outcomes.jsonl');
    expect(approvalsPath('/data')).toBe('/data/output/automation-review/registry/approvals.jsonl');
    expect(scheduleLogPath('/data')).toBe('/data/output/automation-review/registry/schedule-log.jsonl');
    expect(scheduleSettingsPath('/data')).toBe('/data/output/automation-review/registry/schedule-settings.jsonl');
  });
});
