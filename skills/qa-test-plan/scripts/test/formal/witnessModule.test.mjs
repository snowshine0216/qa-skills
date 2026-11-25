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
