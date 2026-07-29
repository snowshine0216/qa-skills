import { describe, it, expect, afterEach } from 'vitest';
import { mkdtemp, mkdir, writeFile, readFile, rm, realpath } from 'node:fs/promises';
import { join, isAbsolute, relative } from 'node:path';
import { tmpdir } from 'node:os';

const { runPhase6 } = await import('../../lib/publish-and-notification/phase6.mjs');

async function makeRunDir(root, featureKey) {
  const runDir = join(root, 'output', 'qa-summary', featureKey);
  await mkdir(join(runDir, 'context'), { recursive: true });
  await mkdir(join(runDir, 'drafts'), { recursive: true });
  await writeFile(
    join(runDir, 'drafts', `${featureKey}_QA_SUMMARY_DRAFT.md`),
    '# Draft content',
    'utf8'
  );
  return runDir;
}

async function writeTask(runDir, data = {}) {
  await writeFile(join(runDir, 'task.json'), JSON.stringify(data, null, 2), 'utf8');
}

async function readTask(runDir) {
  return JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'));
}

function captureConsole() {
  const logs = [];
  const errors = [];
  const origLog = console.log;
  const origError = console.error;
  console.log = (...args) => logs.push(args.join(' '));
  console.error = (...args) => errors.push(args.join(' '));
  return {
    restore() {
      console.log = origLog;
      console.error = origError;
    },
    logs,
    errors,
  };
}

