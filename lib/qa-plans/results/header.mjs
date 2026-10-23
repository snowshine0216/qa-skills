import { plainCell } from '../tableCells.mjs';
import { planError } from '../errors.mjs';

export function parseRunHeader(text, filePath) {
  const formatted = plainCell(text);
  const plan = /^Plan:\s*\[([^\]]+)\]\(([^)]+)\)\s*\(Status at run:\s*([^)]*)\)/m.exec(formatted);
  if (!plan) throw planError(filePath, 'missing Plan link or Status at run');
  if (!['skeleton', 'skeleton-approved', 'detailed', 'approved'].includes(plan[3].trim())) {
    throw planError(filePath, `unknown Status at run: ${plan[3]}`);
  }
  const fields = formatted.split(/\n|\s+·\s+/).map(line => /^(Run|Env|Build|Project|Browser|User|Runner|Model|Tester):\s*(.+)$/.exec(line)).filter(Boolean);
  for (const key of ['Run', 'Env', 'Build', 'Project', 'Browser', 'User', 'Runner', 'Tester']) {
    if (!fields.some(field => field[1] === key)) throw planError(filePath, `missing ${key} header`);
  }
  return { plan: { label: plan[1], target: plan[2], statusAtRun: plainCell(plan[3]) },
    ...Object.fromEntries(fields.map(([, key, value]) => [key === 'Run' ? 'timestamp' : key.toLowerCase(), plainCell(value)])) };
}

export function parseRunState(text, filePath) {
  const stateLine = text.split('\n').find(line => /^Run state:/.test(plainCell(line)));
  const raw = stateLine?.replace(/^(?:\*\*)?Run state:(?:\*\*)?\s*/, '').trim();
  if (!raw) throw planError(filePath, 'missing Run state');
  const value = plainCell(raw);
  const running = /^running\s*\((TC-[\w-]+)\)(.*)$/.exec(value);
  if (running) return { status: 'running', currentCase: running[1], detail: running[2].trim(), raw };
  const paused = /^paused:\s*(.+)$/.exec(value);
  if (paused) return { status: 'paused', reason: paused[1].trim(), raw };
  const finished = /^finished(?:\s+(.*))?$/.exec(value);
  if (finished) return { status: 'finished', detail: finished[1]?.trim() ?? '', raw };
  throw planError(filePath, `unknown Run state: ${value}`);
}
