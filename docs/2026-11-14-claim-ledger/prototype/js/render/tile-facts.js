// Pure: one extra context line per headline tile, from the filtered ledger.
import { localVsGreen, riskyFlags } from '../model/panels.js';

const misclassSplit = (tcs) => {
  const by = (source) => tcs.filter((t) => t.misclass === source).length;
  return `${by('flip')} hand flips · ${by('fixBounce')} Fix Bot bounces · ${by('lateDefect')} late defects`;
};

const FACTS = {
  'triage-precision': (f) => `${f.tcs.filter((t) => t.triage === 'Possible prod' && t.hand === 'Fallback').length} “Possible prod” TCs ended in fallback`,
  misclassified: (f) => misclassSplit(f.tcs),
  fallback: (f) => `${f.tcs.length} failed TCs handled`,
  'fix-success': (f) => {
    const { implemented, localGreen } = localVsGreen(f.tcs);
    return `Bot claimed local 3/3 on ${localGreen} of ${implemented} implemented`;
  },
  unauthorized: (f) => `${riskyFlags(f.tcs).flags.reduce((s, x) => s + x.approved, 0)} risky changes were approved`,
  'verify-precision': (f) => `${f.lanes.verify.filter((v) => v.legacy).length} legacy ai-fix-confirmation counted as pass`,
};

export const tileFacts = (metricId, filtered) => (FACTS[metricId] ? FACTS[metricId](filtered) : '');
