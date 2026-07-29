import { describe, it, expect, afterEach } from 'vitest';
import { mkdtemp, mkdir, rm, readFile, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const { resolveNotifyFeishuRunDir, resolveNotifyFeishuFinalPath, resolveNotifyFeishuDotenvPath, updateRunJson } =
  await import('../notify_feishu.mjs');

// bug 4: phase6.mjs spawns notify_feishu.mjs with spawnOptions.cwd = runDir (relative
// or absolute, same string it also passes as argv[2]). When runDir is relative, the
// child's process.cwd() is *already* the run directory by the time main() runs, so
// treating the argv runDir as still-relative-to-cwd double-joins it
// (`<run-dir>/<run-dir>/run.json`), which is exactly the ENOENT this fixes.
describe('notify_feishu — run dir resolution survives a relative run_dir arg (bug 4)', () => {
  describe('resolveNotifyFeishuRunDir', () => {
    it('uses cwd directly when cwd already ends with the relative run_dir arg (the phase6.mjs spawn contract)', () => {
      const cwd = '/repo/output/qa-summary/BCIN-8337';
      const runDirArg = 'output/qa-summary/BCIN-8337';

      const resolved = resolveNotifyFeishuRunDir(runDirArg, cwd);

      expect(resolved).toBe(cwd);
      // the double-join a regression would produce
      expect(resolved).not.toBe(`${cwd}/${runDirArg}`);
    });

    it('trusts an absolute run_dir arg regardless of cwd', () => {
      const cwd = '/repo/output/qa-summary/BCIN-8337';
      const runDirArg = '/repo/output/qa-summary/BCIN-8337';

      expect(resolveNotifyFeishuRunDir(runDirArg, cwd)).toBe('/repo/output/qa-summary/BCIN-8337');
    });

    it('joins a relative run_dir arg against cwd when cwd is not already inside it (standalone invocation)', () => {
      const cwd = '/repo';
      const runDirArg = 'output/qa-summary/BCIN-8337';

      expect(resolveNotifyFeishuRunDir(runDirArg, cwd)).toBe('/repo/output/qa-summary/BCIN-8337');
    });

    it('normalizes a "./"-prefixed relative run_dir arg before matching against cwd', () => {
      const cwd = '/repo/output/qa-summary/BCIN-8337';
      const runDirArg = './output/qa-summary/BCIN-8337';

      const resolved = resolveNotifyFeishuRunDir(runDirArg, cwd);

      expect(resolved).toBe(cwd);
      expect(resolved).not.toBe(`${cwd}/output/qa-summary/BCIN-8337`);
    });

    it('normalizes a relative run_dir arg with a trailing separator', () => {
      const cwd = '/repo/output/qa-summary/BCIN-8337';
      const runDirArg = 'output/qa-summary/BCIN-8337/';

      expect(resolveNotifyFeishuRunDir(runDirArg, cwd)).toBe(cwd);
    });
  });

  describe('resolveNotifyFeishuFinalPath', () => {
    it('rebases a relative final_path sharing the stale run_dir prefix onto the resolved run dir', () => {
      const cwd = '/repo/output/qa-summary/BCIN-8337';
      const runDirArg = 'output/qa-summary/BCIN-8337';
      const resolvedRunDir = resolveNotifyFeishuRunDir(runDirArg, cwd);
      const finalPathArg = 'output/qa-summary/BCIN-8337/BCIN-8337_QA_SUMMARY_FINAL.md';

      const resolved = resolveNotifyFeishuFinalPath(finalPathArg, runDirArg, resolvedRunDir, cwd);

      expect(resolved).toBe('/repo/output/qa-summary/BCIN-8337/BCIN-8337_QA_SUMMARY_FINAL.md');
    });

    it('trusts an absolute final_path arg as-is', () => {
      const resolved = resolveNotifyFeishuFinalPath(
        '/elsewhere/FINAL.md',
        'output/qa-summary/BCIN-8337',
        '/repo/output/qa-summary/BCIN-8337',
        '/repo/output/qa-summary/BCIN-8337'
      );

      expect(resolved).toBe('/elsewhere/FINAL.md');
    });

    it('falls back to resolving against cwd when final_path does not share the run_dir prefix', () => {
      const resolved = resolveNotifyFeishuFinalPath(
        'unrelated/FINAL.md',
        'output/qa-summary/BCIN-8337',
        '/repo/output/qa-summary/BCIN-8337',
        '/somewhere/else'
      );

      expect(resolved).toBe('/somewhere/else/unrelated/FINAL.md');
    });
  });

  // Integration: reproduces the literal repro shape — `phase6.sh <key> <relative-run-dir>`
  // invoked from a repo-root cwd — using a real temp dir, a real process.chdir(), and
  // the real exported updateRunJson (not a hand-rolled path string), so the assertion
  // is on what the actual fixed function writes and where it actually lands.
  describe('reproduces "phase6 invoked with a relative run_dir from a repo-root cwd"', () => {
    const dirs = [];
    const originalCwd = process.cwd();

    afterEach(async () => {
      process.chdir(originalCwd);
      while (dirs.length) {
        const dir = dirs.pop();
        await rm(dir, { recursive: true, force: true });
      }
    });

    it('writes run.json inside the run dir via the real updateRunJson, not doubled, when cwd is already shifted into a relative run_dir', async () => {
      const tmpRoot = await mkdtemp(join(tmpdir(), 'notify-rundir-repo-'));
      dirs.push(tmpRoot);
      // process.cwd() returns the realpath (macOS resolves the /tmp -> /private/tmp
      // symlink on chdir), so compare against the realpath, not mkdtemp's raw path.
      const fakeRepoRoot = await realpath(tmpRoot);
      const featureKey = 'BCIN-8337';
      const relRunDir = join('output', 'qa-summary', featureKey);
      const absRunDir = join(fakeRepoRoot, relRunDir);
      await mkdir(absRunDir, { recursive: true });

      // simulate phase6.mjs's spawnOptions.cwd = runDir: the child starts already
      // chdir'd into the run dir, while argv[2] is still the original relative string.
      process.chdir(absRunDir);

      const resolvedRunDir = resolveNotifyFeishuRunDir(relRunDir, process.cwd());
      expect(resolvedRunDir).toBe(absRunDir);

      // this is the exact call notify_feishu.mjs's main() makes on both its success
      // and failure branches — a regression would throw ENOENT here.
      await updateRunJson(resolvedRunDir, { notification_sent_at: '2026-07-29T00:00:00.000Z' });

      const written = JSON.parse(await readFile(join(absRunDir, 'run.json'), 'utf8'));
      expect(written.notification_sent_at).toBe('2026-07-29T00:00:00.000Z');
      // never produced a doubled directory a regression would attempt to write into
      await expect(readFile(join(absRunDir, relRunDir, 'run.json'), 'utf8')).rejects.toThrow(/ENOENT/);
    });

    it('resolves the repo-root .env through the same fix (transitively closes the latent dotenv double-join)', async () => {
      const tmpRoot = await mkdtemp(join(tmpdir(), 'notify-rundir-dotenv-'));
      dirs.push(tmpRoot);
      const fakeRepoRoot = await realpath(tmpRoot);
      const featureKey = 'BCIN-8338';
      const relRunDir = join('output', 'qa-summary', featureKey);
      const absRunDir = join(fakeRepoRoot, relRunDir);
      await mkdir(absRunDir, { recursive: true });

      process.chdir(absRunDir);

      const resolvedRunDir = resolveNotifyFeishuRunDir(relRunDir, process.cwd());
      const dotenvPath = resolveNotifyFeishuDotenvPath(resolvedRunDir);

      expect(dotenvPath).toBe(join(fakeRepoRoot, '.env'));
    });
  });
});
