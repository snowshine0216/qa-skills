#!/usr/bin/env node
// X9 operator script: count the hits of the named .env secrets (plain, JSON-escaped, URL-encoded) under a folder.
// Prints the count and the variable names only. Usage: node scan.mjs <dir> <ENV_VAR>...
import { join } from 'node:path';
import { resolveMainRepoRoot } from '../../../../lib/run-trace/paths.mjs';
import { passwordHits } from '../../../../skills/qa-test-explore/scripts/run/local.mjs';
import { readEnvFile } from '../../../../skills/qa-test-explore/scripts/rest/session.mjs';

const env = readEnvFile(process.env.ENV_FILE || join(resolveMainRepoRoot({ env: process.env }), '.env'));
const [dir, ...vars] = process.argv.slice(2);
if (!dir || vars.length === 0) { console.error('usage: node scan.mjs <dir> <ENV_VAR>...'); process.exit(2); }
const secrets = vars.map(v => env[v] ?? '');
console.log(JSON.stringify({ dir, hits: passwordHits(dir, secrets), scanned: vars.filter((_, i) => secrets[i] !== ''), empty: vars.filter((_, i) => secrets[i] === '') }));
