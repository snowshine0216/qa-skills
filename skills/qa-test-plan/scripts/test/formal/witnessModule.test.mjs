// witnessModule: a module whose behaviors carry the observation in a variable, so a TLC counterexample prints
// what the screen shows at each step (the pinned TLC has no ALIAS), and each step keeps its action name.
import { describe, expect, it } from 'vitest';
import { featureActionNames, witnessModule } from '../../lib/formal/witnessModule.mjs';

const BASE = [
  'BaseNext ==',
  '  \\/ YouOpenReport \\/ YouOpenTheEditorUrl',
  '  \\/ YourSessionTimesOut',
  '',
  'BaseSpec == Init /\\ [][BaseNext]_allVars',
].join('\n');
const FEATURE = [
  'Next == BaseNext \\/ YouClickXOnAChip \\/ YouClickClearAll',
  '        \\/ YouAddAnObjectToTheGrid',
  'Spec == Init /\\ [][Next]_allVars',
].join('\n');

describe('featureActionNames', () => {
  it('lists the base actions BaseNext names and the feature actions of Next, in order', () => {
    expect(featureActionNames(FEATURE, BASE)).toEqual([
      'YouOpenReport', 'YouOpenTheEditorUrl', 'YourSessionTimesOut',
      'YouClickXOnAChip', 'YouClickClearAll', 'YouAddAnObjectToTheGrid',
    ]);
  });

  it('throws when the feature module has no Next', () => {
    expect(() => featureActionNames('Spec == Init', BASE)).toThrow(/no Next/);
  });

  it('accepts comments inside Next and a leading disjunction', () => {
    const feature = ['Next ==', '  \\/ BaseNext \\* the base', '  (* feature *) \\/ YouClickClearAll', 'Spec == Init'].join('\n');
    expect(featureActionNames(feature, BASE).slice(-1)).toEqual(['YouClickClearAll']);
  });

  it.each([
    ['a parenthesized disjunct', 'Next == BaseNext \\/ (YouClickXOnAChip /\\ ok)'],
    ['an existential disjunct', 'Next == BaseNext \\/ \\E u \\in Units : YouClickX(u)'],
    ['a parameterized action', 'Next == BaseNext \\/ YouClickX(1)'],
    ['a conjunction', 'Next == BaseNext \\/ YouClickClearAll /\\ ok'],
    ['an empty disjunct', 'Next == BaseNext \\/ \\/ YouClickClearAll'],
  ])('refuses %s of Next instead of dropping it', (_, next) => {
    expect(() => featureActionNames(`${next}\nSpec == Init`, BASE)).toThrow(/Next disjunct .* is not a single action name/);
  });

  it('refuses a BaseNext disjunct that is not a single action name', () => {
    const base = 'BaseNext ==\n  \\/ YouOpenReport\n  \\/ \\E v \\in V : YouSave(v)\nBaseSpec == Init';
    expect(() => featureActionNames(FEATURE, base)).toThrow(/BaseNext disjunct .* is not a single action name/);
  });
});

describe('witnessModule', () => {
  const { name, text } = witnessModule({ feature: 'XButtonRemoveOnBase', actions: ['YouOpenReport', 'YouClickXOnAChip'] });

  it('extends the observation module and adds the observation variable', () => {
    expect(name).toBe('XButtonRemoveOnBaseWitness');
    expect(text).toMatch(/^-+ MODULE XButtonRemoveOnBaseWitness -+$/m);
    expect(text).toMatch(/^EXTENDS XButtonRemoveOnBaseObs$/m);
    expect(text).toMatch(/^VARIABLE obs$/m);
    expect(text).toMatch(/^WitnessInit == Init \/\\ obs = ObsOf$/m);
  });

  it('wraps each action in a named operator so TLC labels the step with it', () => {
    expect(text).toContain("W_YouOpenReport == YouOpenReport /\\ obs' = ObsOf'");
    expect(text).toContain("W_YouClickXOnAChip == YouClickXOnAChip /\\ obs' = ObsOf'");
    expect(text).toMatch(/^WitnessNext == W_YouOpenReport \\\/ W_YouClickXOnAChip$/m);
  });

  it('refuses an action name that is not an identifier and an empty action list', () => {
    expect(() => witnessModule({ feature: 'F', actions: ['a b'] })).toThrow(/action name/);
    expect(() => witnessModule({ feature: 'F', actions: [] })).toThrow(/no actions/);
  });
});
