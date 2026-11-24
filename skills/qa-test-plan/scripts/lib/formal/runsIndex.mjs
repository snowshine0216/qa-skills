// <feature-dir>/formal/runs.jsonl: one formal-tlc-run-pointer/v1 per line, appended by run-feature.sh. Pure.
// A bad line is reported by number and left out, never guessed.
import { validateTlcRunPointer } from './tlcRunRecord.mjs';

function readLine(text, line) {
  try {
    const pointer = JSON.parse(text);
    const problems = validateTlcRunPointer(pointer ?? {});
    return problems.length ? { problem: `formal/runs.jsonl line ${line}: ${problems[0]}` } : { run: pointer };
  } catch {
    return { problem: `formal/runs.jsonl line ${line} is not JSON` };
  }
}

export function parseRunsIndex(text) {
  if (text === null || text === undefined) return { runs: [], problems: [] };
  const read = text.split('\n').map((line, k) => ({ line, n: k + 1 })).filter(({ line }) => line.trim())
    .map(({ line, n }) => readLine(line, n));
  return { runs: read.flatMap(r => (r.run ? [r.run] : [])), problems: read.flatMap(r => (r.problem ? [r.problem] : [])) };
}
