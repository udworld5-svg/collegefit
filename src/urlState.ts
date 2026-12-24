import type { AppState, College, DegreeType, HousingChoice } from './types';
import { parseAppState } from './state';

export const SHARE_PARAM = 's';
export const SHARE_VERSION = 1;

export const DEGREE_TYPES: DegreeType[] = ['bachelors', 'masters'];
export const HOUSING_CHOICES: HousingChoice[] = [
  'default',
  'on_campus',
  'off_campus_with_family',
  'off_campus_not_with_family',
];

type CollegeTuple = [string, string, string, string, string, string, string[]];

interface SharedPayload {
  v: number;
  st: string;
  inc: number;
  mj: string;
  dg: DegreeType;
  pc: number;
  ms: number;
  hs: HousingChoice;
  c: CollegeTuple[];
}

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(code: string): string {
  const padded = code.replace(/-/g, '+').replace(/_/g, '/');
  const withPadding = padded + '='.repeat((4 - (padded.length % 4)) % 4);
  const binary = atob(withPadding);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function collegeToTuple(college: College): CollegeTuple {
  return [
    String(college.unit_id),
    String(college.name),
    String(college.short_name ?? college.name),
    String(college.city ?? ''),
    String(college.sector ?? ''),
    String(college.default_housing ?? ''),
    Array.isArray(college.degrees) ? college.degrees.map(String) : [],
  ];
}

function tupleToCollege(tuple: unknown): College | null {
  if (!Array.isArray(tuple) || tuple.length < 5) return null;
  const [unitId, name, shortName, city, sector, defaultHousing, degrees] = tuple as unknown[];
  if (typeof unitId !== 'string' || !unitId.trim() || typeof name !== 'string' || !name.trim()) return null;
  return {
    unit_id: unitId.trim(),
    name: name.trim(),
    short_name: typeof shortName === 'string' && shortName.trim() ? shortName.trim() : name.trim(),
    city: typeof city === 'string' ? city.trim() : '',
    state: '',
    sector: typeof sector === 'string' ? sector.trim() : '',
    degrees: Array.isArray(degrees) ? degrees.filter((d): d is string => typeof d === 'string') : [],
    default_housing: typeof defaultHousing === 'string' ? defaultHousing.trim() : '',
  };
}

/** Encode the full comparison into a URL-safe code. */
export function encodeShare(state: AppState): string {
  const payload: SharedPayload = {
    v: SHARE_VERSION,
    st: state.profile.state,
    inc: state.profile.familyIncome,
    mj: state.profile.major,
    dg: state.profile.degreeType,
    pc: state.whatIf.parentContribution,
    ms: state.whatIf.monthlySaving,
    hs: state.whatIf.housing,
    c: state.picks.slice(0, 4).map(collegeToTuple),
  };
  return toBase64Url(JSON.stringify(payload));
}

export type DecodeResult = { ok: true; state: AppState } | { ok: false; error: string };

/** Decode a share code. Never throws; returns a plain error for bad input. */
export function decodeShare(code: string): DecodeResult {
  if (typeof code !== 'string' || !code.trim()) return { ok: false, error: 'The share link has no comparison in it.' };
  let raw: string;
  try {
    raw = fromBase64Url(code.trim());
  } catch {
    return { ok: false, error: 'The share link is damaged and cannot be read.' };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, error: 'The share link is damaged and cannot be read.' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'The share link is damaged and cannot be read.' };
  }
  const data = parsed as Record<string, unknown>;
  if (data.v !== SHARE_VERSION) {
    return { ok: false, error: 'The share link was made by a different version of CollegeFit.' };
  }
  const picks: College[] = [];
  if (Array.isArray(data.c)) {
    for (const tuple of data.c) {
      const college = tupleToCollege(tuple);
      if (college && !picks.some((p) => p.unit_id === college.unit_id)) picks.push(college);
      if (picks.length === 4) break;
    }
  }
  const candidate = {
    profile: {
      state: data.st,
      familyIncome: data.inc,
      major: data.mj,
      degreeType: data.dg,
    },
    whatIf: {
      parentContribution: data.pc,
      monthlySaving: data.ms,
      housing: data.hs,
    },
    picks,
  };
  const state = parseAppState(candidate);
  if (!state) return { ok: false, error: 'The share link is missing some answers.' };
  return { ok: true, state };
}

/** Build a full share URL from the app's base URL (without query string). */
export function shareUrl(baseUrl: string, state: AppState): string {
  const base = baseUrl.split('#')[0].split('?')[0];
  return `${base}?${SHARE_PARAM}=${encodeShare(state)}`;
}

/** Read the share code from a query string like "?s=abc" or "s=abc". */
export function readShareCode(search: string): string | null {
  const query = search.startsWith('?') ? search.slice(1) : search;
  if (!query) return null;
  const params = new URLSearchParams(query);
  const value = params.get(SHARE_PARAM);
  return value && value.trim() ? value.trim() : null;
}

