import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = join(dirname(fileURLToPath(import.meta.url)), '../../../..');
const read = (path) => readFileSync(join(root, path), 'utf8');
const scalar = (toml, key) => toml.match(new RegExp(`^${key}\\s*=\\s*"([^"]+)"`, 'm'))?.[1];

describe('implementation planning entry points', () => {
  it('keeps one concise repository pointer to the installed readiness source of truth', () => {
    const agents = read('AGENTS.md');
    const entry = read('docs/agents/implementation-plans.md');
    expect(agents.match(/docs\/agents\/implementation-plans\.md/g)).toHaveLength(1);
    expect(agents).toMatch(/nontrivial implementation planning/i);
    expect(entry.split('\n').filter(Boolean).length).toBeLessThanOrEqual(20);
    expect(entry).toMatch(/installed `implementation-plan` skill/i);
    expect(entry).toMatch(/single source of truth/i);
    expect(entry).toMatch(/readiness (checker|gate).*(pass|passes)/is);
    expect(entry).toMatch(/cold implementer.*cross-stage contract review/is);
    expect(entry).toMatch(/independent review/is);
  });

  it('pins the implementer and forbids silent model fallback', () => {
    const role = read('.codex/agents/implementer.toml');
    expect(scalar(role, 'name')).toBe('implementer');
    expect(scalar(role, 'model')).toBe('gpt-5.6-sol');
    expect(scalar(role, 'model_reasoning_effort')).toBe('high');
    expect(role).toMatch(/model fallback is forbidden/i);
  });

  it('requires a bounded implementation packet and evidence return contract', () => {
    const role = read('.codex/agents/implementer.toml');
    for (const field of ['stageId', 'requirementIds', 'ownedPaths', 'redTests', 'greenTests', 'nonGoals']) {
      expect(role, `missing packet field ${field}`).toContain(`\`${field}\``);
    }
    for (const field of ['changed files', 'RED/GREEN evidence', 'unresolved claims']) {
      expect(role, `missing return field ${field}`).toMatch(new RegExp(field, 'i'));
    }
  });

  it('does not treat subagent completion as acceptance or a fresh root', () => {
    const role = read('.codex/agents/implementer.toml');
    expect(role).toMatch(/subagent completion is not stage acceptance/i);
    expect(role).toMatch(/does not constitute a fresh root session/i);
  });
});
