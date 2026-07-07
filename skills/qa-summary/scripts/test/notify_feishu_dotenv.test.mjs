import { describe, it, expect, afterEach } from 'vitest';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const { resolveNotifyFeishuDotenvPath } = await import('../notify_feishu.mjs');

// bug 2: notify_feishu.mjs is spawned with cwd=<run-dir>, so the bare
// loadDotenv('.env') call resolves against the run dir (never the repo root),
// silently skipping repo-root FEISHU_* creds and falling through to the
// ~/.qa-skills/.env global fallback instead.
describe('notify_feishu — dotenv path resolution prefers explicit repo-root .env (bug 2)', () => {
  const dirs = [];

  afterEach(async () => {
    while (dirs.length) {
      const dir = dirs.pop();
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('resolves to <repo-root>/.env given a run dir under output/qa-summary/<KEY>', async () => {
    const root = await mkdtemp(join(tmpdir(), 'notify-dotenv-'));
    dirs.push(root);
    const runDir = join(root, 'output', 'qa-summary', 'FEAT-700');
    await mkdir(runDir, { recursive: true });
    await writeFile(join(root, '.env'), 'FEISHU_APP_ID=repo-root-id\n', 'utf8');

    const resolved = resolveNotifyFeishuDotenvPath(runDir);
    expect(resolved).toBe(join(root, '.env'));
  });

  it('does NOT resolve to a .env dropped inside the run dir itself', async () => {
    const root = await mkdtemp(join(tmpdir(), 'notify-dotenv-rundir-'));
    dirs.push(root);
    const runDir = join(root, 'output', 'qa-summary', 'FEAT-701');
    await mkdir(runDir, { recursive: true });
    // a stray .env in the run dir (what the old cwd=runDir bug would pick up)
    await writeFile(join(runDir, '.env'), 'FEISHU_APP_ID=wrong-rundir-id\n', 'utf8');

    const resolved = resolveNotifyFeishuDotenvPath(runDir);
    expect(resolved).not.toBe(join(runDir, '.env'));
    expect(resolved).toBe(join(root, '.env'));
  });
});
