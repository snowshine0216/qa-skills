// Arguments and summary for check-trace.mjs and trace-from-counterexample.mjs. Pure.
export const CHECK_USAGE = 'Usage: node skills/qa-test-plan/scripts/check-trace.mjs <feature-dir> <observed.jsonl> '
  + '[--const NAME=VALUE]... [--no-bisect]';
export const WITNESS_USAGE = 'Usage: node skills/qa-test-plan/scripts/trace-from-counterexample.mjs <feature-dir> '
  + '<RULE> <out.jsonl> [--const NAME=VALUE]...';

const IDENT = /^[A-Za-z][A-Za-z0-9_]*$/;

// Positional arguments and --const values; flags lists the bare flags allowed. Throws usage on anything else.
function splitArgs(args, usage, flags = []) {
  const step = ({ positional, consts, seen }, index) => {
    const arg = args[index];
    if (arg === undefined) return { positional, consts, seen };
    if (arg === '--const') {
      if (args[index + 1] === undefined) throw new Error(usage);
      return step({ positional, consts: [...consts, args[index + 1]], seen }, index + 2);
    }
    if (flags.includes(arg)) return step({ positional, consts, seen: [...seen, arg] }, index + 1);
    if (arg.startsWith('--')) throw new Error(usage);
    return step({ positional: [...positional, arg], consts, seen }, index + 1);
  };
  return step({ positional: [], consts: [], seen: [] }, 0);
}

export function parseCheckArgs(args) {
  const { positional, consts, seen } = splitArgs(args, CHECK_USAGE, ['--no-bisect']);
  if (positional.length !== 2) throw new Error(CHECK_USAGE);
  const [featureDir, observed] = positional;
  return { featureDir, observed, consts, bisect: !seen.includes('--no-bisect') };
}

export function parseWitnessArgs(args) {
  const { positional, consts } = splitArgs(args, WITNESS_USAGE);
  if (positional.length !== 3 || !IDENT.test(positional[1])) throw new Error(WITNESS_USAGE);
  const [featureDir, invariant, output] = positional;
  return { featureDir, invariant, output, consts };
}

// The one-line result check-trace.mjs prints. acceptedPrefix: the bisected longest accepted prefix of a rejected
// trace (null when bisection was off); tlcDepth: the full run's search depth, which should agree with it.
export function checkSummary({ steps, full, acceptedPrefix, wallMs, runs }) {
  const accepted = full.verdict === 'accepted';
  return { accepted, steps, acceptedPrefix: accepted ? steps : acceptedPrefix, tlcDepth: full.depth, wallMs, runs };
}
