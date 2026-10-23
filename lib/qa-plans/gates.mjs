import { plainCell } from './tableCells.mjs';

export function isPlanApproved(plan) {
  return plan?.status === 'approved';
}

function pending(row, key, actionableOnly) {
  return !actionableOnly || !row[key]?.trim();
}

export function realDefectRows(run, { actionableOnly = false } = {}) {
  return (run?.defectCandidates ?? []).filter(row => row.verdict === 'real' && pending(row, 'jira', actionableOnly));
}

export function approvedAutomationRows(run, { actionableOnly = false } = {}) {
  return (run?.automationCandidates ?? []).filter(row =>
    ['yes', 'approved', '[x]'].includes(plainCell(row.approve ?? '').toLowerCase()) && pending(row, 'spec', actionableOnly));
}
