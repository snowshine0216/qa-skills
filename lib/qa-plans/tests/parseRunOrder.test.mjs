import { describe, expect, it } from 'vitest';
import { parseRunOrder } from '../parseRunOrder.mjs';
import { planError } from '../errors.mjs';

describe('parseRunOrder', () => {
  it('returns undefined when Run order section is absent', () => {
    const text = `# Feature
Status: approved
## Cases
### Functional
- TC-01 [P1] Test
`;
    const result = parseRunOrder(text, 'test.md');
    expect(result).toBeUndefined();
  });

  it('parses a simple sequential run order with one group', () => {
    const text = `# Feature
Status: approved
## Run order
- G1: sequential
  - Fixtures: objects created once and shared read-only
  - Cases: TC-01, TC-02
## Cases
`;
    const result = parseRunOrder(text, 'test.md');
    expect(result).toBeDefined();
    expect(result.groups).toHaveLength(1);
    expect(result.groups[0]).toEqual({
      id: 'G1',
      mode: 'sequential',
      cases: ['TC-01', 'TC-02'],
      fixtureNotes: 'objects created once and shared read-only',
    });
  });

  it('parses parallel groups with dependencies', () => {
    const text = `# Feature
Status: approved
## Run order
- G1: parallel
  - Fixtures: shared auth session
  - Cases: TC-01
- G2: parallel (after G1)
  - Fixtures: each lane copies data
  - Cases: TC-02, TC-03
`;
    const result = parseRunOrder(text, 'test.md');
    expect(result.groups).toHaveLength(2);
    expect(result.groups[0]).toEqual({
      id: 'G1',
      mode: 'parallel',
      cases: ['TC-01'],
      fixtureNotes: 'shared auth session',
      after: undefined,
    });
    expect(result.groups[1]).toEqual({
      id: 'G2',
      mode: 'parallel',
      cases: ['TC-02', 'TC-03'],
      fixtureNotes: 'each lane copies data',
      after: 'G1',
    });
  });

  it('throws on invalid group mode', () => {
    const text = `# Feature
Status: approved
## Run order
- G1: invalid
  - Cases: TC-01
`;
    expect(() => parseRunOrder(text, 'test.md')).toThrow();
  });

  it('throws on duplicate group IDs', () => {
    const text = `# Feature
Status: approved
## Run order
- G1: sequential
  - Cases: TC-01
- G1: parallel
  - Cases: TC-02
`;
    expect(() => parseRunOrder(text, 'test.md')).toThrow(/duplicate.*G1/i);
  });

  it('throws on invalid dependency reference', () => {
    const text = `# Feature
Status: approved
## Run order
- G1: sequential
  - Cases: TC-01
- G2: parallel (after G99)
  - Cases: TC-02
`;
    expect(() => parseRunOrder(text, 'test.md')).toThrow(/unknown.*G99/i);
  });

  it('throws on forward dependency', () => {
    const text = `# Feature
Status: approved
## Run order
- G2: parallel (after G1)
  - Cases: TC-02
- G1: sequential
  - Cases: TC-01
`;
    expect(() => parseRunOrder(text, 'test.md')).toThrow(/forward/i);
  });

  it('parses multiple groups with complex fixture notes', () => {
    const text = `# Feature
Status: approved
## Run order
- G1: sequential
  - Fixtures: setup shared data; auth as admin
  - Cases: TC-01, TC-02
- G2: parallel (after G1)
  - Fixtures: each lane copies projects; logs in separately
  - Cases: TC-03, TC-04, TC-05
- G3: serial (after G2)
  - Fixtures: cleanup shared state
  - Cases: TC-06
`;
    const result = parseRunOrder(text, 'test.md');
    expect(result.groups).toHaveLength(3);
    expect(result.groups[2].mode).toBe('serial');
    expect(result.groups[2].after).toBe('G2');
  });
});
