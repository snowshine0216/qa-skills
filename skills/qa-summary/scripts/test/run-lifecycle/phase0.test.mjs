import { describe, it, expect } from 'vitest';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

// We test runPhase0 directly.
// runDir must embed /output/qa-summary/ so resolveQaSummaryRepoRoot can derive repoRoot.
// Structure: <root>/output/qa-summary/<featureKey>   → repoRoot = <root>
// Plan file: <root>/output/qa-plan-orchestrator/<featureKey>/qa_plan_final.md
// Defects:   <root>/output/defects-analysis/<featureKey>/

async function makeRunDir(root, featureKey) {
  const runDir = join(root, 'output', 'qa-summary', featureKey);
  await mkdir(runDir, { recursive: true });
  await mkdir(join(runDir, 'context'), { recursive: true });
  await mkdir(join(runDir, 'drafts'), { recursive: true });
  await mkdir(join(runDir, 'archive'), { recursive: true });
  return runDir;
}

async function makePlanFile(root, featureKey) {
  const planDir = join(root, 'output', 'qa-plan-orchestrator', featureKey);
  await mkdir(planDir, { recursive: true });
  await writeFile(join(planDir, 'qa_plan_final.md'), '# QA Plan\n');
}

// Capture console output during a test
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

const { runPhase0 } = await import('../../lib/run-lifecycle/phase0.mjs');

