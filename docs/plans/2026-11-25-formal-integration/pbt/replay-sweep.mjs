// Round 5: between replay sessions, close the lane account's open connections (infra/close-lane-sessions.mjs, the
// same admin-monitor call every batch ends with) and pause, so connections the per-session logout leaves behind do
// not pile up until the host refuses editor loads (62 after 33 sessions in the BCIN-10868 round-5 batch). The pause
// follows the round-1 note that a login right after a forced logout can stall. The script prints counts only;
// credentials stay in ENV_FILE. A failed sweep is reported, never thrown: the session that follows decides.
import { execFile } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const CLOSE_LANE = join(dirname(fileURLToPath(import.meta.url)), '../infra/close-lane-sessions.mjs');
export const SWEEP_PAUSE_MS = 60000;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

export async function sweepLane() {
  const result = await promisify(execFile)(process.execPath, [CLOSE_LANE], { env: process.env, timeout: 120000 })
    .then(({ stdout }) => stdout.trim().split('\n').pop(), e => `sweep failed: ${String(e.message || e).split('\n')[0]}`);
  await sleep(SWEEP_PAUSE_MS);
  return result;
}
