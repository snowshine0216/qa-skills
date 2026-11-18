// Pure parsing for the freeze-draft rebuild mode (owner/coordinator recovery, not the normal flow):
// <feature-dir> --rebuilt-from <file> --frozen-at <ISO-8601 UTC> --provenance <json object>.
const FLAGS = ['--rebuilt-from', '--frozen-at', '--provenance'];
const UTC_ISO = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(\.\d{1,3})?Z$/;
const RESERVED = ['kind', 'rebuiltAt'];

export const isRebuildMode = args => args.includes('--rebuilt-from');

function collect(args) {
  return args.reduce(({ flags, positional, pending }, arg) => {
    if (pending) return { flags: { ...flags, [pending]: arg }, positional, pending: null };
    if (!FLAGS.includes(arg)) {
      if (arg.startsWith('--') || positional.length) throw new Error(`unknown argument: ${arg}`);
      return { flags, positional: [arg], pending: null };
    }
    if (arg in flags) throw new Error(`${arg} given more than once`);
    return { flags, positional, pending: arg };
  }, { flags: {}, positional: [], pending: null });
}

// Strict UTC: the calendar must round-trip, so 2026-02-30 is refused rather than rolled over.
function frozenAtOf(value) {
  const match = UTC_ISO.exec(value);
  const parsed = match ? new Date(value) : null;
  if (!parsed || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 19) !== match[1]) {
    throw new Error(`--frozen-at must be an ISO-8601 UTC time like 2026-11-13T08:39:36.227Z (got ${value})`);
  }
  return value;
}

const isPlainObject = value =>
  value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype;
const isScalar = value => typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value));

function provenanceOf(value) {
  let parsed;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error('--provenance must be JSON');
  }
  const entries = isPlainObject(parsed) ? Object.entries(parsed) : [];
  if (!entries.length || !entries.every(([, v]) => isScalar(v))) {
    throw new Error('--provenance must be a non-empty JSON object of string or number values');
  }
  const reserved = entries.find(([key]) => RESERVED.includes(key));
  if (reserved) throw new Error(`--provenance must not set ${reserved[0]}; the rebuild writes it`);
  return parsed;
}

export function parseRebuildArgs(args) {
  const { flags, positional, pending } = collect(args);
  if (pending) throw new Error(`${pending} needs a value`);
  if (positional.length !== 1) throw new Error('rebuild mode needs exactly one <feature-dir>');
  const missing = FLAGS.find(flag => !(flag in flags));
  if (missing) throw new Error(`rebuild mode needs ${missing}`);
  return {
    featureDir: positional[0],
    rebuiltFrom: flags['--rebuilt-from'],
    frozenAt: frozenAtOf(flags['--frozen-at']),
    provenance: provenanceOf(flags['--provenance']),
  };
}
