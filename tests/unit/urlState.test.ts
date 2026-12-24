import { describe, expect, it } from 'vitest';
import { decodeShare, encodeShare, readShareCode, shareUrl, SHARE_VERSION } from '../../src/urlState';
import { DEFAULT_STATE } from '../../src/state';
import type { AppState, College } from '../../src/types';

const UMN: College = {
  unit_id: '174066',
  name: 'University of Minnesota-Twin Cities',
  short_name: 'University of Minnesota',
  city: 'Minneapolis',
  state: 'MN',
  sector: 'public',
  degrees: ['bachelors', 'associates', 'masters'],
  default_housing: 'on_campus',
};

const AUGSBURG: College = {
  unit_id: '173045',
  name: 'Augsburg University',
  short_name: 'Augsburg',
  city: 'Minneapolis',
  state: 'MN',
  sector: 'private',
  degrees: ['bachelors', 'masters'],
  default_housing: 'on_campus',
};

const BEMIDJI: College = {
  unit_id: '173124',
  name: 'Bemidji State University',
  short_name: 'Bemidji State',
  city: 'Bemidji',
  state: 'MN',
  sector: 'public',
  degrees: ['bachelors', 'associates', 'masters'],
  default_housing: 'on_campus',
};

function makeState(overrides: Partial<AppState> = {}): AppState {
  return {
    profile: { state: 'MN', familyIncome: 48000, major: 'Economics', degreeType: 'bachelors' },
    whatIf: { parentContribution: 2500, monthlySaving: 25, housing: 'on_campus' },
    picks: [UMN, AUGSBURG],
    ...overrides,
  };
}

