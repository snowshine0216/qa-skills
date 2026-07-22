#!/usr/bin/env node
/**
 * Phase 5: Publish decision - skip, update, or create.
 */

import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mergeConfluenceMarkdown } from './mergeConfluenceMarkdown.mjs';
import { resolveSharedSkillScript } from '../repo-paths/sharedSkillPaths.mjs';

const PUBLISH_MODES = new Set(['skip', 'update_existing', 'create_new']);
const SCRIPT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SKILL_ROOT = join(SCRIPT_DIR, '..');

function firstNonEmpty(...values) {
  return values.find((value) => typeof value === 'string' && value.trim()) || null;
}

function parsePublishOutput(stdout = '') {
  return String(stdout)
    .split(/\r?\n/)
    .reduce((acc, line) => {
      const separatorIndex = line.indexOf('=');
      if (separatorIndex <= 0) return acc;
      acc[line.slice(0, separatorIndex)] = line.slice(separatorIndex + 1);
      return acc;
    }, {});
}

async function runRuntimeCheck({ featureKey, contextDir, skillRoot, scriptDir, checkRuntimeEnv }) {
  if (checkRuntimeEnv) {
    return checkRuntimeEnv({ featureKey, contextDir, skillRoot, scriptDir });
  }

  const { spawnSync } = await import('node:child_process');
  const result = spawnSync(
    'node',
    [join(scriptDir, 'check_runtime_env.mjs'), featureKey, 'confluence', contextDir],
    { encoding: 'utf8', cwd: skillRoot }
  );

  return {
    ok: result.status === 0,
    stderr: result.stderr,
    stdout: result.stdout,
  };
}

async function publishMergedMarkdown({
  publishToConfluence,
  resolveSharedSkillScript: resolveSharedSkillScriptDep,
  skillRoot,
  mergedPath,
  publishMode,
  resolvedPageId,
  publishSpace,
  publishTitle,
  featureKey,
  parentPageId,
}) {
  if (publishToConfluence) {
    return publishToConfluence({
      mergedPath,
      publishMode,
      resolvedPageId,
      publishSpace,
      publishTitle,
      featureKey,
      parentPageId,
    });
  }

  const confluenceScript = await (resolveSharedSkillScriptDep || resolveSharedSkillScript)({
    skillRoot,
    skillName: 'confluence',
    scriptRelativePath: 'scripts/run-confluence-publish.sh',
  });
  if (!confluenceScript || typeof confluenceScript !== 'string') {
    return {
      ok: false,
      stderr: 'Confluence publish helper could not be resolved via skill-path-registrar.',
      stdout: '',
    };
  }
  const { spawnSync } = await import('node:child_process');
  const publishArgs = ['--input', mergedPath];
  if (publishMode === 'update_existing' && resolvedPageId) {
    publishArgs.push('--page-id', resolvedPageId);
  } else if (publishMode === 'create_new' && parentPageId) {
    // Use create-child when a parent page ID is available; --space is required by the script
    const spaceArg = publishSpace || 'CQT';
    publishArgs.push('--space', spaceArg, '--title', publishTitle || `QA Summary — ${featureKey}`, '--parent-id', parentPageId);
  } else if (publishMode === 'create_new' && publishSpace) {
    publishArgs.push('--space', publishSpace, '--title', publishTitle || `QA Summary — ${featureKey}`);
  }

  if (publishArgs.length <= 2) {
    return { ok: true };
  }

  const publishResult = spawnSync('bash', [confluenceScript, ...publishArgs], {
    encoding: 'utf8',
    cwd: skillRoot,
  });

  return {
    ok: publishResult.status === 0,
    stderr: publishResult.stderr,
    stdout: publishResult.stdout,
  };
}

