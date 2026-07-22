import { describe, it, expect } from 'vitest';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const { runPhase5 } = await import('../../lib/publish-and-notification/phase5.mjs');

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
  await writeFile(join(runDir, 'task.json'), JSON.stringify(data, null, 2), 'utf8');
}

function makeDeps({ summary = 'Feature Summary' } = {}) {
  return {
    fetchFeatureSummary: async () => summary,
    checkRuntimeEnv: async () => ({ ok: true }),
    mergeMarkdown: async () => '# merged',
    publishToConfluence: async () => ({ ok: true, stdout: 'page_id=555', stderr: '' }),
    findConfluencePageId: async () => null,
  };
}

describe('phase5 — human approval gate before publish', () => {
  it('BLOCKS publish (exit 2, no publish call) when overall_status is awaiting_approval', async () => {
    const root = await mkdtemp(join(tmpdir(), 'phase5-gate-awaiting-'));
    const featureKey = 'FEAT-100';
    const runDir = await makeRunDir(root, featureKey);
    await writeJiraMeta(runDir, 'Add feature');
    await writeTask(runDir, { overall_status: 'awaiting_approval', review_status: 'pass' });

    const cap = captureConsole();
    let published = false;
    try {
      const deps = {
        ...makeDeps(),
        publishToConfluence: async () => {
          published = true;
          return { ok: true, stdout: 'page_id=1', stderr: '' };
        },
      };
      const code = await runPhase5(
        featureKey,
        runDir,
        { publish_mode: 'update_existing', confluence_page_id: '12345' },
        deps
      );
      expect(code).toBe(2);
      expect(published).toBe(false);
      expect(cap.errors.join('\n')).toMatch(/BLOCKED/);
      expect(cap.errors.join('\n')).toMatch(/QA_SUMMARY_APPROVAL_DECISION=APPROVE/);
    } finally {
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });

  it('BLOCKS publish (exit 2) when overall_status is review_in_progress', async () => {
    const root = await mkdtemp(join(tmpdir(), 'phase5-gate-review-'));
    const featureKey = 'FEAT-101';
    const runDir = await makeRunDir(root, featureKey);
    await writeJiraMeta(runDir, 'Add feature');
    await writeTask(runDir, { overall_status: 'review_in_progress', review_status: 'changes_requested' });

    const cap = captureConsole();
    let published = false;
    try {
      const deps = {
        ...makeDeps(),
        publishToConfluence: async () => {
          published = true;
          return { ok: true, stdout: 'page_id=1', stderr: '' };
        },
      };
      const code = await runPhase5(
        featureKey,
        runDir,
        { publish_mode: 'update_existing', confluence_page_id: '12345' },
        deps
      );
      expect(code).toBe(2);
      expect(published).toBe(false);
      expect(cap.errors.join('\n')).toMatch(/BLOCKED/);
    } finally {
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });

  it('also BLOCKS the skip publish path when not approved (no local finalize)', async () => {
    const root = await mkdtemp(join(tmpdir(), 'phase5-gate-skip-'));
    const featureKey = 'FEAT-102';
    const runDir = await makeRunDir(root, featureKey);
    await writeTask(runDir, { overall_status: 'awaiting_approval', review_status: 'pass' });

    const cap = captureConsole();
    try {
      const code = await runPhase5(featureKey, runDir, { publish_mode: 'skip' }, makeDeps());
      expect(code).toBe(2);
      expect(cap.logs.join('\n')).not.toMatch(/PHASE5_DONE/);
      // task must remain awaiting_approval — the gate must not flip it to approved
      const task = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'));
      expect(task.overall_status).toBe('awaiting_approval');
    } finally {
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });

  it('PROCEEDS to publish when overall_status is approved', async () => {
    const root = await mkdtemp(join(tmpdir(), 'phase5-gate-approved-'));
    const featureKey = 'FEAT-200';
    const runDir = await makeRunDir(root, featureKey);
    await writeJiraMeta(runDir, 'Improve search');
    await writeTask(runDir, { overall_status: 'approved', review_status: 'pass' });

    const cap = captureConsole();
    let published = false;
    try {
      const deps = {
        ...makeDeps({ summary: 'Improve search' }),
        publishToConfluence: async () => {
          published = true;
          return { ok: true, stdout: 'page_id=777', stderr: '' };
        },
      };
      const code = await runPhase5(
        featureKey,
        runDir,
        { publish_mode: 'update_existing', confluence_page_id: '12345' },
        deps
      );
      expect(code).toBe(0);
      expect(published).toBe(true);
      expect(cap.logs.join('\n')).toMatch(/PHASE5_DONE/);
    } finally {
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });

  it('PROCEEDS on the skip path when overall_status is approved', async () => {
    const root = await mkdtemp(join(tmpdir(), 'phase5-gate-skip-ok-'));
    const featureKey = 'FEAT-201';
    const runDir = await makeRunDir(root, featureKey);
    await writeTask(runDir, { overall_status: 'approved', review_status: 'pass' });

    const cap = captureConsole();
    try {
      const code = await runPhase5(featureKey, runDir, { publish_mode: 'skip' }, makeDeps());
      expect(code).toBe(0);
      expect(cap.logs.join('\n')).toMatch(/PHASE5_DONE/);
    } finally {
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });
});
