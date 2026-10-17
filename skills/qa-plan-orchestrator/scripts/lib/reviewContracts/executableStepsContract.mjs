import { projectedExecutableWordingView } from './projectedExecutableQuality.mjs'
// Scenario-structure contract: validates that a draft's XMindMark bullet
// hierarchy and its action/expected-result leaves are executable — no legacy
// Setup:/Action:/Expected: labels, no banned vague phrasing, no
// implementation-heavy wording, and a well-formed nested hierarchy. Extracted
// from qaPlanValidators.mjs (Batch 3B) — validateExecutableSteps' per-line
// wording-lint loop is split into collectImplementationHeavyWordingFailures
// to keep the main function under the 50-line limit.

import { normalizeContent } from '../qaPlanGrammar/qaPlanSectionGrammar.mjs';
import { bulletLines, bulletIndent } from '../qaPlanGrammar/qaPlanBulletGrammar.mjs';
import { includesAny } from '../qaPlanGrammar/qaPlanTextMatching.mjs';
import {
  BANNED_VAGUE_PHRASES,
  GENERIC_EXPECTED_RESULT_PHRASES,
  IMPLEMENTATION_TOKENS,
  PINNED_METADATA_GRAMMAR_RE,
} from './executableStepsWordingLists.mjs';
import {
  hasCamelCaseImplementationToken,
  isImplementationTokenSheltered,
  hasAllCapsAcronymToken,
} from './executableStepsWordingLint.mjs';
import { validateScenarioActionQuality } from './scenarioActionQuality.mjs';

function collectImplementationHeavyWordingFailures(content, designVocab) {
  const failures = [];
  for (const line of bulletLines(content)) {
    if (bulletIndent(line) < 8) continue;
    if (PINNED_METADATA_GRAMMAR_RE.test(line)) continue;   // pinned grammar, not prose — see item 005 comment above
    const lower = line.toLowerCase();
    const matchedToken = IMPLEMENTATION_TOKENS.find((token) => lower.includes(token));
    const implementationTokenFlagged = matchedToken
      && !isImplementationTokenSheltered(line, matchedToken, designVocab);
    if (
      implementationTokenFlagged
      || hasCamelCaseImplementationToken(line, { designVocab })
      || hasAllCapsAcronymToken(line, { designVocab })
    ) {
      failures.push(`Implementation-heavy wording found in action step: ${line}`);
    }
  }
  return failures;
}

export function validateExecutableSteps(content, options = {}) {
  const { designVocab = null, scenarioActionQuality = true } = options;
  const wording = projectedExecutableWordingView(content, options.strictSpineProof);
  const failures = [...wording.failures];
  if (/^\s*[-*]\s+Setup:/im.test(content)) {
    failures.push('Setup sections are not allowed in script-driven XMindMark plans.');
  }
  if (/^\s*[-*]\s+(Action:|Expected:)/im.test(content)) {
    failures.push('Legacy Action:/Expected: labels are not allowed in script-driven XMindMark plans.');
  }

  const banned = includesAny(wording.content, BANNED_VAGUE_PHRASES);
  for (const phrase of banned) {
    failures.push(`Banned vague phrase found: ${phrase}`);
  }

  failures.push(...collectImplementationHeavyWordingFailures(wording.content, designVocab));

  const bullets = bulletLines(content);
  if (bullets.length === 0) {
    failures.push('Plan must contain bullet-based XMindMark steps.');
  }

  const actionSteps = bullets.filter((line) => bulletIndent(line) >= 12);
  const expectedOutcomes = bullets.filter((line) => bulletIndent(line) >= 16);
  if (actionSteps.length === 0) {
    failures.push('Plan must include nested atomic action steps.');
  }
  if (expectedOutcomes.length === 0) {
    failures.push('Plan must include observable expected outcomes as nested bullet leaves.');
  }

  const genericExpecteds = bulletLines(wording.content).filter((line) => bulletIndent(line) >= 16).filter((line) => {
    return GENERIC_EXPECTED_RESULT_PHRASES.some((phrase) => line.toLowerCase().includes(phrase));
  });
  if (genericExpecteds.length > 0) {
    failures.push(`Generic expected-result wording found: ${genericExpecteds[0].trim()}`);
  }

  if (scenarioActionQuality) {
    failures.push(...validateScenarioActionQuality(content, { strictSpineProof: options.strictSpineProof }).failures);
  }

  return { ok: failures.length === 0, failures, warnings: [] };
}

// Validates that every identifier in the per-feature design vocabulary (extracted
// from design_contracts_<feature-id>.md by lib/designVocabulary.mjs) appears
// verbatim somewhere in the draft. This is the mechanical enforcement of the
// INTERNAL_MODEL_PARITY lens — see references/coverage-completeness-lenses.md.
//
// Each missing token is reported as a warning rather than a hard failure so the
// existing rubric flow stays intact, but the Phase 5a reviewer rubric requires
// zero warnings before marking the lens "pass" (see references/review-rubric-phase5a.md).
//
// When designVocab is null / empty the check is a no-op — features without
// design_contracts (older runs, simple UI tweaks) are unaffected.
export function validateInternalStateInvariants(content, options = {}) {
  const { designVocab = null } = options;
  if (!designVocab || designVocab.size === 0) {
    return { ok: true, failures: [], warnings: [] };
  }
  const text = normalizeContent(content);
  const missing = [];
  for (const token of designVocab) {
    if (!text.includes(token)) {
      missing.push(token);
    }
  }
  if (missing.length === 0) {
    return { ok: true, failures: [], warnings: [] };
  }
  const sample = missing.slice(0, 12).join(', ');
  const more = missing.length > 12 ? ` (+${missing.length - 12} more)` : '';
  return {
    ok: true,
    failures: [],
    warnings: [
      `Internal-state invariants missing from draft (${missing.length}/${designVocab.size}): ${sample}${more}. Each token is a design_contracts identifier the draft must assert verbatim — see references/coverage-completeness-lenses.md INTERNAL_MODEL_PARITY.`,
    ],
    missingTokens: missing,
  };
}

export function validateXMindMarkHierarchy(content) {
  const failures = [];
  const lines = normalizeContent(content)
    .split('\n')
    .map((line) => line.replace(/\s+$/g, ''))
    .filter((line) => line.trim() !== '' && !line.trim().startsWith('<!---'));

  const firstLine = lines[0] || '';
  if (!firstLine || /^\s*[-*]/.test(firstLine)) {
    failures.push('XMindMark plan must start with a central topic line.');
  }

  const bullets = bulletLines(content);
  const topLevelBullets = bullets.filter((line) => bulletIndent(line) === 0);
  const nestedBullets = bullets.filter((line) => bulletIndent(line) > 0);

  if (topLevelBullets.length < 2) {
    failures.push('XMindMark hierarchy must contain at least two top-level category nodes.');
  }
  if (nestedBullets.length === 0) {
    failures.push('XMindMark hierarchy must contain nested child nodes.');
  }

  return { ok: failures.length === 0, failures, warnings: [] };
}

export function validateNoDraftUsageSection(content) {
  return /^##\s+Usage\s*$/m.test(String(content || ''))
    ? { ok: false, failures: ['Draft markdown must not contain ## Usage; usage belongs in the phase output summary.'], warnings: [] }
    : { ok: true, failures: [], warnings: [] }
}
