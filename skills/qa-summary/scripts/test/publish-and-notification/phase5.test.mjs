import { describe, it, expect } from 'vitest';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

async function makeRunDir(root, featureKey) {
  const runDir = join(root, 'output', 'qa-summary', featureKey);
  await mkdir(join(runDir, 'context'), { recursive: true });
  await mkdir(join(runDir, 'drafts'), { recursive: true });
  await mkdir(join(runDir, 'archive'), { recursive: true });
  return runDir;
}

async function writeJiraMeta(runDir, summary) {
  await writeFile(
    join(runDir, 'context', 'jira_feature_meta.json'),
    JSON.stringify({ summary, release: 'v1.0', qa_owner: null }),
    'utf8'
  );
}

async function writeTask(runDir, data = {}) {
  await writeFile(
    join(runDir, 'task.json'),
    JSON.stringify(data, null, 2),
    'utf8'
  );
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

// Minimal deps that stub out publish and runtime-check side effects
function makeDeps({ summary = 'My Feature Summary', publishOk = true } = {}) {
  return {
    fetchFeatureSummary: async () => summary,
    checkRuntimeEnv: async () => ({ ok: true }),
    mergeMarkdown: async () => '# merged',
    publishToConfluence: async () => ({ ok: publishOk, stdout: '', stderr: '' }),
    findConfluencePageId: async () => null,
  };
}

const { runPhase5 } = await import('../../lib/publish-and-notification/phase5.mjs');

describe('phase5 — Confluence title always derived from Jira feature ID + summary', () => {
  it('uses <featureKey> <summary> as title for create_new even when publish_title input is set', async () => {
    const root = await mkdtemp(join(tmpdir(), 'phase5-title-'));
    const featureKey = 'FEAT-42';
    const runDir = await makeRunDir(root, featureKey);
    await writeJiraMeta(runDir, 'Add dark mode support');
    await writeTask(runDir);

    const cap = captureConsole();
    let capturedTitle;
    try {
      const deps = {
        ...makeDeps({ summary: 'Add dark mode support' }),
        publishToConfluence: async ({ publishTitle }) => {
          capturedTitle = publishTitle;
          return { ok: true, stdout: 'page_id=99999', stderr: '' };
        },
      };
      const code = await runPhase5(featureKey, runDir, {
        publish_mode: 'create_new',
        publish_title: 'Should Be Ignored',
        publish_space: 'QA',
      }, deps);
      expect(code).toBe(0);
      expect(capturedTitle).toBe('FEAT-42: Add dark mode support');
    } finally {
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });

  it('uses <featureKey> <summary> as title for update_existing mode', async () => {
    const root = await mkdtemp(join(tmpdir(), 'phase5-update-'));
    const featureKey = 'FEAT-99';
    const runDir = await makeRunDir(root, featureKey);
    await writeJiraMeta(runDir, 'Improve search performance');
    await writeTask(runDir);

    const cap = captureConsole();
    let capturedTitle;
    try {
      const deps = {
        ...makeDeps({ summary: 'Improve search performance' }),
        publishToConfluence: async ({ publishTitle }) => {
          capturedTitle = publishTitle;
          return { ok: true, stdout: '', stderr: '' };
        },
      };
      const code = await runPhase5(featureKey, runDir, {
        publish_mode: 'update_existing',
        confluence_page_id: '12345',
      }, deps);
      expect(code).toBe(0);
      expect(capturedTitle).toBe('FEAT-99: Improve search performance');
    } finally {
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });

  it('uses <featureKey> <summary> as title for create_new with no override (happy path)', async () => {
    const root = await mkdtemp(join(tmpdir(), 'phase5-happy-'));
    const featureKey = 'FEAT-7';
    const runDir = await makeRunDir(root, featureKey);
    await writeJiraMeta(runDir, 'Onboarding redesign');
    await writeTask(runDir);

    const cap = captureConsole();
    let capturedTitle;
    try {
      const deps = {
        ...makeDeps({ summary: 'Onboarding redesign' }),
        publishToConfluence: async ({ publishTitle }) => {
          capturedTitle = publishTitle;
          return { ok: true, stdout: 'page_id=777', stderr: '' };
        },
      };
      const code = await runPhase5(featureKey, runDir, {
        publish_mode: 'create_new',
        publish_space: 'QA',
      }, deps);
      expect(code).toBe(0);
      expect(capturedTitle).toBe('FEAT-7: Onboarding redesign');
    } finally {
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });

  it('falls back to "QA Summary — <featureKey>" when Jira summary is unavailable', async () => {
    const root = await mkdtemp(join(tmpdir(), 'phase5-fallback-'));
    const featureKey = 'FEAT-123';
    const runDir = await makeRunDir(root, featureKey);
    await writeTask(runDir);
    // No jira_feature_meta.json — simulates unreachable Jira

    const cap = captureConsole();
    let capturedTitle;
    try {
      const deps = {
        ...makeDeps({ summary: null }),
        publishToConfluence: async ({ publishTitle }) => {
          capturedTitle = publishTitle;
          return { ok: true, stdout: 'page_id=1', stderr: '' };
        },
      };
      const code = await runPhase5(featureKey, runDir, {
        publish_mode: 'create_new',
        publish_space: 'QA',
      }, deps);
      expect(code).toBe(0);
      expect(capturedTitle).toBe('QA Summary — FEAT-123');
    } finally {
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });
});
