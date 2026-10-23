import { readAutomationInput, selectAutomationCase } from './input.mjs';
import { approvedAutomationRows } from '../gates.mjs';
import { planError } from '../errors.mjs';
import { writeRunCells } from '../results/writeCells.mjs';

function specEdits(run, plan, updates) {
  const approved = approvedAutomationRows(run);
  return updates.flatMap(update => {
    const rows = run.automationCandidates.filter(row => row.case === update.case);
    if (rows.length !== 1) throw planError(run.filePath, `ambiguous case ${update.case}`);
    const row = rows[0];
    if (!approved.includes(row)) throw planError(run.filePath, `${update.case} approval revoked`);
    selectAutomationCase(run, plan, row);
    if (row.spec === update.spec) return [];
    if (row.spec) throw planError(run.filePath, `${update.case} already has a Spec`);
    if (!update.spec?.trim()) throw planError(run.filePath, 'Spec must be nonblank');
    return [{ row, column: 'Spec', value: update.spec }];
  });
}

export async function writeAutomationSpecs({ runDir, feature, updates }, io) {
  const { plan } = await readAutomationInput({ runDir, feature, allowCompleted: true, caseIds: updates.map(update => update.case) });
  if (new Set(updates.map(update => update.case)).size !== updates.length) {
    throw planError(runDir, 'ambiguous duplicate Spec updates');
  }
  return writeRunCells({ runDir, selectEdits: run => specEdits(run, plan, updates) }, io);
}
