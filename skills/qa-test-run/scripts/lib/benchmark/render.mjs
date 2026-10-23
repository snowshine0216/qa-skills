function cell(value) {
  return String(value).replaceAll('|', '\\|').replace(/[\r\n]+/g, ' ');
}
function linkLabel(value) {
  return String(value).replaceAll('\\', '\\\\').replaceAll('[', '\\[').replaceAll(']', '\\]')
    .replaceAll('|', '\\|').replace(/[\r\n]+/g, ' ');
}
function sourceLink(candidate) {
  const path = candidate.sourcePath.split('/').map(encodeURIComponent).join('/');
  return `[${linkLabel(`${candidate.feature}/${candidate.run} · ${candidate.id}`)}](${path}#defect-candidates)`;
}
function precision(row) {
  if (!row.denominator) return '0 / 0 (no data)';
  return `${row.numerator} / ${row.denominator} (${(100 * row.numerator / row.denominator).toFixed(1)}%)`;
}
function table(rows) {
  return ['| Group | Real + duplicate / judged (precision) | Needs info (excluded) | Held back | Awaiting verdict |',
    '| --- | --- | --- | --- | --- |',
    ...(rows.length ? rows : [{ name: 'No runs', numerator: 0, denominator: 0, needsInfo: 0, heldBack: 0, awaiting: 0 }])
      .map(row => `| ${cell(row.name)} | ${precision(row)} | ${row.needsInfo} | ${row.heldBack} | ${row.awaiting} |`)].join('\n');
}
function lastWindow(last) {
  const status = `Last 10 judged candidates: ${precision(last)}; ${last.available} available.`;
  if (last.denominator < 10 || last.numerator / last.denominator >= 0.5) return status;
  const top = last.reasons[0];
  return `**Below target: ${precision(last)}** (target ≥ 50%). Top false-alarm reason: **${top.name}** (${top.count} of ${last.denominator - last.numerator} false alarms in the last 10 judged candidates).\n\n${status}`;
}
function jiraSections(jira) {
  if (jira.note) return ['## Escapes', '', jira.note, '', '## Jira disagrees', '', jira.note];
  const escapes = jira.features.map(feature => `| ${cell(feature.feature)} | ${feature.escapes.length} | ${feature.escapes.join(', ') || 'None'} |`);
  const disagreements = jira.features.flatMap(feature => feature.disagreements.map(issue => `| ${cell(feature.feature)} | ${cell(issue.key)} | ${cell(issue.resolution)} |`));
  return ['## Escapes', '', 'Distinct defects created after the earliest recorded run of each feature, without qa-bot-found (all history through generation time).', '',
    '| Feature | Count | Jira |', '| --- | --- | --- |', ...(escapes.length ? escapes : ['| No features | 0 | None |']), '',
    '## Jira disagrees', '', 'Closed bot-found defects; human verdicts need review and are never changed automatically.', '',
    '| Feature | Jira | Resolution |', '| --- | --- | --- |', ...(disagreements.length ? disagreements : ['| None | — | — |'])];
}
export function renderBenchmark(metrics, jira) {
  return ['# QA benchmark', '', lastWindow(metrics.last), '', `Window: ${new Date(metrics.start).toISOString()} through ${new Date(metrics.end).toISOString()} (inclusive, last 30 days).`,
    'Precision = (real + duplicate) / (real + duplicate + false-alarm). Human verdicts remain the record.', '',
    '## Awaiting verdict candidates', '', 'All blank-verdict candidates from nonfuture run history, including runs older than 30 days. Grouped awaiting counts in the tables below use the last 30 days.', '',
    ...(metrics.awaitingCandidates.length
      ? metrics.awaitingCandidates.map(candidate => `- ${sourceLink(candidate)}`)
      : ['No candidates awaiting verdict.']), '',
    '## Overall', '', table([{ name: 'Overall', ...metrics.overall }]), '',
    '## Per run', '', table(metrics.runs), '', '## Per feature', '', table(metrics.features), '',
    '## Per runner / model', '', table(metrics.runners), '', '## False-alarm reasons', '', '| Reason | Count |', '| --- | --- |',
    ...(metrics.reasons.length ? metrics.reasons.map(row => `| ${row.name} | ${row.count} |`) : ['| No false alarms | 0 |']), '',
    ...jiraSections(jira), ''].join('\n');
}
