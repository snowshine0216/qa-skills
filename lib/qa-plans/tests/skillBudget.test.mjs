import { readFile, realpath } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const skill = resolve(root, 'skills/qa-test-plan');

describe('qa-test-plan skill budget', () => {
  it('is discoverable through the repository skill link and has required metadata', async () => {
    expect(await realpath(resolve(root, '.agents/skills/qa-test-plan'))).toBe(skill);
    const text = await readFile(resolve(skill, 'SKILL.md'), 'utf8');
    const frontmatter = text.match(/^---\n([\s\S]*?)\n---/m)?.[1] ?? '';
    expect(frontmatter).toMatch(/^name: qa-test-plan$/m);
    expect(frontmatter).toMatch(/^description: .+$/m);
    expect(frontmatter).toMatch(/^version: 0\.1\.0$/m);
    expect(frontmatter).toMatch(/^command: .+$/m);
    expect(frontmatter).toMatch(/^disable-model-invocation: true$/m);
    expect(text.trim().split('\n').length).toBeLessThanOrEqual(150);
    const supportFiles = [...text.matchAll(/\]\(((?:templates|references)\/[^)]+)\)/g)].map(([, path]) => path);
    expect(new Set(supportFiles).size).toBe(3);
  });

  it('keeps the plan template free of pipeline machinery vocabulary', async () => {
    const template = await readFile(resolve(skill, 'templates/skeleton.md'), 'utf8');
    expect(template).not.toMatch(/evidence[- ]IDs?|sidecars?|manifests?|hash(?:es)?/i);
  });
});
