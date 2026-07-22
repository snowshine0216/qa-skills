import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const { runPhase4 } = await import('../../lib/review/phase4.mjs');

async function makeAwaitingApprovalRun() {
  const root = await mkdtemp(join(tmpdir(), 'qa-summary-phase4-'));
  const runDir = join(root, 'run');
  await mkdir(join(runDir, 'context'), { recursive: true });
  await mkdir(join(runDir, 'drafts'), { recursive: true });
  await writeFile(
    join(runDir, 'task.json'),
    JSON.stringify(
      { overall_status: 'awaiting_approval', current_phase: 'phase4', review_status: 'pass' },
      null,
      2
    ),
    'utf8'
  );
  await writeFile(join(runDir, 'run.json'), JSON.stringify({}, null, 2), 'utf8');
  // The accepted verdict from the automated review round still on disk — this is
  // what the --post path used to re-read, looping back to "awaiting".
  await writeFile(
    join(runDir, 'context', 'phase4_review_delta.md'),
    ['# Phase 4 Review', '', '## Verdict', '- accept', ''].join('\n'),
    'utf8'
  );
  return { root, runDir };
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

const APPROVAL_ENV = ['QA_SUMMARY_APPROVAL_DECISION', 'QA_SUMMARY_APPROVAL_FEEDBACK'];
let savedEnv = {};

beforeEach(() => {
  savedEnv = {};
  for (const key of APPROVAL_ENV) {
    savedEnv[key] = process.env[key];
    delete process.env[key];
  }
});

afterEach(() => {
  for (const [key, value] of Object.entries(savedEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe('phase 4 approval handshake', () => {
  // SKILL.md documents the APPROVE command WITH --post, which is the convention
  // every other phase uses. Both spellings must approve.
  for (const mode of ['--post', 'main']) {
    it(`approves with mode "${mode}"`, async () => {
      const { root, runDir } = await makeAwaitingApprovalRun();
      process.env.QA_SUMMARY_APPROVAL_DECISION = 'APPROVE';
      const cap = captureConsole();
      try {
        const code = await runPhase4('FEAT-1', runDir, mode);
        expect(code).toBe(0);
        expect(cap.logs.join('\n')).toContain('PHASE4_APPROVED');

        const task = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'));
        expect(task.overall_status).toBe('approved');
      } finally {
        cap.restore();
        await rm(root, { recursive: true, force: true });
      }
    });

    it(`queues revision feedback with mode "${mode}"`, async () => {
      const { root, runDir } = await makeAwaitingApprovalRun();
      process.env.QA_SUMMARY_APPROVAL_FEEDBACK = 'Tighten the risk section.';
      const cap = captureConsole();
      try {
        const code = await runPhase4('FEAT-1', runDir, mode);
        expect(code).toBe(0);

        const task = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'));
        expect(task.review_status).toBe('changes_requested');
        const feedback = JSON.parse(
          await readFile(join(runDir, 'context', 'approval_feedback.json'), 'utf8')
        );
        expect(feedback.feedback).toBe('Tighten the risk section.');
      } finally {
        cap.restore();
        await rm(root, { recursive: true, force: true });
      }
    });
  }

  it('fails loudly when an approval decision is set but cannot be honoured', async () => {
    const root = await mkdtemp(join(tmpdir(), 'qa-summary-phase4-wrongstate-'));
    const runDir = join(root, 'run');
    await mkdir(join(runDir, 'context'), { recursive: true });
    // Not awaiting approval — the operator is approving at the wrong moment.
    await writeFile(
      join(runDir, 'task.json'),
      JSON.stringify({ overall_status: 'review_in_progress', current_phase: 'phase4' }, null, 2),
      'utf8'
    );
    await writeFile(join(runDir, 'run.json'), JSON.stringify({}, null, 2), 'utf8');
    process.env.QA_SUMMARY_APPROVAL_DECISION = 'APPROVE';
    const cap = captureConsole();
    try {
      const code = await runPhase4('FEAT-1', runDir, '--post');
      expect(code).toBe(2);
      const errors = cap.errors.join('\n');
      // Must name the real cause, not the generic "awaiting" message.
      expect(errors).toContain('QA_SUMMARY_APPROVAL_DECISION');
      expect(errors).toContain('review_in_progress');
    } finally {
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });

  it('does not block the documented revision re-entry when feedback is still exported', async () => {
    const root = await mkdtemp(join(tmpdir(), 'qa-summary-phase4-reentry-'));
    const runDir = join(root, 'run');
    await mkdir(join(runDir, 'context'), { recursive: true });
    // State left behind by queueRevisionFeedback; the operator now re-runs
    // --post to re-enter review, often with the feedback var still in scope.
    await writeFile(
      join(runDir, 'task.json'),
      JSON.stringify(
        {
          overall_status: 'review_in_progress',
          current_phase: 'phase4',
          review_status: 'changes_requested',
        },
        null,
        2
      ),
      'utf8'
    );
    await writeFile(join(runDir, 'run.json'), JSON.stringify({}, null, 2), 'utf8');
    process.env.QA_SUMMARY_APPROVAL_FEEDBACK = 'Tighten the risk section.';
    const cap = captureConsole();
    try {
      const code = await runPhase4('FEAT-1', runDir, '--post');
      expect(code).toBe(0);
      expect(cap.logs.join('\n')).toContain('SPAWN_MANIFEST');
    } finally {
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });

  it('blocks a stray APPROVE during the changes_requested re-entry', async () => {
    const root = await mkdtemp(join(tmpdir(), 'qa-summary-phase4-strayapprove-'));
    const runDir = join(root, 'run');
    await mkdir(join(runDir, 'context'), { recursive: true });
    await writeFile(
      join(runDir, 'task.json'),
      JSON.stringify(
        {
          overall_status: 'review_in_progress',
          current_phase: 'phase4',
          review_status: 'changes_requested',
        },
        null,
        2
      ),
      'utf8'
    );
    await writeFile(join(runDir, 'run.json'), JSON.stringify({}, null, 2), 'utf8');
    // Approving while the draft is being regenerated is contradictory. Only
    // lingering FEEDBACK is exempt here -- a stray APPROVE must not be
    // silently discarded by falling through to the review re-spawn.
    process.env.QA_SUMMARY_APPROVAL_DECISION = 'APPROVE';
    const cap = captureConsole();
    try {
      const code = await runPhase4('FEAT-1', runDir, '--post');
      expect(code).toBe(2);
      expect(cap.errors.join('\n')).toContain('QA_SUMMARY_APPROVAL_DECISION');
      expect(cap.logs.join('\n')).not.toContain('SPAWN_MANIFEST');
    } finally {
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });

  it('still reports awaiting approval when no decision is supplied', async () => {
    const { root, runDir } = await makeAwaitingApprovalRun();
    const cap = captureConsole();
    try {
      const code = await runPhase4('FEAT-1', runDir, 'main');
      expect(code).toBe(2);
      expect(cap.errors.join('\n')).toContain('Awaiting APPROVE');
    } finally {
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });
});
