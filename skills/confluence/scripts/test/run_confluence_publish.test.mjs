import { test } from 'vitest';
import assert from 'assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { execFileSync, spawnSync } from 'child_process';
import { BASH_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../../../');
const scriptPath = path.join(
  repoRoot,
  'skills/confluence/scripts/run-confluence-publish.sh',
);

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'confluence-skill-'));
}

function writeExecutable(filePath, content) {
  fs.writeFileSync(filePath, content, 'utf8');
  fs.chmodSync(filePath, 0o755);
}

function makeMarkdownFile(tempDir) {
  const inputPath = path.join(tempDir, 'input.md');
  fs.writeFileSync(inputPath, '# Title\n\nBody\n', 'utf8');
  return inputPath;
}

function makeMockConfluence(tempDir, mode) {
  const logPath = path.join(tempDir, 'confluence.log');
  const mockPath = path.join(tempDir, 'mock-confluence.sh');
  const script = `#!/bin/sh
set -eu
printf '%s\n' "$*" >> "${logPath}"
cmd="\${1-}"
shift || true
case "$cmd" in
  find)
    case "${mode}" in
      update)
        printf '%s\n' '987654321 TEAM Release Notes https://example.atlassian.net/wiki/spaces/TEAM/pages/987654321/Release+Notes'
        ;;
      create)
        ;;
      ambiguous)
        printf '%s\n' '111111111 TEAM Release Notes https://example.atlassian.net/wiki/spaces/TEAM/pages/111111111/Release+Notes'
        printf '%s\n' '222222222 TEAM Release Notes https://example.atlassian.net/wiki/spaces/TEAM/pages/222222222/Release+Notes'
        ;;
      parent-match)
        printf '%s\n' '111111111 TEAM Release Notes https://example.atlassian.net/wiki/spaces/TEAM/pages/111111111/Release+Notes'
        printf '%s\n' '222222222 TEAM Release Notes https://example.atlassian.net/wiki/spaces/TEAM/pages/222222222/Release+Notes'
        ;;
    esac
    ;;
  children)
    case "${mode}" in
      parent-match)
        printf '%s\n' '[{"id":"333444555","title":"Release Notes"},{"id":"999000111","title":"Another Page"}]'
        ;;
    esac
    ;;
  update)
    printf '%s\n' 'updated'
    ;;
  create)
    printf '%s\n' 'created 222333444'
    ;;
  create-child)
    printf '%s\n' 'created-child 333444555'
    ;;
esac
`;

  writeExecutable(mockPath, script);
  return { logPath, mockPath };
}

function readLog(logPath) {
  return fs.readFileSync(logPath, 'utf8').trim().split('\n').filter(Boolean);
}

test('fails when no target mode is provided', () => {
  const tempDir = makeTempDir();
  const inputPath = makeMarkdownFile(tempDir);
  const outputPath = path.join(tempDir, 'output.html');

  const result = spawnSync('/bin/bash', [scriptPath, '--input', inputPath, '--output-html', outputPath], {
    cwd: repoRoot,
    encoding: 'utf8',
    timeout: BASH_TIMEOUT_MS,
  });

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /provide either --page-id or --space with --title/i);
}, 65000);

test('fails dry-run without an explicit output html path', () => {
  const tempDir = makeTempDir();
  const inputPath = makeMarkdownFile(tempDir);

  const result = spawnSync('/bin/bash', [scriptPath, '--input', inputPath, '--page-id', '123456789', '--dry-run'], {
    cwd: repoRoot,
    encoding: 'utf8',
    timeout: BASH_TIMEOUT_MS,
  });

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /--dry-run requires --output-html/i);
}, 65000);

test('updates an existing page by page id using storage format', () => {
  const tempDir = makeTempDir();
  const inputPath = makeMarkdownFile(tempDir);
  const outputPath = path.join(tempDir, 'output.html');
  const { logPath, mockPath } = makeMockConfluence(tempDir, 'update');

  execFileSync(
    '/bin/bash',
    [scriptPath, '--input', inputPath, '--page-id', '123456789', '--output-html', outputPath],
    {
      cwd: repoRoot,
      encoding: 'utf8',
      timeout: BASH_TIMEOUT_MS,
      env: { ...process.env, CONFLUENCE_BIN: mockPath },
    },
  );

  const logLines = readLog(logPath);
  assert.deepEqual(logLines, [
    `update 123456789 --file ${outputPath} --format storage`,
  ]);
  assert.match(fs.readFileSync(outputPath, 'utf8'), /<h1>Title<\/h1>/);
}, 65000);

