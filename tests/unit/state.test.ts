import { describe, expect, it } from 'vitest';
import {
  clearState,
  DEFAULT_STATE,
  isProfileComplete,
  loadState,
  MAX_PICKS,
  offersDegree,
  parseAppState,
  saveState,
  STORAGE_KEY,
  togglePick,
} from '../../src/state';
import { majorLabel, normalizeMajor, stateName } from '../../src/majors';
import type { College } from '../../src/types';

class MemoryStorage {
  private data = new Map<string, string>();
  getItem(key: string): string | null {
    return this.data.has(key) ? (this.data.get(key) as string) : null;
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
}

const memory = () => new MemoryStorage() as unknown as Storage;

const college = (id: string, degrees = ['bachelors']): College => ({
  unit_id: id,
  name: `College ${id}`,
  short_name: `C${id}`,
  city: 'Somewhere',
  state: 'MN',
  sector: 'public',
  degrees,
  default_housing: 'on_campus',
});

describe('parseAppState', () => {
  it('accepts a clean state and cleans it', () => {
    const parsed = parseAppState({
      profile: { state: ' mn ', familyIncome: '48000', major: '  Economics  ', degreeType: 'bachelors' },
      whatIf: { parentContribution: 2500, monthlySaving: 50, housing: 'on_campus' },
      picks: [college('1'), college('1'), college('2')],
    });
    expect(parsed).not.toBeNull();
    expect(parsed?.profile).toEqual({ state: 'MN', familyIncome: 48000, major: 'Economics', degreeType: 'bachelors' });
    expect(parsed?.whatIf).toEqual({ parentContribution: 2500, monthlySaving: 50, housing: 'on_campus' });
    expect(parsed?.picks.map((pick) => pick.unit_id)).toEqual(['1', '2']);
  });

  it('rejects unusable values', () => {
    expect(parseAppState(null)).toBeNull();
    expect(parseAppState('text')).toBeNull();
    expect(parseAppState({ profile: { state: '', familyIncome: 1, major: 'X', degreeType: 'bachelors' } })).toBeNull();
    expect(parseAppState({ profile: { state: 'MN', familyIncome: 'abc', major: 'X', degreeType: 'bachelors' } })).toBeNull();
    expect(parseAppState({ profile: { state: 'MN', familyIncome: 1, major: '', degreeType: 'bachelors' } })).toBeNull();
    expect(parseAppState({ profile: { state: 'MN', familyIncome: 1, major: 'X', degreeType: 'diploma' } })).toBeNull();
  });

  it('fills safe what-if defaults and drops bad picks', () => {
    const parsed = parseAppState({
      profile: { state: 'MN', familyIncome: -20, major: 'Economics', degreeType: 'masters' },
      whatIf: { parentContribution: 'oops', monthlySaving: -4, housing: 'yacht' },
      picks: [{}, { unit_id: '', name: 'No id' }, college('3')],
    });
    expect(parsed?.profile.familyIncome).toBe(0);
    expect(parsed?.whatIf).toEqual({ parentContribution: 0, monthlySaving: 0, housing: 'default' });
    expect(parsed?.picks.map((pick) => pick.unit_id)).toEqual(['3']);
  });
});

describe('local storage helpers', () => {
  it('saves, loads and clears the comparison', () => {
    const storage = memory();
    const state = { ...DEFAULT_STATE, profile: { ...DEFAULT_STATE.profile, state: 'MN' }, picks: [college('1'), college('2')] };
    expect(loadState(storage)).toBeNull();
    expect(saveState(state, storage)).toBe(true);
    expect(storage.getItem(STORAGE_KEY)).toContain('"state":"MN"');
    const loaded = loadState(storage);
    expect(loaded?.picks.map((pick) => pick.unit_id)).toEqual(['1', '2']);
    clearState(storage);
    expect(loadState(storage)).toBeNull();
  });

  it('returns null for corrupt stored data instead of throwing', () => {
    const storage = memory();
    storage.setItem(STORAGE_KEY, '{broken json');
    expect(loadState(storage)).toBeNull();
    storage.setItem(STORAGE_KEY, '{"profile":{}}');
    expect(loadState(storage)).toBeNull();
  });
});

describe('picks and profile helpers', () => {
  it('toggles picks, removes them and enforces the limit of four', () => {
    let picks: College[] = [];
    let message: string | null = null;
    for (const id of ['1', '2', '3', '4', '5']) {
      const outcome = togglePick(picks, college(id));
      picks = outcome.picks;
      message = outcome.message;
    }
    expect(picks).toHaveLength(MAX_PICKS);
    expect(message).toMatch(/up to 4 colleges/);
    const removed = togglePick(picks, college('2'));
    expect(removed.message).toBeNull();
    expect(removed.picks.map((pick) => pick.unit_id)).toEqual(['1', '3', '4']);
  });

  it('knows when the profile is complete and which colleges offer a degree', () => {
    expect(isProfileComplete(DEFAULT_STATE)).toBe(false);
    expect(isProfileComplete({ ...DEFAULT_STATE, profile: { ...DEFAULT_STATE.profile, state: 'MN' } })).toBe(true);
    expect(offersDegree(college('1', ['bachelors']), 'bachelors')).toBe(true);
    expect(offersDegree(college('1', ['bachelors']), 'masters')).toBe(false);
    expect(offersDegree(college('1', []), 'bachelors')).toBe(false);
  });
});

describe('majors', () => {
  it('turns a friendly label into the exact API name', () => {
    expect(normalizeMajor('Nursing')).toBe('Registered Nursing, Nursing Administration, Nursing Research and Clinical Nursing');
    expect(normalizeMajor('economics')).toBe('Economics');
    expect(normalizeMajor('  computer   science ')).toBe('Computer Science');
    expect(normalizeMajor('Master of Magic')).toBe('Master of Magic');
    expect(normalizeMajor('   ')).toBe('');
    expect(majorLabel('Registered Nursing, Nursing Administration, Nursing Research and Clinical Nursing')).toBe('Nursing');
    expect(majorLabel('Something Custom')).toBe('Something Custom');
    expect(stateName('MN')).toBe('Minnesota');
  });
});
