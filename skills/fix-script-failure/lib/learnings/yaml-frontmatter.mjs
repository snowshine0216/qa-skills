const DELIMITER = '---';

function parseScalar(raw) {
  const s = raw.trim();
  if (s === '') return '';
  if (s.startsWith('"') && s.endsWith('"')) return s.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\');
  if (s === 'true') return true;
  if (s === 'false') return false;
  if (s === 'null') return null;
  if (/^-?\d+$/.test(s)) return parseInt(s, 10);
  if (/^-?\d+\.\d+$/.test(s)) return parseFloat(s);
  return s;
}

function parseInlineList(raw) {
  // raw is like "[a, b, c]" or "[]"
  const inside = raw.slice(1, -1).trim();
  if (inside === '') return [];
  return inside.split(',').map((item) => parseScalar(item));
}

export function parseFrontmatter(markdown) {
  const lines = markdown.split('\n');
  if (lines[0] !== DELIMITER) {
    throw new Error('parseFrontmatter: missing opening --- delimiter');
  }

  let endIdx = -1;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i] === DELIMITER) { endIdx = i; break; }
  }
  if (endIdx === -1) throw new Error('parseFrontmatter: missing closing --- delimiter');

  const data = {};
  let i = 1;
  while (i < endIdx) {
    const line = lines[i];
    const m = line.match(/^([a-zA-Z_][a-zA-Z0-9_]*):\s*(.*)$/);
    if (!m) { i++; continue; }
    const key = m[1];
    const rest = m[2];

    if (rest === '') {
      // block list: subsequent lines starting with '  - '
      const items = [];
      i++;
      while (i < endIdx && /^\s*-\s+/.test(lines[i])) {
        items.push(parseScalar(lines[i].replace(/^\s*-\s+/, '')));
        i++;
      }
      data[key] = items;
      continue;
    }

    if (rest.startsWith('[') && rest.endsWith(']')) {
      data[key] = parseInlineList(rest);
      i++;
      continue;
    }

    data[key] = parseScalar(rest);
    i++;
  }

  const body = lines.slice(endIdx + 1).join('\n');
  return { data, body };
}

function serializeScalar(v) {
  if (typeof v === 'string') {
    if (v.includes(':') || v.includes('#') || v.includes("'") || v.includes('"') || v.startsWith(' ')) {
      return `"${v.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
    }
    return v;
  }
  return String(v);
}

export function serializeFrontmatter(data, body) {
  const lines = [DELIMITER];
  for (const [key, value] of Object.entries(data)) {
    if (Array.isArray(value)) {
      if (value.length === 0) {
        lines.push(`${key}: []`);
      } else {
        lines.push(`${key}:`);
        for (const item of value) {
          lines.push(`  - ${serializeScalar(item)}`);
        }
      }
    } else {
      lines.push(`${key}: ${serializeScalar(value)}`);
    }
  }
  lines.push(DELIMITER);
  return lines.join('\n') + '\n' + body;
}
