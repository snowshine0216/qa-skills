import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const SKILL_ROOT = new URL('../../', import.meta.url).pathname;
const CLI = join(SKILL_ROOT, 'bin', 'learnings-replay');
const LEARNINGS_ROOT = join(SKILL_ROOT, 'learnings');

describe('bin/learnings-replay against the seed corpus', () => {
  it('every TC in the bundled progress fixture surfaces the expected pattern', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'replay-'));
    const progressFile = join(tmp, 'progress.json');

    writeFileSync(progressFile, JSON.stringify({
      schema_version: 2,
      mstr_platform_version: '11.6.0500.0153',
      failures: [
        { tc_id: 'TC86187', spec_file: 'reportEditor/foo.spec.js', justification: "getGridCellTextByPos failed: Expected '$5' received '$3'" },
        { tc_id: 'TC85322', spec_file: 'reportEditor/sort.spec.js', justification: "Multiple sort cell value mismatches; instead we have a flipped dataset across runs." },
        { tc_id: 'TC85824_1', spec_file: 'reportEditor/objectsPanel.spec.js', justification: "Request failed with status 500 due to move target out of bounds" },
        { tc_id: 'TC85824_2', spec_file: 'reportEditor/objectsPanel.spec.js', justification: "WebDriver actions move target out of bounds; 120s timeout" },
        { tc_id: 'TC97485_22', spec_file: 'reportUndoRedo/clear.spec.js', justification: "single-icon-undo-normal still not clickable after 60000ms; waitForElementClickable returned ok" },
        { tc_id: 'TC97485_17', spec_file: 'reportUndoRedo/newReport.spec.js', justification: "format panel switchToFormatPanel; still not clickable after 60000ms" },
      ],
    }, null, 2));

    const r = spawnSync('node', [CLI, '--progress', progressFile, '--root', LEARNINGS_ROOT, '--json'], { encoding: 'utf8' });
    expect(r.status, r.stderr).toBe(0);
    const out = JSON.parse(r.stdout);
    expect(out.misses).toEqual([]);
    expect(out.matched).toBe(6);

    rmSync(tmp, { recursive: true, force: true });
  });
});
