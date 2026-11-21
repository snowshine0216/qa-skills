// The stamp is called where stage 2 spec §4.1 says: one line at the start and end of a run in the
// two doc-only skills' SKILL.md, and through the sourced stamp helper in qa-wdio-fix-jobs' run.sh.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const read = (rel) => readFileSync(join(repoRoot, rel), 'utf8');

describe('doc-only skills stamp their runs', () => {
  it.each(['qa-test-plan', 'qa-test-run'])('%s SKILL.md runs the stamp for its own skill at start and end', (skill) => {
    const text = read(`skills/${skill}/SKILL.md`);
    expect(text).toContain(`node lib/run-receipt/stamp.mjs --skill ${skill} --run-dir`);
    expect(text).toContain('--phase start');
    expect(text).toContain('--phase end');
  });
});

describe('strategy-test stamps a defect-verify run (nft-authentic spec §4.9)', () => {
  it('the defect-verify-receipt topic gives the run folder and the start, step and end commands', () => {
    const text = read('skills/strategy-test/interaction-skills/defect-verify-receipt.md');
    expect(text).toContain('output/defect-verify/');
    expect(text).toContain('bash skills/defect-verify/scripts/run.sh start');
    expect(text).toContain('bash skills/defect-verify/scripts/run.sh step');
    expect(text).toContain('bash skills/defect-verify/scripts/run.sh end');
  });

  it('the strategy-test Topic Map links the topic', () => {
    expect(read('skills/strategy-test/SKILL.md')).toContain('](interaction-skills/defect-verify-receipt.md)');
  });
});

describe('qa-wdio-fix-jobs run.sh stamps its runs', () => {
  it('sources the stamp helper, which calls the stamp CLI for qa-wdio-fix-jobs', () => {
    expect(read('skills/qa-wdio-fix-jobs/scripts/run.sh')).toMatch(/^source "\$\{SCRIPT_DIR\}\/lib\/stamp\.sh"$/m);
    const helper = read('skills/qa-wdio-fix-jobs/scripts/lib/stamp.sh');
    expect(helper).toContain('lib/run-receipt/stamp.mjs');
    expect(helper).toContain('--skill qa-wdio-fix-jobs');
  });
});