describe('phase0 — early validation (only fires when reportState === FRESH)', () => {
  it('returns 2 and logs BLOCKED when qa plan is missing and no confluence info', async () => {
    const root = await mkdtemp(join(tmpdir(), 'phase0-'));
    const runDir = await makeRunDir(root, 'FEAT-1');
    const cap = captureConsole();
    try {
      const code = await runPhase0('FEAT-1', runDir, {});
      expect(code).toBe(2);
      const combined = cap.errors.join('\n');
      expect(combined).toMatch(/BLOCKED/);
    } finally {
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });

  it('returns 2 and logs BLOCKED when qa plan is missing (confluence present)', async () => {
    const root = await mkdtemp(join(tmpdir(), 'phase0-'));
    const runDir = await makeRunDir(root, 'FEAT-2');
    const cap = captureConsole();
    try {
      const code = await runPhase0('FEAT-2', runDir, { confluence_page_url: 'https://wiki.example.com/pages/1' });
      expect(code).toBe(2);
      expect(cap.errors.join('\n')).toMatch(/BLOCKED/);
    } finally {
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });

  it('returns 2 and logs BLOCKED when confluence missing (qa plan present)', async () => {
    const root = await mkdtemp(join(tmpdir(), 'phase0-'));
    const runDir = await makeRunDir(root, 'FEAT-3');
    await makePlanFile(root, 'FEAT-3');
    const cap = captureConsole();
    try {
      const code = await runPhase0('FEAT-3', runDir, {});
      expect(code).toBe(2);
      expect(cap.errors.join('\n')).toMatch(/BLOCKED/);
    } finally {
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });

  it('proceeds (returns 0) when both qa plan and confluence info are present', async () => {
    const root = await mkdtemp(join(tmpdir(), 'phase0-'));
    const runDir = await makeRunDir(root, 'FEAT-4');
    await makePlanFile(root, 'FEAT-4');
    const cap = captureConsole();
    try {
      const code = await runPhase0('FEAT-4', runDir, { confluence_page_url: 'https://wiki.example.com/pages/2' });
      expect(code).toBe(0);
    } finally {
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe('phase0 — publish_mode inference from confluence URL', () => {
  it('CONFLUENCE_PARENT_URL → stores publish_mode: create_new in task.json', async () => {
    const root = await mkdtemp(join(tmpdir(), 'phase0-'));
    const runDir = await makeRunDir(root, 'FEAT-5');
    await makePlanFile(root, 'FEAT-5');
    const cap = captureConsole();
    try {
      await runPhase0('FEAT-5', runDir, { confluence_parent_url: 'https://wiki.example.com/pages/12345' });
      const task = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'));
      expect(task.publish_mode).toBe('create_new');
    } finally {
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });

  it('PARENT_PAGE_ID → stores publish_mode: create_new in task.json', async () => {
    const root = await mkdtemp(join(tmpdir(), 'phase0-'));
    const runDir = await makeRunDir(root, 'FEAT-6');
    await makePlanFile(root, 'FEAT-6');
    const cap = captureConsole();
    try {
      await runPhase0('FEAT-6', runDir, { parent_page_id: '99999', confluence_parent_url: 'https://wiki.example.com/pages/99999' });
      const task = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'));
      expect(task.publish_mode).toBe('create_new');
    } finally {
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });

  it('CONFLUENCE_PAGE_URL → stores publish_mode: update_existing in task.json', async () => {
    const root = await mkdtemp(join(tmpdir(), 'phase0-'));
    const runDir = await makeRunDir(root, 'FEAT-7');
    await makePlanFile(root, 'FEAT-7');
    const cap = captureConsole();
    try {
      await runPhase0('FEAT-7', runDir, { confluence_page_url: 'https://wiki.example.com/pages/3' });
      const task = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'));
      expect(task.publish_mode).toBe('update_existing');
    } finally {
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });

  it('CONFLUENCE_PAGE_ID → stores publish_mode: update_existing in task.json', async () => {
    const root = await mkdtemp(join(tmpdir(), 'phase0-'));
    const runDir = await makeRunDir(root, 'FEAT-8');
    await makePlanFile(root, 'FEAT-8');
    const cap = captureConsole();
    try {
      await runPhase0('FEAT-8', runDir, { confluence_page_id: '77777', confluence_page_url: 'https://wiki.example.com/pages/77777' });
      const task = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'));
      expect(task.publish_mode).toBe('update_existing');
    } finally {
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe('phase0 — defects-analysis informational log', () => {
  it('logs "will auto-generate" when no defect artifacts exist', async () => {
    const root = await mkdtemp(join(tmpdir(), 'phase0-'));
    const runDir = await makeRunDir(root, 'FEAT-9');
    await makePlanFile(root, 'FEAT-9');
    const cap = captureConsole();
    try {
      await runPhase0('FEAT-9', runDir, { confluence_page_url: 'https://wiki.example.com/pages/4' });
      expect(cap.logs.join('\n')).toMatch(/auto-generate/);
    } finally {
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });

  it('logs "will ask to reuse or regenerate" when defect final report exists', async () => {
    const root = await mkdtemp(join(tmpdir(), 'phase0-'));
    const runDir = await makeRunDir(root, 'FEAT-10');
    await makePlanFile(root, 'FEAT-10');
    const defectsDir = join(root, 'output', 'defects-analysis', 'FEAT-10');
    await mkdir(defectsDir, { recursive: true });
    await writeFile(join(defectsDir, 'FEAT-10_REPORT_FINAL.md'), '# Final\n');
    const cap = captureConsole();
    try {
      await runPhase0('FEAT-10', runDir, { confluence_page_url: 'https://wiki.example.com/pages/5' });
      expect(cap.logs.join('\n')).toMatch(/reuse or regenerate/);
    } finally {
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });

  it('logs "will ask to reuse or regenerate" when defect draft exists', async () => {
    const root = await mkdtemp(join(tmpdir(), 'phase0-'));
    const runDir = await makeRunDir(root, 'FEAT-11');
    await makePlanFile(root, 'FEAT-11');
    const defectsDir = join(root, 'output', 'defects-analysis', 'FEAT-11');
    await mkdir(defectsDir, { recursive: true });
    await writeFile(join(defectsDir, 'FEAT-11_REPORT_DRAFT.md'), '# Draft\n');
    const cap = captureConsole();
    try {
      await runPhase0('FEAT-11', runDir, { confluence_page_url: 'https://wiki.example.com/pages/6' });
      expect(cap.logs.join('\n')).toMatch(/reuse or regenerate/);
    } finally {
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe('phase0 — new task.json / run.json defaults', () => {
  it('writes phase1_step, feature_design_source, feature_prs_count defaults to task.json', async () => {
    const root = await mkdtemp(join(tmpdir(), 'phase0-defaults-'));
    const runDir = await makeRunDir(root, 'FEAT-D1');
    await makePlanFile(root, 'FEAT-D1');
    const cap = captureConsole();
    try {
      await runPhase0('FEAT-D1', runDir, { confluence_page_url: 'https://wiki.example.com/pages/100' });
      const task = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'));
      expect(task.phase1_step).toBe('planner_resolved');
      expect(task.feature_design_source).toBeNull();
      expect(task.feature_design_page_id).toBeNull();
      expect(task.feature_prs_source).toBeNull();
      expect(task.feature_prs_count).toBe(0);
    } finally {
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });

  it('writes feature_context_collected_at and subtask_timestamps.feature_context as null to run.json', async () => {
    const root = await mkdtemp(join(tmpdir(), 'phase0-run-defaults-'));
    const runDir = await makeRunDir(root, 'FEAT-D2');
    await makePlanFile(root, 'FEAT-D2');
    const cap = captureConsole();
    try {
      await runPhase0('FEAT-D2', runDir, { confluence_page_url: 'https://wiki.example.com/pages/101' });
      const run = JSON.parse(await readFile(join(runDir, 'run.json'), 'utf8'));
      expect(run.feature_context_collected_at).toBeNull();
      expect(run.subtask_timestamps.feature_context).toBeNull();
    } finally {
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe('phase0 — existing behavior preserved (skip validation in non-FRESH states)', () => {
  it('skips validation when reportState is DRAFT_EXISTS (resume mode)', async () => {
    const root = await mkdtemp(join(tmpdir(), 'phase0-'));
    const runDir = await makeRunDir(root, 'FEAT-12');
    // Create draft file to trigger DRAFT_EXISTS state
    await writeFile(join(runDir, 'drafts', 'FEAT-12_QA_SUMMARY_DRAFT.md'), '# Draft\n');
    const cap = captureConsole();
    try {
      // No qa plan, no confluence — but should NOT block because DRAFT_EXISTS
      const code = await runPhase0('FEAT-12', runDir, {});
      expect(code).toBe(0);
      expect(cap.errors.join('\n')).not.toMatch(/BLOCKED/);
    } finally {
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });

  it('skips validation when reportState is FINAL_EXISTS (use_existing mode)', async () => {
    const root = await mkdtemp(join(tmpdir(), 'phase0-'));
    const runDir = await makeRunDir(root, 'FEAT-13');
    // Create final file to trigger FINAL_EXISTS state
    await writeFile(join(runDir, 'FEAT-13_QA_SUMMARY_FINAL.md'), '# Final\n');
    const cap = captureConsole();
    try {
      const code = await runPhase0('FEAT-13', runDir, {});
      expect(code).toBe(0);
      expect(cap.errors.join('\n')).not.toMatch(/BLOCKED/);
    } finally {
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe('phase0 — re-run preserves the Confluence publish target', () => {
  it('keeps publish_mode, parent_page_id and confluence_target when re-run without them', async () => {
    const root = await mkdtemp(join(tmpdir(), 'phase0-rerun-'));
    const runDir = await makeRunDir(root, 'FEAT-20');
    await makePlanFile(root, 'FEAT-20');
    const cap = captureConsole();
    try {
      // First run captures the operator-supplied target.
      await runPhase0('FEAT-20', runDir, {
        parent_page_id: '6437175676',
        confluence_parent_url: 'https://wiki.example.com/pages/6437175676',
      });
      const first = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'));
      expect(first.publish_mode).toBe('create_new');
      expect(first.parent_page_id).toBe('6437175676');

      // A later phase records the page it published to.
      await writeFile(
        join(runDir, 'task.json'),
        JSON.stringify({ ...first, confluence_target: '6506250359' }, null, 2),
        'utf8'
      );

      // orchestrate.sh restarts from phase 0 on every invocation, so this
      // re-run happens routinely -- and must not discard the target.
      await runPhase0('FEAT-20', runDir, {});
      const second = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'));
      expect(second.publish_mode).toBe('create_new');
      expect(second.parent_page_id).toBe('6437175676');
      expect(second.confluence_target).toBe('6506250359');
    } finally {
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });

  it('lets an explicitly supplied target override the stored one', async () => {
    const root = await mkdtemp(join(tmpdir(), 'phase0-override-'));
    const runDir = await makeRunDir(root, 'FEAT-21');
    await makePlanFile(root, 'FEAT-21');
    const cap = captureConsole();
    try {
      await runPhase0('FEAT-21', runDir, {
        parent_page_id: '1111',
        confluence_parent_url: 'https://wiki.example.com/pages/1111',
      });
      await runPhase0('FEAT-21', runDir, {
        parent_page_id: '2222',
        confluence_parent_url: 'https://wiki.example.com/pages/2222',
      });
      const task = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'));
      expect(task.parent_page_id).toBe('2222');
    } finally {
      cap.restore();
      await rm(root, { recursive: true, force: true });
    }
  });
});
