import { describe, it, expect } from 'vitest';
import { mergeFeatureDesignSeed } from '../../lib/context-seeds/mergeFeatureDesignSeed.mjs';

describe('mergeFeatureDesignSeed — pure function', () => {
  it('merges feature design prose into an empty seed', () => {
    const seed = { backgroundText: '', problemText: '', solutionText: '', outOfScopeText: '', outOfScopeLines: [] };
    const featureDesign = {
      backgroundText: 'This feature adds X.',
      problemText: 'Users cannot do Y.',
      solutionText: 'We solve it by Z.',
      outOfScopeText: 'Not supporting A.',
    };
    const result = mergeFeatureDesignSeed(seed, featureDesign);
    expect(result.backgroundText).toBe('This feature adds X.');
    expect(result.problemText).toBe('Users cannot do Y.');
    expect(result.solutionText).toBe('We solve it by Z.');
    expect(result.outOfScopeText).toBe('Not supporting A.');
  });

  it('leaves existing non-empty seed fields untouched when feature_design has no content for those fields', () => {
    const seed = { backgroundText: 'Original background.', problemText: 'Original problem.', solutionText: 'Original solution.', outOfScopeText: '', outOfScopeLines: [] };
    const featureDesign = { backgroundText: '', problemText: '', solutionText: '', outOfScopeText: 'Not A.' };
    const result = mergeFeatureDesignSeed(seed, featureDesign);
    expect(result.backgroundText).toBe('Original background.');
    expect(result.problemText).toBe('Original problem.');
    expect(result.solutionText).toBe('Original solution.');
    expect(result.outOfScopeText).toBe('Not A.');
  });

  it('does not mutate the input seed object', () => {
    const seed = { backgroundText: 'BG', problemText: '', solutionText: '', outOfScopeText: '', outOfScopeLines: [] };
    const featureDesign = { backgroundText: 'NEW BG', problemText: '', solutionText: '', outOfScopeText: '' };
    mergeFeatureDesignSeed(seed, featureDesign);
    expect(seed.backgroundText).toBe('BG');
  });

  it('normalizes Windows line endings in feature design text', () => {
    const seed = { backgroundText: '', problemText: '', solutionText: '', outOfScopeText: '', outOfScopeLines: [] };
    const featureDesign = {
      backgroundText: 'Line1\r\nLine2',
      problemText: '',
      solutionText: '',
      outOfScopeText: '',
    };
    const result = mergeFeatureDesignSeed(seed, featureDesign);
    expect(result.backgroundText).not.toContain('\r');
  });

  it('returns outOfScopeLines derived from outOfScopeText', () => {
    const seed = { backgroundText: '', problemText: '', solutionText: '', outOfScopeText: '', outOfScopeLines: [] };
    const featureDesign = {
      backgroundText: '',
      problemText: '',
      solutionText: '',
      outOfScopeText: 'Line one.\nLine two.',
    };
    const result = mergeFeatureDesignSeed(seed, featureDesign);
    expect(result.outOfScopeLines).toHaveLength(2);
  });
});
