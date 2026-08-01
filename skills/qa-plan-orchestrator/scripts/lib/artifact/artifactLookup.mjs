import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileExists, readJson } from '../../../../../lib/json-io.mjs';
import { detectArtifactMetadata } from './artifactMetadataRules.mjs';

const PHASE_COLUMNS = ['Phase 4a', 'Phase 4b', 'Phase 5a', 'Phase 5b', 'Phase 6'];

export async function writeArtifactLookup(featureId, runDir) {
  const contextDir = join(runDir, 'context');
  const lookupPath = join(contextDir, `artifact_lookup_${featureId}.md`);
  const existing = await readExistingLookup(lookupPath);
  const task = await readJson(join(runDir, 'task.json'), {});
  const rows = await buildRows(runDir, contextDir, featureId, existing, task);
  if (rows.length === 0) {
    throw new Error('Artifact lookup requires at least one context artifact.');
  }
  const missingRequiredArtifacts = collectMissingRequiredArtifacts(rows, task);
  if (missingRequiredArtifacts.length > 0) {
    throw new Error(`Artifact lookup is missing required request artifacts: ${missingRequiredArtifacts.join(', ')}`);
  }

  await writeFile(lookupPath, renderLookup(featureId, rows), 'utf8');
  return lookupPath;
}

async function materialArtifactPaths(runDir, contextDir, featureId) {
  const context = (await walkFiles(contextDir, 'context'))
    .filter((name) => !name.startsWith(`context/artifact_lookup_${featureId}`))
    .filter((name) => !name.startsWith(`context/runtime_setup_${featureId}`));
  const drafts = (await safeReadDir(join(runDir, 'drafts')))
    .filter((name) => /^qa_plan_phase\w+_r\d+(?:_reconciled)?\.md$/.test(name))
    .map((name) => `drafts/${name}`);
  const root = (await safeReadDir(runDir)).filter((name) => (
    /^coverage_preservation_audit_phase\w+_r\d+\.json$/.test(name)
    || /^phase1_.+_output\.md$/.test(name)
  ));
  return [...context, ...drafts, ...root].sort();
}

async function walkFiles(dir, prefix) {
  try {
    const entries = await readdir(dir, { withFileTypes: true });
    const nested = await Promise.all(entries.map((entry) => {
      const relative = `${prefix}/${entry.name}`;
      return entry.isDirectory() ? walkFiles(join(dir, entry.name), relative) : [relative];
    }));
    return nested.flat();
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

async function buildRows(runDir, contextDir, featureId, existing, task) {
  const filenames = await materialArtifactPaths(runDir, contextDir, featureId);

  return filenames.map((filename, index) => {
    const filePath = filename;
    const preserved = existing.get(filePath) || {};
    const metadata = detectArtifactMetadata(filename, task);
    return {
      index: index + 1,
      artifactKey: preserved.artifactKey || metadata.artifactKey,
      filePath,
      artifactKind: metadata.artifactKind,
      sourceFamily: metadata.sourceFamily,
      policyTag: metadata.policyTag,
      sourcePhase: metadata.sourcePhase,
      phaseRequiredBy: metadata.phaseRequiredBy,
      requirementIds: metadata.requirementIds,
      satisfiesUserRequest: metadata.satisfiesUserRequest,
      phase4a: preserved.phase4a || '❌',
      phase4b: preserved.phase4b || '❌',
      phase5a: preserved.phase5a || preserved.phase5 || '❌',
      phase5b: preserved.phase5b || '❌',
      phase6: preserved.phase6 || '❌',
    };
  });
}

function renderLookup(featureId, rows) {
  const tableRows = rows.map((row) => {
    return `| ${row.index} | \`${row.artifactKey}\` | \`${row.filePath}\` | ${row.artifactKind} | ${row.sourceFamily} | ${row.policyTag} | ${row.sourcePhase} | ${row.phaseRequiredBy} | \`${row.requirementIds}\` | ${row.satisfiesUserRequest} | ${row.phase4a} | ${row.phase4b} | ${row.phase5a} | ${row.phase5b} | ${row.phase6} |`;
  }).join('\n');

  return `# Artifact Lookup — ${featureId}

| # | Artifact Key | File Path | Artifact Kind | Source Family | Policy Tag | Source Phase | Phase Required By | Requirement IDs | Satisfies User Request | Phase 4a | Phase 4b | Phase 5a | Phase 5b | Phase 6 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
${tableRows}
`;
}

async function readExistingLookup(lookupPath) {
  const map = new Map();
  if (!(await fileExists(lookupPath))) return map;
  const content = await readFile(lookupPath, 'utf8');
  const lines = content.split('\n').filter((line) => /^\|\s*\d+\s*\|/.test(line));
  for (const line of lines) {
    const cells = line.split('|').slice(1, -1).map((cell) => cell.trim());
    const isExtendedLookup = cells.length >= 15;
    const isSplitPhaseLookup = cells.length >= 9;
    const filePath = isExtendedLookup ? stripCode(cells[2]) : stripCode(cells[2]);
    map.set(filePath, {
      artifactKey: stripCode(cells[1]),
      phase4a: isExtendedLookup ? cells[10] : cells[4],
      phase4b: isExtendedLookup ? cells[11] : cells[5],
      phase5a: isExtendedLookup ? cells[12] : cells[6],
      phase5b: isExtendedLookup ? (cells[13] || '❌') : isSplitPhaseLookup ? (cells[7] || '❌') : '❌',
      phase5: isExtendedLookup ? cells[12] : cells[6],
      phase6: isExtendedLookup ? (cells[14] || '❌') : isSplitPhaseLookup ? (cells[8] || '❌') : (cells[7] || '❌'),
    });
  }
  return map;
}

function stripCode(value) {
  return String(value || '').replace(/^`|`$/g, '');
}

async function safeReadDir(dir) {
  try {
    return await readdir(dir);
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

function collectMissingRequiredArtifacts(rows, task = {}) {
  const rowPaths = new Set(rows.map((row) => row.filePath));
  const requirements = Array.isArray(task.request_requirements) ? task.request_requirements : [];
  const excludedPrefixes = ['context/runtime_setup_'];
  const requiredPhases = new Set(['phase0', 'phase1', 'phase2']);
  return requirements
    .filter((requirement) => requiredPhases.has(String(requirement.required_phase || '').trim().toLowerCase()))
    .flatMap((requirement) => {
      const artifacts = Array.isArray(requirement.required_artifacts) ? requirement.required_artifacts : [];
      return artifacts
        .map((artifactPath) => String(artifactPath || '').trim())
        .filter(Boolean)
        .filter((artifactPath) => !excludedPrefixes.some((prefix) => artifactPath.startsWith(prefix)));
    })
    .filter((artifactPath) => !rowPaths.has(String(artifactPath || '').trim()));
}
