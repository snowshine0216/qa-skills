// Loop A (ADR 0061 decision 4): the owner's triage of a run's classes, and the known signatures it adds. Pure.
// real → a product-wide known defect (known/any.json); noise and tool → the environment's list; lead → nothing yet.
export const VERDICTS = Object.freeze(['real', 'noise', 'tool', 'lead']);

export function parseVerdict(text) {
  const at = String(text).lastIndexOf('=');
  const [classId, verdict] = at < 0 ? [text, ''] : [text.slice(0, at), text.slice(at + 1)];
  return VERDICTS.includes(verdict) && classId ? { classId, verdict } : { error: `verdict must be real, noise, tool or lead: ${text}` };
}

// scripted: { classId: 'new' | 'found' } (did the scripted run find it?); ref: { classId: 'BCIN-…' }.
export function triageEntries(record, verdicts, { scripted = {}, ref = {} } = {}) {
  return verdicts.map(({ classId, verdict }) => {
    const cls = record.classes.find(c => c.id === classId);
    if (!cls) throw new Error(`no class ${classId} in run ${record.runId}`);
    return { classId, property: cls.property, item: cls.item, verdict, scripted: scripted[classId] ?? null, ref: ref[classId] ?? null };
  });
}

const escape = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const KIND = { real: 'defect', noise: 'noise', tool: 'tool' };

export function signatureFor(entry, { runId, date }) {
  if (!KIND[entry.verdict]) return null;
  const signature = { id: `owner-${entry.verdict}-${entry.classId.replace(/[^A-Za-z0-9_]+/g, '-')}`, property: entry.property,
    match: `^${escape(entry.item)}$`, kind: KIND[entry.verdict], ref: entry.ref, note: `owner triage ${date}, run ${runId}` };
  return { scope: entry.verdict === 'real' ? 'any' : 'env', signature };
}

export const mergeSignatures = (list, additions) => additions.reduce((acc, s) => (acc.some(x => x.id === s.id) ? acc : [...acc, s]), list);