test('finds and updates an existing page by title and space', () => {
  const tempDir = makeTempDir();
  const inputPath = makeMarkdownFile(tempDir);
  const outputPath = path.join(tempDir, 'output.html');
  const { logPath, mockPath } = makeMockConfluence(tempDir, 'update');

  execFileSync(
    '/bin/bash',
    [scriptPath, '--input', inputPath, '--space', 'TEAM', '--title', 'Release Notes', '--output-html', outputPath],
    {
      cwd: repoRoot,
      encoding: 'utf8',
      timeout: BASH_TIMEOUT_MS,
      env: { ...process.env, CONFLUENCE_BIN: mockPath },
    },
  );

  const logLines = readLog(logPath);
  assert.deepEqual(logLines, [
    'find Release Notes --space TEAM',
    `update 987654321 --file ${outputPath} --format storage`,
  ]);
}, 65000);

test('creates a child page when no existing match is found', () => {
  const tempDir = makeTempDir();
  const inputPath = makeMarkdownFile(tempDir);
  const outputPath = path.join(tempDir, 'output.html');
  const { logPath, mockPath } = makeMockConfluence(tempDir, 'create');

  execFileSync(
    '/bin/bash',
    [
      scriptPath,
      '--input',
      inputPath,
      '--space',
      'TEAM',
      '--title',
      'Release Notes',
      '--parent-id',
      '999888777',
      '--output-html',
      outputPath,
    ],
    {
      cwd: repoRoot,
      encoding: 'utf8',
      timeout: BASH_TIMEOUT_MS,
      env: { ...process.env, CONFLUENCE_BIN: mockPath },
    },
  );

  const logLines = readLog(logPath);
  assert.deepEqual(logLines, [
    'children 999888777 --format json',
    `create-child Release Notes 999888777 --file ${outputPath} --format storage`,
  ]);
}, 65000);

test('updates the matching child page when title lookup is ambiguous but parent-id is provided', () => {
  const tempDir = makeTempDir();
  const inputPath = makeMarkdownFile(tempDir);
  const outputPath = path.join(tempDir, 'output.html');
  const { logPath, mockPath } = makeMockConfluence(tempDir, 'parent-match');

  execFileSync(
    '/bin/bash',
    [
      scriptPath,
      '--input',
      inputPath,
      '--space',
      'TEAM',
      '--title',
      'Release Notes',
      '--parent-id',
      '999888777',
      '--output-html',
      outputPath,
    ],
    {
      cwd: repoRoot,
      encoding: 'utf8',
      timeout: BASH_TIMEOUT_MS,
      env: { ...process.env, CONFLUENCE_BIN: mockPath },
    },
  );

  const logLines = readLog(logPath);
  assert.deepEqual(logLines, [
    'children 999888777 --format json',
    `update 333444555 --file ${outputPath} --format storage`,
  ]);
}, 65000);

test('creates a top-level page when no parent id is provided', () => {
  const tempDir = makeTempDir();
  const inputPath = makeMarkdownFile(tempDir);
  const outputPath = path.join(tempDir, 'output.html');
  const { logPath, mockPath } = makeMockConfluence(tempDir, 'create');

  execFileSync(
    '/bin/bash',
    [scriptPath, '--input', inputPath, '--space', 'TEAM', '--title', 'Release Notes', '--output-html', outputPath],
    {
      cwd: repoRoot,
      encoding: 'utf8',
      timeout: BASH_TIMEOUT_MS,
      env: { ...process.env, CONFLUENCE_BIN: mockPath },
    },
  );

  const logLines = readLog(logPath);
  assert.deepEqual(logLines, [
    'find Release Notes --space TEAM',
    `create Release Notes TEAM --file ${outputPath} --format storage`,
  ]);
}, 65000);

test('fails closed on ambiguous find results', () => {
  const tempDir = makeTempDir();
  const inputPath = makeMarkdownFile(tempDir);
  const outputPath = path.join(tempDir, 'output.html');
  const { logPath, mockPath } = makeMockConfluence(tempDir, 'ambiguous');

  const result = spawnSync(
    '/bin/bash',
    [scriptPath, '--input', inputPath, '--space', 'TEAM', '--title', 'Release Notes', '--output-html', outputPath],
    {
      cwd: repoRoot,
      encoding: 'utf8',
      timeout: BASH_TIMEOUT_MS,
      env: { ...process.env, CONFLUENCE_BIN: mockPath },
    },
  );

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /ambiguous confluence title match/i);
  assert.deepEqual(readLog(logPath), ['find Release Notes --space TEAM']);
}, 65000);
