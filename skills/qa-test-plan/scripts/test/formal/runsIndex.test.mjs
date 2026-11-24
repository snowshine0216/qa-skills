// <feature-dir>/formal/runs.jsonl: one formal-tlc-run-pointer/v1 per line.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseRunsIndex } from '../../lib/formal/runsIndex.mjs';

const fixture = readFileSync(new URL('../contract/fixtures/with-model/formal/runs.jsonl', import.meta.url), 'utf8');

describe('parseRunsIndex', () => {
  it('reads the with-model fixture: a check run, then an able-to-fail run', () => {
    const { runs, problems } = parseRunsIndex(fixture);
    expect(problems).toEqual([]);
    expect(runs.map(r => r.purpose)).toEqual(['check', 'able-to-fail']);
    expect(runs[1].rulesBroken[0]).toEqual({ name: 'INV_DE_MODAL_IN_AUTHORING', steps: 1 });
  });

  it('skips blank lines and reports a bad line by number instead of guessing', () => {
    const { runs, problems } = parseRunsIndex(`${fixture}\nnot json\n{"schema":"x"}\n`);
    expect(runs).toHaveLength(2);
    expect(problems).toEqual([
      'formal/runs.jsonl line 4 is not JSON',
      'formal/runs.jsonl line 5: schema must be formal-tlc-run-pointer/v1',
    ]);
  });

  it('reads no file as no runs', () => {
    expect(parseRunsIndex(null)).toEqual({ runs: [], problems: [] });
  });
});
