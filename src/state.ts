import type { AppState, College, DegreeType, HousingChoice } from './types';

export const STORAGE_KEY = 'collegefit.state.v1';
export const MAX_PICKS = 4;
export const MIN_PICKS = 2;
export const MAX_INCOME = 1_000_000;
export const MAX_PARENT_CONTRIBUTION = 1_000_000;
export const MAX_MONTHLY_SAVING = 100_000;

export const DEFAULT_STATE: AppState = {
  profile: { state: '', familyIncome: 48000, major: 'Economics', degreeType: 'bachelors' },
  whatIf: { parentContribution: 0, monthlySaving: 0, housing: 'default' },
  picks: [],
};

const DEGREES: DegreeType[] = ['bachelors', 'masters'];
const HOUSINGS: HousingChoice[] = ['default', 'on_campus', 'off_campus_with_family', 'off_campus_not_with_family'];

function clampNumber(value: unknown, min: number, max: number): number | null {
  const num = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof num !== 'number' || !Number.isFinite(num)) return null;
  return Math.min(max, Math.max(min, Math.round(num)));
}

function cleanCollege(raw: unknown): College | null {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as Record<string, unknown>;
  const id = typeof data.unit_id === 'string' ? data.unit_id.trim() : '';
  const name = typeof data.name === 'string' ? data.name.trim() : '';
  if (!id || !name) return null;
  return {
    unit_id: id,
    name,
    short_name: typeof data.short_name === 'string' && data.short_name.trim() ? data.short_name.trim() : name,
    city: typeof data.city === 'string' ? data.city.trim() : '',
    state: typeof data.state === 'string' ? data.state.trim().toUpperCase() : '',
    sector: typeof data.sector === 'string' ? data.sector.trim() : '',
    degrees: Array.isArray(data.degrees) ? data.degrees.filter((d): d is string => typeof d === 'string') : [],
    default_housing: typeof data.default_housing === 'string' ? data.default_housing.trim() : '',
  };
}

/**
 * Validate and clean any unknown value into an AppState.
 * Returns null when the required answers are missing or unusable.
 */
export function parseAppState(raw: unknown): AppState | null {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as Record<string, unknown>;
  const profile = (data.profile ?? {}) as Record<string, unknown>;
  const whatIf = (data.whatIf ?? {}) as Record<string, unknown>;

  const stateCode = typeof profile.state === 'string' ? profile.state.trim().toUpperCase() : '';
  if (!/^[A-Z]{2}$/.test(stateCode)) return null;

  const familyIncome = clampNumber(profile.familyIncome, 0, MAX_INCOME);
  if (familyIncome === null) return null;

  const major = typeof profile.major === 'string' ? profile.major.trim().slice(0, 120) : '';
  if (!major) return null;

  const degreeType = DEGREES.includes(profile.degreeType as DegreeType) ? (profile.degreeType as DegreeType) : null;
  if (!degreeType) return null;

  const parentContribution = clampNumber(whatIf.parentContribution ?? 0, 0, MAX_PARENT_CONTRIBUTION) ?? 0;
  const monthlySaving = clampNumber(whatIf.monthlySaving ?? 0, 0, MAX_MONTHLY_SAVING) ?? 0;
  const housing = HOUSINGS.includes(whatIf.housing as HousingChoice) ? (whatIf.housing as HousingChoice) : 'default';

  const picks: College[] = [];
  if (Array.isArray(data.picks)) {
    for (const item of data.picks) {
      const college = cleanCollege(item);
      if (!college) continue;
      if (picks.some((p) => p.unit_id === college.unit_id)) continue;
      picks.push(college);
      if (picks.length === MAX_PICKS) break;
    }
  }

  return {
    profile: { state: stateCode, familyIncome, major, degreeType },
    whatIf: { parentContribution, monthlySaving, housing },
    picks,
  };
}

export function isProfileComplete(state: AppState): boolean {
  const { state: code, familyIncome, major } = state.profile;
  return /^[A-Z]{2}$/.test(code) && Number.isFinite(familyIncome) && familyIncome >= 0 && major.trim().length > 0;
}

export function loadState(storage: Storage | undefined = safeStorage()): AppState | null {
  if (!storage) return null;
  try {
    const text = storage.getItem(STORAGE_KEY);
    if (!text) return null;
    return parseAppState(JSON.parse(text));
  } catch {
    return null;
  }
}

export function saveState(state: AppState, storage: Storage | undefined = safeStorage()): boolean {
  if (!storage) return false;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function clearState(storage: Storage | undefined = safeStorage()): void {
  if (!storage) return;
  try {
    storage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

function safeStorage(): Storage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

export function togglePick(picks: College[], college: College): { picks: College[]; message: string | null } {
  const existing = picks.find((p) => p.unit_id === college.unit_id);
  if (existing) {
    return { picks: picks.filter((p) => p.unit_id !== college.unit_id), message: null };
  }
  if (picks.length >= MAX_PICKS) {
    return { picks, message: `You can compare up to ${MAX_PICKS} colleges. Remove one to add another.` };
  }
  return { picks: [...picks, college], message: null };
}

export function offersDegree(college: College, degreeType: DegreeType): boolean {
  if (!Array.isArray(college.degrees) || college.degrees.length === 0) return false;
  return college.degrees.includes(degreeType);
}