async function readTask(taskPath) {
  try {
    const raw = await readFile(taskPath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

function normalizePublishMode(value) {
  if (typeof value !== 'string') return null;
  const normalized = value.trim();
  return PUBLISH_MODES.has(normalized) ? normalized : null;
}

async function persistPublishChoice(runDir, publishMode) {
  await writeFile(
    join(runDir, 'context', 'publish_choice.json'),
    `${JSON.stringify({ publishMode }, null, 2)}\n`,
    'utf8'
  );
}

async function readPersistedTarget(runDir, task) {
  const base = task?.confluence_target || {};
  let fileTarget = {};
  try {
    const raw = await readFile(join(runDir, 'context', 'confluence_target.json'), 'utf8');
    fileTarget = JSON.parse(raw);
  } catch {
    /* ignore */
  }
  const merged = { ...fileTarget, ...base };
  if (!merged.parent_page_id) {
    merged.parent_page_id = task?.parent_page_id || fileTarget?.parent_page_id || null;
  }
  return merged;
}

async function resolveFeatureSummary(featureKey, runDir, fetchFeatureSummary) {
  if (fetchFeatureSummary) return fetchFeatureSummary(featureKey);
  try {
    const raw = await readFile(join(runDir, 'context', 'jira_feature_meta.json'), 'utf8');
    const meta = JSON.parse(raw);
    if (meta.summary) return meta.summary;
  } catch {
    /* not available */
  }

  try {
    const { spawnSync } = await import('node:child_process');
    const result = spawnSync('jira', ['issue', 'view', featureKey, '--output', 'json'], {
      encoding: 'utf8',
    });
    if (result.status === 0 && result.stdout) {
      const issue = JSON.parse(result.stdout);
      return issue.fields?.summary || issue.summary || null;
    }
  } catch {
    /* ignore */
  }
  return null;
}

async function findConfluencePageIdByTitle({
  publishTitle,
  publishSpace,
  skillRoot,
  findConfluencePageId,
}) {
  if (!publishTitle) return null;
  if (findConfluencePageId) {
    return findConfluencePageId({ publishTitle, publishSpace, skillRoot });
  }

  // Primary: use Confluence content search API (reliable, no dependency on `confluence find` CLI)
  try {
    const configPath = join(
      String(process.env.HOME || ''),
      '.confluence-cli',
      'config.json'
    );
    const { readFile: rf } = await import('node:fs/promises');
    const cfgRaw = await rf(configPath, 'utf8');
    const cfg = JSON.parse(cfgRaw);
    const baseUrl = `https://${cfg.domain}${cfg.apiPath}`;
    const spaceClause = publishSpace ? ` AND space="${publishSpace}"` : '';
    const cql = `title="${publishTitle.replace(/"/g, '\\"')}"${spaceClause}`;
    const { default: https } = await import('node:https');
    const token = Buffer.from(`${cfg.email}:${cfg.token}`).toString('base64');
    const url = `${baseUrl}/content/search?cql=${encodeURIComponent(cql)}&limit=5`;
    const body = await new Promise((resolve, reject) => {
      const req = https.get(url, { headers: { Authorization: `Basic ${token}`, 'Content-Type': 'application/json' } }, (res) => {
        let data = '';
        res.on('data', (c) => { data += c; });
        res.on('end', () => resolve(data));
      });
      req.on('error', reject);
    });
    const parsed = JSON.parse(body);
    const results = parsed.results ?? [];
    if (results.length === 1) return String(results[0].id);
  } catch {
    /* fall through to CLI fallback */
  }

  // Fallback: `confluence find` CLI
  const args = ['find', publishTitle];
  if (publishSpace) args.push('--space', publishSpace);

  const { spawnSync } = await import('node:child_process');
  const result = spawnSync('confluence', args, {
    encoding: 'utf8',
    cwd: skillRoot,
  });
  if (result.status !== 0) return null;

  const ids = [...new Set((result.stdout.match(/[0-9]{5,}/g) ?? []).filter(Boolean))];
  return ids.length === 1 ? ids[0] : null;
}

function resolveExecutionPaths() {
  return {
    scriptDir: SCRIPT_DIR,
    skillRoot: SKILL_ROOT,
  };
}

async function resolvePublishedTarget({
  publishMode,
  target,
  publishResult,
  resolvedPageId,
  publishSpace,
  publishTitle,
  skillRoot,
  findConfluencePageId,
}) {
  const publishOutput = parsePublishOutput(publishResult.stdout);
  const pageUrl = firstNonEmpty(
    target.pageUrl,
    publishResult.pageUrl,
    publishResult.page_url,
    publishOutput.page_url,
    publishOutput.pageUrl
  );
  let pageId = firstNonEmpty(
    target.pageId,
    publishResult.pageId,
    publishResult.page_id,
    publishOutput.page_id,
    publishOutput.pageId,
    resolvedPageId
  );

  if (!pageId && publishMode === 'create_new') {
    pageId = await findConfluencePageIdByTitle({
      publishTitle,
      publishSpace,
      skillRoot,
      findConfluencePageId,
    });
  }

  return {
    ...target,
    pageId,
    pageUrl,
    publishSpace,
    publishTitle,
  };
}

// Terminal review states that mean the draft was shown but NOT yet approved by a
// human. Phase 4's --post accept path sets `awaiting_approval`; a revision round
// sets `review_in_progress`. Only the explicit APPROVE handshake
// (QA_SUMMARY_APPROVAL_DECISION=APPROVE via phase4.sh --post) advances the task to
// `approved`. See phase4.mjs markApproved().
const UNAPPROVED_REVIEW_STATES = new Set(['awaiting_approval', 'review_in_progress']);

// Enforce the human-approval handshake before any publish work.
//
// Constraint (publish-and-notification.md:26): "Never publish without explicit
// user confirmation after the reviewed draft is shown." Publishing REPLACES the
// entire Confluence QA Summary section, so it must be gated on the approved state.
//
// Gate rule: block iff the task is sitting in a non-approved review state
// (awaiting_approval | review_in_progress). We deliberately do NOT hard-require
// `overall_status === 'approved'` because legitimate run modes can reach phase 5
// without the review phase having executed in THIS resume — e.g. a use_existing /
// cached resume, or an isolated direct call in tests. Those tasks never entered a
// review state, so they are exempt. The only way to be in an unapproved review
// state is to have run phase 4 and stopped at the approval gate, which is exactly
// what we must block. This also blocks the local-only `skip` publish path when
// unapproved, since skip still finalizes and stamps `approved` on the task.
function approvalGateBlocked(task) {
  return UNAPPROVED_REVIEW_STATES.has(task?.overall_status);
}

export async function runPhase5(featureKey, runDir, input = {}, deps = {}) {
  const taskPath = join(runDir, 'task.json');
  const task = await readTask(taskPath);

  if (approvalGateBlocked(task)) {
    console.error(
      'BLOCKED: QA Summary draft is not approved — refusing to publish.\n' +
      '  The review phase left the task in a non-approved state ' +
      `(overall_status=${task.overall_status}).\n` +
      '  Review the draft, then complete the approval handshake:\n' +
      '    QA_SUMMARY_APPROVAL_DECISION=APPROVE bash scripts/phase4.sh <feature-key> <run-dir> --post\n' +
      '  (or request another round with QA_SUMMARY_APPROVAL_FEEDBACK=<feedback>).\n' +
      '  Phase 5 will only run once overall_status is "approved".'
    );
    return 2;
  }

  const persistedTarget = await readPersistedTarget(runDir, task);
  const publishMode =
    normalizePublishMode(input.publish_mode) ||
    normalizePublishMode(process.env.PUBLISH_MODE) ||
    normalizePublishMode(task.publish_mode);

  await persistPublishChoice(runDir, publishMode);

  if (!publishMode) {
    console.error('BLOCKED: Choose publish mode: skip, update_existing, or create_new.');
    return 2;
  }

  if (publishMode === 'skip') {
    task.overall_status = 'approved';
    task.current_phase = 'phase5';
    task.publish_mode = publishMode;
    task.updated_at = new Date().toISOString();
    await writeFile(taskPath, `${JSON.stringify(task, null, 2)}\n`, 'utf8');
    console.log('PHASE5_DONE');
    return 0;
  }

  const contextDir = join(runDir, 'context');
  const { scriptDir, skillRoot } = resolveExecutionPaths();
  const checkResult = await runRuntimeCheck({
    featureKey,
    contextDir,
    skillRoot,
    scriptDir,
    checkRuntimeEnv: deps.checkRuntimeEnv,
  });

  if (!checkResult.ok) {
    console.error('BLOCKED: Confluence access validation failed.');
    return 2;
  }

  const pageId = input.confluence_page_id || process.env.CONFLUENCE_PAGE_ID || persistedTarget.pageId;
  const pageUrl = input.confluence_page_url || process.env.CONFLUENCE_PAGE_URL || persistedTarget.pageUrl;
  let publishSpace = input.publish_space || process.env.PUBLISH_SPACE || persistedTarget.publishSpace;
  const parentPageId =
    input.parent_page_id ||
    process.env.PARENT_PAGE_ID ||
    persistedTarget.parent_page_id ||
    task?.parent_page_id ||
    null;

  if (publishMode === 'update_existing' && !pageId && !pageUrl) {
    console.error('BLOCKED: Provide Confluence link or exact page ID');
    return 2;
  }

  if (publishMode === 'create_new' && !publishSpace) {
    let defaultSpace = 'QA';
    try {
      const configRaw = await readFile(join(skillRoot, 'config', 'runtime-sources.json'), 'utf8');
      const config = JSON.parse(configRaw);
      defaultSpace = config.default_publish_space || defaultSpace;
    } catch {
      /* use default */
    }
    publishSpace = process.env.PUBLISH_SPACE || process.env.DEFAULT_PUBLISH_SPACE || defaultSpace;
  }

  const featureSummary = await resolveFeatureSummary(featureKey, runDir, deps.fetchFeatureSummary);
  const resolvedTitle = featureSummary ? `${featureKey}: ${featureSummary}` : `QA Summary — ${featureKey}`;

  const target = {
    pageId,
    pageUrl,
    publishSpace,
    publishTitle: resolvedTitle,
    parent_page_id: parentPageId,
  };
  await writeFile(
    join(runDir, 'context', 'confluence_target.json'),
    `${JSON.stringify(target, null, 2)}\n`,
    'utf8'
  );

  let merged = '';
  try {
    merged = await (deps.mergeMarkdown || mergeConfluenceMarkdown)({
      featureKey,
      runDir,
      publishMode,
      target,
    });
  } catch (error) {
    console.error(`BLOCKED: ${error.message}`);
    return 2;
  }

  const mergedPath = join(runDir, `${featureKey}_QA_SUMMARY_MERGED.md`);
  await writeFile(mergedPath, merged, 'utf8');

  const { extractPageIdFromUrl } = await import('./mergeConfluenceMarkdown.mjs');
  const resolvedPageId = pageId || (pageUrl ? extractPageIdFromUrl(pageUrl) : null);
  if (publishMode === 'update_existing' && !resolvedPageId) {
    console.error('BLOCKED: Confluence page URL must resolve to an exact page ID');
    return 2;
  }
  const publishResult = await publishMergedMarkdown({
    publishToConfluence: deps.publishToConfluence,
    resolveSharedSkillScript: deps.resolveSharedSkillScript,
    skillRoot,
    mergedPath,
    publishMode,
    resolvedPageId,
    publishSpace,
    publishTitle: resolvedTitle,
    featureKey,
    parentPageId,
  });

  if (!publishResult.ok) {
    console.error('BLOCKED: Confluence publish failed:', publishResult.stderr || publishResult.stdout);
    return 2;
  }

  const publishedTarget = await resolvePublishedTarget({
    publishMode,
    target,
    publishResult,
    resolvedPageId,
    publishSpace,
    publishTitle: resolvedTitle,
    skillRoot,
    findConfluencePageId: deps.findConfluencePageId,
  });
  if (
    publishMode === 'create_new' &&
    !publishedTarget.pageId &&
    !publishedTarget.pageUrl
  ) {
    console.error('BLOCKED: Confluence publish completed but no page identity could be resolved.');
    return 2;
  }
  await writeFile(
    join(runDir, 'context', 'confluence_target.json'),
    `${JSON.stringify(publishedTarget, null, 2)}\n`,
    'utf8'
  );

  task.overall_status = 'approved';
  task.current_phase = 'phase5';
  task.publish_mode = publishMode;
  task.confluence_target = publishedTarget;
  task.updated_at = new Date().toISOString();
  await writeFile(taskPath, `${JSON.stringify(task, null, 2)}\n`, 'utf8');

  console.log('PHASE5_DONE');
  return 0;
}

async function main() {
  const featureKey = process.argv[2];
  const runDir = process.argv[3];
  if (!featureKey || !runDir) {
    console.error('Usage: phase5.mjs <feature-key> <run-dir>');
    process.exit(1);
  }
  const input = {
    publish_mode: process.env.PUBLISH_MODE,
    confluence_page_id: process.env.CONFLUENCE_PAGE_ID,
    confluence_page_url: process.env.CONFLUENCE_PAGE_URL,
    publish_space: process.env.PUBLISH_SPACE,
    publish_title: process.env.PUBLISH_TITLE,
    parent_page_id: process.env.PARENT_PAGE_ID,
  };
  const code = await runPhase5(featureKey, runDir, input);
  process.exit(code);
}

if (process.argv[1]?.includes('phase5.mjs')) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
