import { readFileSync, writeFileSync, renameSync, readdirSync, statSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { parseFrontmatter, serializeFrontmatter } from './yaml-frontmatter.mjs';

export function readPattern(filePath) {
  const raw = readFileSync(filePath, 'utf8');
  return parseFrontmatter(raw);
}

export function writePattern(filePath, data, body) {
  const out = serializeFrontmatter(data, body);
  mkdirSync(dirname(filePath), { recursive: true });
  const tmp = `${filePath}.tmp`;
  writeFileSync(tmp, out, 'utf8');
  renameSync(tmp, filePath);
}

export function listPatternFiles(rootDir) {
  const patternsDir = join(rootDir, 'patterns');
  if (!existsSync(patternsDir)) return [];

  const out = [];
  const stack = [patternsDir];
  while (stack.length > 0) {
    const dir = stack.pop();
    for (const entry of readdirSync(dir)) {
      const p = join(dir, entry);
      const s = statSync(p);
      if (s.isDirectory()) stack.push(p);
      else if (s.isFile() && entry.endsWith('.md')) out.push(p);
    }
  }
  return out;
}
