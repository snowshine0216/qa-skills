import { describe, expect, it } from 'vitest';
import { BACKLOG_KINDS, parseBacklog } from '../../lib/registry/parseBacklog.mjs';

const HEADER = '| ID | Opened | Kind | Item | Source | Status |\n|---|---|---|---|---|---|\n';
const table = (...rows) => `# Backlog\n\nIntro.\n\n${HEADER}${rows.join('\n')}\n\nAfter the table.\n`;

describe('parseBacklog', () => {
  it('reads the rows of the backlog table', () => {
    const { rows, problems } = parseBacklog(table(
      '| BG-1 | 2026-11-24 | open-constant | `CarriedIsUnsaved` \\| unsettled | [probes.md](probes.md) | open |',
      '| BG-2 | 2026-11-24 | base-gap | Template objects | b4 | closed: #1250 2026-11-24 |',
    ));
    expect(problems).toEqual([]);
    expect(rows).toEqual([
      { id: 'BG-1', opened: '2026-11-24', kind: 'open-constant', item: '`CarriedIsUnsaved` | unsettled', source: '[probes.md](probes.md)', status: 'open' },
      { id: 'BG-2', opened: '2026-11-24', kind: 'base-gap', item: 'Template objects', source: 'b4', status: 'closed: #1250 2026-11-24' },
    ]);
  });

  it('names the five kinds', () => {
    expect(BACKLOG_KINDS).toEqual(['base-gap', 'unreachable-escape', 'probe-drift', 'open-constant', 'open-question']);
  });

  it('reports a missing table', () => {
    expect(parseBacklog('# Backlog\n').problems).toEqual(['backlog: no | ID | Opened | Kind | Item | Source | Status | table']);
  });

  it('reports a duplicate id, a bad id, a bad date, a bad kind and a bad status', () => {
    const { problems } = parseBacklog(table(
      '| BG-1 | 2026-11-24 | base-gap | a | s | open |',
      '| BG-1 | 2026-11-24 | base-gap | b | s | open |',
      '| G-3 | 2026-11-24 | base-gap | c | s | open |',
      '| BG-4 | 24 Nov | base-gap | d | s | open |',
      '| BG-5 | 2026-11-24 | wish | e | s | open |',
      '| BG-6 | 2026-11-24 | base-gap | f | s | done |',
    ));
    expect(problems).toEqual([
      'backlog: duplicate id BG-1',
      'backlog: id "G-3" is not BG-<n>',
      'backlog BG-4: opened "24 Nov" is not YYYY-MM-DD',
      'backlog BG-5: kind "wish" is not one of base-gap, unreachable-escape, probe-drift, open-constant, open-question',
      'backlog BG-6: status "done" is not open or closed: #<PR> <YYYY-MM-DD>',
    ]);
  });

  it('reports a row with the wrong number of cells and an empty item', () => {
    const { problems } = parseBacklog(table('| BG-1 | 2026-11-24 | base-gap | s | open |', '| BG-2 | 2026-11-24 | base-gap |  | s | open |'));
    expect(problems).toEqual(['backlog: row 1 has 5 cells, not 6', 'backlog BG-2: item or source is empty']);
  });
});
