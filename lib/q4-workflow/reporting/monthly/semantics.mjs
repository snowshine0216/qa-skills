import { requireReport, validateAdoption } from '../shared/contract.mjs'
import { monthlyPeriod } from './period.mjs'
import { rowText, monthlyRows } from './rows.mjs'
import { digestValue } from '../../evidence/codec.mjs'
import { validateSelections } from '../shared/claims.mjs'
import { monthlyBoundFacts } from './facts.mjs'
import { declaredHistory, reviewAtCutoff } from './declarations.mjs'

export const MONTHLY_SECTIONS = Object.freeze(['Six-goal scorecard', 'October–December trends', 'Milestones',
  'Census and sources', 'Resources and claim gates', 'Decisions and review', 'Evidence links'])
export function validateMonthlySnapshot(snapshot) {
  const p = snapshot.projection
  requireReport(Date.parse(snapshot.preparedAt) >= Date.parse(snapshot.asOf), 'INVALID_PREPARATION_TIME')
  requireReport(digestValue(snapshot.period) === digestValue(monthlyPeriod(snapshot.period.start, snapshot.asOf)), 'INVALID_PERIOD')
  requireReport(p.monthly?.rows?.length === 6 && p.monthly.reviewTargetMinutes === null &&
    p.monthly.rows.every((row, i) => row.goalId === p.goals[i].id && row.name === p.goals[i].name &&
      row.asOf === snapshot.asOf && p.monthly.factRows[i] === rowText(row)), 'INVALID_MONTHLY_FACTS')
  requireReport(digestValue(p.monthly.rows) === digestValue(monthlyRows(p.goals, snapshot.asOf, p.inventoryReviewAtCutoff)), 'INVALID_MONTHLY_FACTS')
  requireReport(digestValue(p.inventoryReviewAtCutoff) === digestValue(reviewAtCutoff(p.bindings[0].review, snapshot.asOf)) &&
    digestValue(p.monthly.boundFacts) === digestValue(monthlyBoundFacts(p, snapshot.period, snapshot.preparedAt)), 'INVALID_MONTHLY_FACTS')
  requireReport(['October', 'November', 'December'].every(month => p.monthly.trends.some(row => row.month === month)) &&
    p.monthly.milestones?.state && p.monthly.customerComparison?.state === 'withheld', 'INVALID_MONTHLY_FACTS')
  const history = declaredHistory(p.goals, snapshot.asOf, p.inventoryReviewAtCutoff)
  requireReport(digestValue(history) === digestValue({ trends: p.monthly.trends, milestones: p.monthly.milestones }), 'INVALID_MONTHLY_FACTS')
  if (snapshot.phase === 'draft') {
    validateAdoption({ apiVersion: 'q4-workflow/v1', permitted: true, id: snapshot.reportId,
      expectedRevision: 'snapshot-validation', sourceKey: 'snapshot-validation', actor: snapshot.origin?.actor,
      adoptedAt: snapshot.adoptedAt, authored: { origin: snapshot.origin } })
    requireReport(Object.keys(snapshot.documents).length === 2 && !Object.hasOwn(snapshot.documents, 'weekly'), 'INVALID_MONTHLY_DOCUMENT_KEYS')
    validateMonthlySelections(snapshot, p)
    Object.values(snapshot.documents).forEach(document => validateMonthlyDocument(document.markdown
      .replace(/<!--[\s\S]*?-->/g, '').replace(/```[\s\S]*?```/g, ''), snapshot))
  }
}
export function validateMonthlyDocument(visible, snapshot) {
  requireReport(snapshot.projection.monthly.factRows.every(row => visible.includes(row)), 'INVALID_MONTHLY_FACTS')
  requireReport(snapshot.projection.monthly.boundFacts.every(row => visible.includes(row)), 'INVALID_MONTHLY_FACTS')
  requireReport(['October', 'November', 'December'].every(month => visible.includes(month)), 'INVALID_MONTHLY_TRENDS')
}
export function validateMonthlySelections(authored, projection) {
  requireReport(Array.isArray(authored.selectedResults) && new Set(authored.selectedResults.map(row => row.id)).size ===
    authored.selectedResults.length, 'INVALID_SELECTED_RESULT')
  validateSelections({ ...authored, selectedResults: [] }, projection)
  authored.selectedResults.forEach(row => validateSelections({ ...authored, selectedResults: [row] }, projection))
}