describe('phase6 — already-sent guard (bug 1: re-run spam)', () => {
  const dirs = [];

  afterEach(async () => {
    delete process.env.FORCE_NOTIFICATION;
    while (dirs.length) {
      const dir = dirs.pop();
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('sends on first run and stamps notification_status=sent with a timestamp', async () => {
    const root = await mkdtemp(join(tmpdir(), 'phase6-first-'));
    dirs.push(root);
    const featureKey = 'FEAT-600';
    const runDir = await makeRunDir(root, featureKey);
    await writeTask(runDir, { notification_target: 'oc_abc' });

    let calls = 0;
    const deps = { notifyFeishu: async () => { calls += 1; return { ok: true }; } };

    const cap = captureConsole();
    try {
      const code = await runPhase6(featureKey, runDir, {}, deps);
      expect(code).toBe(0);
      expect(calls).toBe(1);
      const task = await readTask(runDir);
      expect(task.notification_status).toBe('sent');
      expect(typeof task.notification_sent_at).toBe('string');
      expect(task.notification_sent_at.length).toBeGreaterThan(0);
    } finally {
      cap.restore();
    }
  });

  it('second invocation skips re-sending and prints an already-sent message', async () => {
    const root = await mkdtemp(join(tmpdir(), 'phase6-resume-'));
    dirs.push(root);
    const featureKey = 'FEAT-601';
    const runDir = await makeRunDir(root, featureKey);
    await writeTask(runDir, { notification_target: 'oc_abc' });

    let calls = 0;
    const deps = { notifyFeishu: async () => { calls += 1; return { ok: true }; } };

    const cap = captureConsole();
    try {
      const first = await runPhase6(featureKey, runDir, {}, deps);
      expect(first).toBe(0);
      expect(calls).toBe(1);

      const second = await runPhase6(featureKey, runDir, {}, deps);
      expect(second).toBe(0);
      // must NOT have re-sent
      expect(calls).toBe(1);
      const combined = [...cap.logs, ...cap.errors].join('\n');
      expect(combined).toMatch(/already sent/i);
      expect(combined).toMatch(/FORCE_NOTIFICATION=1/);
    } finally {
      cap.restore();
    }
  });

  it('FORCE_NOTIFICATION=1 env resends even when notification_status is already sent', async () => {
    const root = await mkdtemp(join(tmpdir(), 'phase6-force-'));
    dirs.push(root);
    const featureKey = 'FEAT-602';
    const runDir = await makeRunDir(root, featureKey);
    await writeTask(runDir, { notification_target: 'oc_abc' });

    let calls = 0;
    const deps = { notifyFeishu: async () => { calls += 1; return { ok: true }; } };

    const cap = captureConsole();
    try {
      await runPhase6(featureKey, runDir, {}, deps);
      expect(calls).toBe(1);

      process.env.FORCE_NOTIFICATION = '1';
      const code = await runPhase6(featureKey, runDir, {}, deps);
      expect(code).toBe(0);
      expect(calls).toBe(2);
    } finally {
      cap.restore();
    }
  });

  it('FORCE_NOTIFICATION resend via input param (non-env DI path) also resends', async () => {
    const root = await mkdtemp(join(tmpdir(), 'phase6-force-input-'));
    dirs.push(root);
    const featureKey = 'FEAT-603';
    const runDir = await makeRunDir(root, featureKey);
    await writeTask(runDir, { notification_target: 'oc_abc' });

    let calls = 0;
    const deps = { notifyFeishu: async () => { calls += 1; return { ok: true }; } };

    const cap = captureConsole();
    try {
      await runPhase6(featureKey, runDir, {}, deps);
      expect(calls).toBe(1);

      const code = await runPhase6(featureKey, runDir, { force_notification: true }, deps);
      expect(code).toBe(0);
      expect(calls).toBe(2);
    } finally {
      cap.restore();
    }
  });
});

describe('phase6 — resolved chat id reaches the notification child (bug 3: NOTIFICATION_TARGET ignored)', () => {
  const dirs = [];

  afterEach(async () => {
    while (dirs.length) {
      const dir = dirs.pop();
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('passes the task-resolved notification_target chat id into the notifyFeishu dep call', async () => {
    const root = await mkdtemp(join(tmpdir(), 'phase6-chatid-'));
    dirs.push(root);
    const featureKey = 'FEAT-610';
    const runDir = await makeRunDir(root, featureKey);
    await writeTask(runDir, { notification_target: 'oc_custom_target' });

    let capturedChatId;
    const deps = {
      notifyFeishu: async ({ chatId }) => {
        capturedChatId = chatId;
        return { ok: true };
      },
    };

    const cap = captureConsole();
    try {
      const code = await runPhase6(featureKey, runDir, {}, deps);
      expect(code).toBe(0);
      expect(capturedChatId).toBe('oc_custom_target');
    } finally {
      cap.restore();
    }
  });

  it('spawns the real notify_feishu.mjs child with the chat id available via env var (no argv secret leakage)', async () => {
    const root = await mkdtemp(join(tmpdir(), 'phase6-spawn-'));
    dirs.push(root);
    const featureKey = 'FEAT-611';
    const runDir = await makeRunDir(root, featureKey);
    await writeTask(runDir, { notification_target: 'oc_spawn_target' });

    let capturedArgs;
    let capturedEnv;
    const deps = {
      spawnNotifyFeishu: (args, options) => {
        capturedArgs = args;
        capturedEnv = options.env;
        return { status: 0, stdout: '', stderr: '' };
      },
    };

    const cap = captureConsole();
    try {
      const code = await runPhase6(featureKey, runDir, {}, deps);
      expect(code).toBe(0);
      // chat id must not appear as a CLI arg
      expect(capturedArgs.some((a) => String(a).includes('oc_spawn_target'))).toBe(false);
      // it must be reachable via env var instead
      expect(capturedEnv.NOTIFICATION_TARGET_CHAT_ID).toBe('oc_spawn_target');
    } finally {
      cap.restore();
    }
  });
});

// bug 4: notify_feishu.mjs used to be spawned with spawnOptions.cwd = runDir and the
// SAME (possibly-relative) runDir string as argv[1]/finalPath as argv[2] — the child's
// cwd is already inside the run dir when runDir is relative, so re-joining a still
// relative argv against it doubled the path and threw ENOENT on run.json writes.
// runPhase6 now resolves runDir/finalPath to absolute once, before spawning, so the
// child never has to guess.
describe('phase6 — resolves runDir/finalPath to absolute before spawning notify_feishu.mjs (bug 4)', () => {
  const dirs = [];
  const originalCwd = process.cwd();

  afterEach(async () => {
    process.chdir(originalCwd);
    while (dirs.length) {
      const dir = dirs.pop();
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('passes an absolute cwd and argv run dir/final path to the spawned child even when runDir is relative', async () => {
    const tmpRoot = await mkdtemp(join(tmpdir(), 'phase6-relative-rundir-'));
    dirs.push(tmpRoot);
    // process.cwd() returns the realpath (macOS resolves /tmp -> /private/tmp on
    // chdir), so compare against the realpath, not mkdtemp's raw path.
    const fakeRepoRoot = await realpath(tmpRoot);
    const featureKey = 'FEAT-620';
    const relRunDir = join('output', 'qa-summary', featureKey);
    const absRunDir = join(fakeRepoRoot, relRunDir);
    await mkdir(join(absRunDir, 'context'), { recursive: true });
    await mkdir(join(absRunDir, 'drafts'), { recursive: true });
    await writeFile(join(absRunDir, 'drafts', `${featureKey}_QA_SUMMARY_DRAFT.md`), '# Draft content', 'utf8');
    await writeFile(join(absRunDir, 'task.json'), JSON.stringify({ notification_target: 'oc_abc' }), 'utf8');

    // simulate `phase6.sh <key> <relative-run-dir>` invoked from a repo-root cwd:
    // phase6.mjs itself runs with an ordinary (untouched) cwd here — only the
    // *spawned child's* cwd is expected to shift.
    process.chdir(fakeRepoRoot);

    let capturedArgs;
    let capturedCwd;
    const deps = {
      spawnNotifyFeishu: (args, options) => {
        capturedArgs = args;
        capturedCwd = options.cwd;
        return { status: 0, stdout: '', stderr: '' };
      },
    };

    const cap = captureConsole();
    try {
      const code = await runPhase6(featureKey, relRunDir, {}, deps);
      expect(code).toBe(0);

      const [, spawnedRunDir, spawnedFinalPath] = capturedArgs;
      expect(isAbsolute(spawnedRunDir)).toBe(true);
      expect(spawnedRunDir).toBe(absRunDir);
      expect(isAbsolute(capturedCwd)).toBe(true);
      expect(capturedCwd).toBe(absRunDir);
      expect(isAbsolute(spawnedFinalPath)).toBe(true);
      expect(spawnedFinalPath).toBe(join(absRunDir, `${featureKey}_QA_SUMMARY_FINAL.md`));
      // never the doubled shape a regression would produce
      expect(relative(absRunDir, spawnedRunDir)).toBe('');
    } finally {
      cap.restore();
    }
  });
});
