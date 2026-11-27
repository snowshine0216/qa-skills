// scripts/run/deps.mjs liveDeps().bombadil through the real local.bombadil, with a stand-in bombadil on PATH (a real
// env var and temp dirs; no browser, no network). X9 attempt 2: Bombadil runs with cwd = the spec run copy, and the
// relative --output-path flow.mjs builds pointed inside it, so run.bin was never written and the trace read failed.
import { afterEach, describe, expect, it } from 'vitest';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { liveDeps } from '../run/deps.mjs';
import { bombadilArgs } from '../lib/runSetup.mjs';

const PATH0 = process.env.PATH;
afterEach(() => { process.env.PATH = PATH0; });

// Writes an empty file at its --output-path, resolved from its own working directory, as Bombadil does.
const FAKE = `#!/usr/bin/env bash
while [ $# -gt 0 ]; do [ "$1" = --output-path ] && out="$2"; shift; done
mkdir -p "$(dirname "$out")" && : > "$out" || { echo "failed to create $out"; exit 1; }
`;

describe('liveDeps().bombadil', () => {
  it('writes run.bin under the run folder in the primary checkout, not inside the spec run copy', async () => {
    const root = mkdtempSync(join(tmpdir(), 'xpl-bombadil-'));
    const bin = join(root, 'bin');
    mkdirSync(bin);
    writeFileSync(join(bin, 'bombadil'), FAKE);
    chmodSync(join(bin, 'bombadil'), 0o755);
    process.env.PATH = `${bin}:${PATH0}`;
    const exploreDir = 'output/qa-test-explore/K/20261127-071230';
    const spec = join(root, exploreDir, 'run-1/spec');
    mkdirSync(spec, { recursive: true });
    const deps = await liveDeps({ env: { U: 'u', P: '' }, envFile: join(root, '.env'), vars: { user: 'U', pass: 'P', libraryUrl: 'L', gatePrefix: 'G' },
      lib: 'https://h/MicroStrategyLibrary', mainRoot: root, ctx: { exploreDir, runId: '20261127-071230' }, plan: { projectId: 'B'.repeat(32) },
      bypassReason: null, stopFile: join(root, 'STOP') });
    const outDir = `${exploreDir}/run-1`;
    const args = bombadilArgs({ port: 1, minutes: 1, allow: 'https://h/', output: `${outDir}/run.bin`, start: 'https://h/s' });
    const { exit } = await deps.bombadil({ args, cwd: spec, outDir, minutes: 1 });
    expect(readFileSync(join(root, outDir, 'run.log'), 'utf8')).toBe('');
    expect(exit).toBe(0);
    expect(existsSync(join(root, outDir, 'run.bin'))).toBe(true);
  });
});
