import { describe, expect, it } from 'vitest';
import { parseSwitches } from '../../lib/model/switches.mjs';

const module = lines => ['---- MODULE Feat ----', 'EXTENDS ReportWorkingInstance', ...lines, '===='].join('\n');

describe('parseSwitches', () => {
  it('reads each SWITCH comment and the CONSTANT on the next line', () => {
    const text = module([
      '\\* SWITCH Q4: Is a removal a working-instance edit?; TRUE = Save commits it, Back drops it, FALSE = it does not mark dirty',
      'CONSTANT RemovalIsWorkingEdit',
      '',
      '  \\*   SWITCH Q5 : Offered while paused? ; TRUE = offered, FALSE = not offered while paused  ',
      'CONSTANTS OfferedWhilePaused',
    ]);
    expect(parseSwitches(text)).toEqual({
      switches: [
        { id: 'Q4', name: 'RemovalIsWorkingEdit', question: 'Is a removal a working-instance edit?',
          inference: 'Save commits it, Back drops it', alternative: 'it does not mark dirty' },
        { id: 'Q5', name: 'OfferedWhilePaused', question: 'Offered while paused?', inference: 'offered',
          alternative: 'not offered while paused' },
      ],
      problems: [],
    });
  });

  it('gives no switches for a module without SWITCH comments', () => {
    expect(parseSwitches(module(['CONSTANT Other', 'X == 1']))).toEqual({ switches: [], problems: [] });
  });

  it('reports a SWITCH line that does not follow the TRUE/FALSE form', () => {
    const { switches, problems } = parseSwitches(module(['\\* SWITCH Q4: no answers here', 'CONSTANT A']));
    expect(switches).toEqual([]);
    expect(problems).toEqual(['line 3: a SWITCH comment must read "\\* SWITCH Q<n>: <question>; TRUE = <inference>, FALSE = <alternative>"']);
  });

  it('reports a SWITCH not followed by a single-name CONSTANT line', () => {
    const { problems } = parseSwitches(module(['\\* SWITCH Q4: q; TRUE = a, FALSE = b', 'A == TRUE']));
    expect(problems).toEqual(['line 3: SWITCH Q4 must be followed by a "CONSTANT <Name>" line']);
  });

  it('reports a repeated question id or constant name', () => {
    const text = module([
      '\\* SWITCH Q4: q; TRUE = a, FALSE = b', 'CONSTANT A',
      '\\* SWITCH Q4: q; TRUE = a, FALSE = b', 'CONSTANT B',
      '\\* SWITCH Q5: q; TRUE = a, FALSE = b', 'CONSTANT A',
    ]);
    expect(parseSwitches(text).problems).toEqual(['SWITCH Q4 is declared twice', 'CONSTANT A is switched twice']);
  });
});
