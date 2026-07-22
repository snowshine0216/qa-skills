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

function captureConsole() {
  const logs = [];
  const errors = [];
  const origLog = console.log;
  const origError = console.error;
  console.log = (...args) => logs.push(args.join(' '));
  console.error = (...args) => errors.push(args.join(' '));
  return {
    restore() { console.log = origLog; console.error = origError; },
    logs,
    errors,
  };
}

const { runPhase5 } = await import('../../lib/publish-and-notification/phase5.mjs');

describe('phase5 — live-Jira fallback when jira_feature_meta.json has summary=null', () => {
  it('calls live Jira when meta file exists but summary is null/empty', async () => {
    const root = await mkdtemp(join(tmpdir(), 'phase5-fallback-'));
    const featureKey = 'FEAT-777';
    const runDir = await makeRunDir(root, featureKey);
    // Write meta with null summary
    await writeFile(
      join(runDir, 'context', 'jira_feature_meta.json'),
      JSON.stringify({ summary: null, release: null, qa_owner: null }),
      'utf8'
    );
    await writeFile(join(runDir, 'task.json'), JSON.stringify({}), 'utf8');

    const cap = captureConsole();
    let capturedTitle;
    let fetchCalled = false;
    try {
      const deps = {
        fetchFeatureSummary: async (key) => {
          // This should NOT be used — the test verifies internal resolveFeatureSummary behavior
          return null;
        },
        checkRuntimeEnv: async () => ({ ok: true }),
        mergeMarkdown: async () => '# merged',
        publishToConfluence: async ({ publishTitle }) => {
          capturedTitle = publishTitle;
          return { ok: true, stdout: '', stderr: '' };
        },
        findConfluencePageId: async () => null,
      };

      // Override fetchFeatureSummary to simulate live Jira returning a summary
      const depsWithLiveJira = {
        ...deps,
        fetchFeatureSummary: async (key) => {
          fetchCalled = true;
          return key === featureKey ? 'Live Jira Summary' : null;
        },
      };

      const code = await runPhase5(featureKey, runDir, {
        publish_mode: 'update_existing',
        confluence_page_id: '12345',
      }, depsWithLiveJira);

      expect(code).toBe(0);
      expect(fetchCalled).toBe(true);
      expect(capturedTitle).toBe('FEAT-777: Live Jira Summary');
    } finally {
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });

  it('falls back to "QA Summary — <KEY>" when live Jira also returns null', async () => {
    const root = await mkdtemp(join(tmpdir(), 'phase5-null-'));
    const featureKey = 'FEAT-888';
    const runDir = await makeRunDir(root, featureKey);
    await writeFile(
      join(runDir, 'context', 'jira_feature_meta.json'),
      JSON.stringify({ summary: null }),
      'utf8'
    );
    await writeFile(join(runDir, 'task.json'), JSON.stringify({}), 'utf8');

    const cap = captureConsole();
    let capturedTitle;
    try {
      const deps = {
        fetchFeatureSummary: async () => null,
        checkRuntimeEnv: async () => ({ ok: true }),
        mergeMarkdown: async () => '# merged',
        publishToConfluence: async ({ publishTitle }) => {
          capturedTitle = publishTitle;
          return { ok: true, stdout: '', stderr: '' };
        },
        findConfluencePageId: async () => null,
      };

      const code = await runPhase5(featureKey, runDir, {
        publish_mode: 'update_existing',
        confluence_page_id: '99999',
      }, deps);

      expect(code).toBe(0);
      expect(capturedTitle).toBe(`QA Summary — ${featureKey}`);
    } finally {
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });
});