function b64url(text: string): string {
  return Buffer.from(text, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

describe('share link encoding', () => {
  it('round-trips the whole comparison', () => {
    const state = makeState();
    const code = encodeShare(state);
    expect(code).toMatch(/^[A-Za-z0-9_-]+$/);
    const decoded = decodeShare(code);
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;
    expect(decoded.state.profile).toEqual(state.profile);
    expect(decoded.state.whatIf).toEqual(state.whatIf);
    expect(decoded.state.picks).toHaveLength(2);
    expect(decoded.state.picks[0]).toMatchObject({
      unit_id: '174066',
      name: 'University of Minnesota-Twin Cities',
      short_name: 'University of Minnesota',
      city: 'Minneapolis',
      sector: 'public',
      degrees: ['bachelors', 'associates', 'masters'],
      default_housing: 'on_campus',
    });
    expect(decoded.state.picks[1].unit_id).toBe('173045');
  });

  it('round-trips a master\u2019s plan with a major that has punctuation and accents', () => {
    const state = makeState({
      profile: { state: 'PR', familyIncome: 123456, major: 'Dise\u00f1o & Arte / Th\u00e9\u00e2tre', degreeType: 'masters' },
      whatIf: { parentContribution: 0, monthlySaving: 0, housing: 'off_campus_not_with_family' },
      picks: [BEMIDJI, UMN, AUGSBURG],
    });
    const decoded = decodeShare(encodeShare(state));
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;
    expect(decoded.state.profile).toEqual(state.profile);
    expect(decoded.state.whatIf).toEqual(state.whatIf);
    expect(decoded.state.picks.map((pick) => pick.unit_id)).toEqual(['173124', '174066', '173045']);
  });

  it('builds a share URL and drops any old query string', () => {
    const state = makeState();
    const url = shareUrl('https://udworld5-svg.github.io/collegefit/?old=1#top', state);
    expect(url.startsWith('https://udworld5-svg.github.io/collegefit/?s=')).toBe(true);
    expect(url).not.toContain('old=1');
    expect(url).not.toContain('#top');
    const code = url.split('?s=')[1];
    expect(readShareCode(new URL(url).search)).toBe(code);
    const decoded = decodeShare(readShareCode(new URL(url).search) as string);
    expect(decoded.ok).toBe(true);
  });

  it('reads the share code from a query string', () => {
    expect(readShareCode('')).toBeNull();
    expect(readShareCode('?foo=bar')).toBeNull();
    expect(readShareCode('?s=abc')).toBe('abc');
    expect(readShareCode('?a=1&s=xyz_-9&b=2')).toBe('xyz_-9');
    expect(readShareCode('s=plain')).toBe('plain');
  });
});

describe('share link safety', () => {
  it('returns a plain error for damaged, empty or wrongly versioned links', () => {
    expect(decodeShare('').ok).toBe(false);
    expect(decodeShare('!!!not base64!!!').ok).toBe(false);
    expect(decodeShare(b64url('not json at all')).ok).toBe(false);
    expect(decodeShare(b64url('[]')).ok).toBe(false);
    expect(decodeShare(b64url('"text"')).ok).toBe(false);
    const wrongVersion = decodeShare(b64url(JSON.stringify({ v: SHARE_VERSION + 1, st: 'MN' })));
    expect(wrongVersion.ok).toBe(false);
    if (!wrongVersion.ok) expect(wrongVersion.error).toMatch(/different version/i);
  });

  it('rejects links with missing or unusable answers', () => {
    const base = { v: 1, st: 'MN', inc: 48000, mj: 'Economics', dg: 'bachelors', pc: 0, ms: 0, hs: 'default', c: [] };
    expect(decodeShare(b64url(JSON.stringify({ ...base, st: '' }))).ok).toBe(false);
    expect(decodeShare(b64url(JSON.stringify({ ...base, st: 'Minnesota' }))).ok).toBe(false);
    expect(decodeShare(b64url(JSON.stringify({ ...base, dg: 'phd' }))).ok).toBe(false);
    expect(decodeShare(b64url(JSON.stringify({ ...base, mj: '   ' }))).ok).toBe(false);
    expect(decodeShare(b64url(JSON.stringify({ ...base, inc: 'lots' }))).ok).toBe(false);
  });

  it('clamps wild numbers and keeps at most four unique picks', () => {
    const many = [
      ['174066', 'UMN', 'UMN', 'Minneapolis', 'public', '', ['bachelors']],
      ['174066', 'UMN duplicate', 'UMN', 'Minneapolis', 'public', '', ['bachelors']],
      ['173045', 'Augsburg', 'Augsburg', 'Minneapolis', 'private', '', ['bachelors']],
      ['173124', 'Bemidji', 'Bemidji', 'Bemidji', 'public', '', ['bachelors']],
      ['173920', 'Mankato', 'Mankato', 'Mankato', 'public', '', ['bachelors']],
      ['174020', 'Metro', 'Metro', 'Saint Paul', 'public', '', ['bachelors']],
      ['bad'],
    ];
    const raw = { v: 1, st: 'mn', inc: 9_999_999, mj: 'Economics', dg: 'bachelors', pc: -500, ms: 12.6, hs: 'castle', c: many };
    const decoded = decodeShare(b64url(JSON.stringify(raw)));
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;
    expect(decoded.state.profile.state).toBe('MN');
    expect(decoded.state.profile.familyIncome).toBe(1_000_000);
    expect(decoded.state.whatIf.parentContribution).toBe(0);
    expect(decoded.state.whatIf.monthlySaving).toBe(13);
    expect(decoded.state.whatIf.housing).toBe('default');
    expect(decoded.state.picks.map((pick) => pick.unit_id)).toEqual(['174066', '173045', '173124', '173920']);
  });

  it('accepts a link with no picks and falls back to the default state values safely', () => {
    const raw = { v: 1, st: 'MN', inc: 48000, mj: 'Economics', dg: 'bachelors', pc: 0, ms: 0, hs: 'default' };
    const decoded = decodeShare(b64url(JSON.stringify(raw)));
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;
    expect(decoded.state.picks).toEqual([]);
    expect(decoded.state.profile.familyIncome).toBe(48000);
  });

  it('defaults are valid and every option the encoder emits is accepted', () => {
    const state = { ...DEFAULT_STATE, profile: { ...DEFAULT_STATE.profile, state: 'MN' } };
    const decoded = decodeShare(encodeShare(state));
    expect(decoded.ok).toBe(true);
    if (decoded.ok) expect(decoded.state.profile).toEqual(state.profile);
  });
});
