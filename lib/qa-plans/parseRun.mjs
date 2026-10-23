import { runSections, requiredSection } from './results/sections.mjs';
import { parseRunHeader, parseRunState } from './results/header.mjs';
import { namedRows } from './results/tables.mjs';
import { validateRun } from './results/validation.mjs';
import { planError } from './errors.mjs';

export function parseRun({ text, filePath }) {
  const normalized = text.replace(/\r\n?/g, '\n');
  const { header, sections } = runSections(normalized, filePath);
  const table = (name, columns, keys, optional) => namedRows(requiredSection(sections, name, filePath), name, columns, keys, filePath, optional);
  const summary = table('Summary', ['', 'Pass', 'Fail', 'Blocked', 'Not run', 'Total'], ['priority', 'pass', 'fail', 'blocked', 'notRun', 'total'])
    .map(row => ({ ...row, ...Object.fromEntries(['pass', 'fail', 'blocked', 'notRun', 'total'].map(key => [key, Number(row[key])])) }));
  const exitCriteria = /^Exit criteria:\s*(.+)$/m.exec(sections.Summary.lines.join('\n'))?.[1];
  if (!exitCriteria) throw planError(filePath, 'missing Exit criteria');
  return validateRun({ filePath, header: parseRunHeader(header, filePath), runState: parseRunState(header, filePath), summary, exitCriteria,
    results: table('Results', ['Case', 'P', 'Category / Subcategory', 'Result', 'Finding'], ['case', 'priority', 'category', 'result', 'finding']),
    findings: table('Findings', ['Finding', 'Kind', 'Cases', 'State', 'Next action'], ['finding', 'kind', 'cases', 'state', 'nextAction', 'verdict'], ['Verdict']),
    testObjects: table('Test objects', ['Object', 'Plan status', 'What happened', 'Verified', 'In inventory'], ['object', 'planStatus', 'whatHappened', 'verified', 'inInventory']),
    defectCandidates: table('Defect candidates', ['ID', 'Finding', 'Severity', 'Verdict', 'Reason', 'Jira'], ['id', 'finding', 'severity', 'verdict', 'reason', 'jira']),
    automationCandidates: table('Automation candidates', ['Case', 'P', 'Title', 'Approve', 'Spec'], ['case', 'priority', 'title', 'approve', 'spec']),
    notes: requiredSection(sections, 'Notes for next time', filePath).lines.join('\n').trim(),
  });
}
