import { describe, it, expect, afterEach } from 'vitest';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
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
