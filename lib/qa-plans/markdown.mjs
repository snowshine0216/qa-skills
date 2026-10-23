function blank(text) {
  return text.replace(/[^\n]/g, ' ');
}

// Keep offsets/newlines intact so parsing can slice the original raw blocks.
export function maskMarkdown(text) {
  const uncommented = text.replace(/<!--[\s\S]*?(?:-->|$)/g, blank);
  const state = uncommented.split('\n').reduce(({ fence, lines }, line) => {
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      const closes = marker && marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim();
      return { fence: closes ? null : fence, lines: [...lines, blank(line)] };
    }
    if (marker) return { fence: marker[1], lines: [...lines, blank(line)] };
    return { fence: null, lines: [...lines, line] };
  }, { fence: null, lines: [] });
  return state.lines.join('\n');
}

export function sections(text, level) {
  const pattern = new RegExp(`^${'#'.repeat(level)} (.+)$`, 'gm');
  const headings = [...maskMarkdown(text).matchAll(pattern)];
  return headings.map((heading, index) => ({
    name: heading[1].trim(),
    text: text.slice(heading.index + heading[0].length, headings[index + 1]?.index).trim(),
  }));
}

export function preamble(text, level) {
  const match = new RegExp(`^${'#'.repeat(level)} `, 'm').exec(maskMarkdown(text));
  return match ? text.slice(0, match.index).trim() : text.trim();
}

export function isCaseStart(line) {
  return /^ {0,3}(?:[-*+]\s+|##### )TC-/.test(line);
}

export function categoryIndex(text) {
  const beforeSubcategories = preamble(text, 4);
  const lines = maskMarkdown(beforeSubcategories).split('\n');
  const start = lines.findIndex(isCaseStart);
  return start < 0 ? beforeSubcategories : beforeSubcategories.split('\n').slice(0, start).join('\n');
}

export function section(text, name) {
  return sections(text, 2).find(item => item.name === name)?.text;
}
