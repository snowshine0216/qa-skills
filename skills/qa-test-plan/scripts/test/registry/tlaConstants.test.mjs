import { describe, expect, it } from 'vitest';
import { declaredConstants } from '../../lib/registry/tlaConstants.mjs';

describe('declaredConstants', () => {
  it('lists the CONSTANTS declarations with their arity, comments dropped', () => {
    const tla = [
      '---- MODULE M ----',
      '(* Hooks: Denied(a) in a comment does not count *)',
      'EXTENDS Naturals',
      'CONSTANTS',
      '  Prompted,          \\* fixture shape',
      '  Denied(_),         \\* feature veto',
      '  SaveStep(_, _),    \\* save hook',
      '  AnswerStep(_)      \\* answer hook',
      '                     \\* continued comment',
      '',
      'NoVer == 0',
      'CONSTANT Late',
      'VARIABLES x',
    ].join('\n');
    expect(declaredConstants(tla)).toEqual(['Prompted', 'Denied(_)', 'SaveStep(_,_)', 'AnswerStep(_)', 'Late']);
  });

  it('returns nothing for a module without constants', () => {
    expect(declaredConstants('---- MODULE M ----\nVARIABLES x\n====')).toEqual([]);
  });
});
