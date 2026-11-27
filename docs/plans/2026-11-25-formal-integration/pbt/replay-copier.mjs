// The --fresh-copy side of replay-window.mjs (qa-test-explore X5b): one REST session of the replay account for the
// whole batch; each next() copies the source into the run folder as <prefix>_<n>. Its login window is recorded like
// every replay session's (reduce-sessions.jsonl), so qa-test-explore's connection sweep also closes this connection.
// login, copy, clock and record are passed in (tests use stand-ins).
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';

export async function freshCopier({ prefix, login, copy, clock = Date.now, record = () => {} }) {
  const start = clock();
  let session;
  try {
    session = await login();
  } finally {
    record({ phase: 'copier', login: { start, end: clock() } });
  }
  let n = 0;
  return {
    next: async () => (await copy({ session, name: `${prefix}_${(n += 1)}` })).id,
    close: () => session.logout(),
  };
}

export const appendSessionLine = (out, line) => appendFileSync(join(out, 'reduce-sessions.jsonl'), `${JSON.stringify(line)}\n`);
