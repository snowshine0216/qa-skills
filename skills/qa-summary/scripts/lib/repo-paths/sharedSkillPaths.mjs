#!/usr/bin/env node
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';

const SCRIPT_LIB_DIR = dirname(fileURLToPath(import.meta.url));
// 5 levels up: repo-paths → lib → scripts → qa-summary → skills → repo-root
const REPO_ROOT = resolve(SCRIPT_LIB_DIR, '..', '..', '..', '..', '..');

// Pure: resolve a shared skill script by name from this repo's skills/ directory
export async function resolveSharedSkillScript({ skillName, scriptRelativePath }) {
  const candidate = join(REPO_ROOT, 'skills', skillName, scriptRelativePath);
  return existsSync(candidate) ? candidate : null;
}

// Preserved for backward-compat (phase5 passes skillRoot but we no longer need it)
export function resolveWorkspaceRootFromSkillRoot(_skillRoot) {
  return REPO_ROOT;
}
