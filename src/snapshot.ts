import type { College, PlanResponse, SnapshotFile, SnapshotMeta } from './types';
import type { AppState } from './types';

/**
 * Saved sample: real GradBuddy Plan API responses captured on 24 Dec 2026 by
 * scripts/make-snapshot.mjs. They are loaded as a separate chunk and used only
 * when the live API cannot be reached.
 */

export interface SampleMatch {
  response: PlanResponse;
  meta: SnapshotMeta;
  /** True when the saved plan was calculated for exactly the student's current answers. */
  exact: boolean;
  sampleIncome: number;
  sampleParent: number;
  sampleSaving: number;
}

interface SnapshotModule {
  meta: SnapshotMeta;
  responses: SnapshotFile['responses'];
}

let snapshotPromise: Promise<SnapshotModule | null> | null = null;
let snapshotCache: SnapshotModule | null = null;
let collegesPromise: Promise<{ meta: SnapshotMeta; colleges: College[] } | null> | null = null;

function normalize(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, ' ');
}

/** Start loading the snapshot chunk early so it is ready (and cached) when needed. */
export function preloadSnapshot(): void {
  void loadSnapshotFile();
  void loadCollegeFile();
}

async function loadSnapshotFile(): Promise<SnapshotModule | null> {
  if (snapshotCache) return snapshotCache;
  if (!snapshotPromise) {
    snapshotPromise = (async () => {
      try {
        const raw = await import('./data/snapshot/plans.json?raw');
        const parsed = JSON.parse(raw.default) as SnapshotFile;
        if (!parsed || !parsed.meta || !Array.isArray(parsed.responses)) return null;
        snapshotCache = parsed;
        return parsed;
      } catch {
        return null;
      }
    })();
  }
  return snapshotPromise;
}

async function loadCollegeFile(): Promise<{ meta: SnapshotMeta; colleges: College[] } | null> {
  if (!collegesPromise) {
    collegesPromise = (async () => {
      try {
        const [plansRaw, collegesRaw] = await Promise.all([
          import('./data/snapshot/plans.json?raw'),
          import('./data/snapshot/colleges_MN.json?raw'),
        ]);
        const plans = JSON.parse(plansRaw.default) as SnapshotFile;
        const colleges = JSON.parse(collegesRaw.default) as College[];
        if (!Array.isArray(colleges)) return null;
        return { meta: plans.meta, colleges };
      } catch {
        return null;
      }
    })();
  }
  return collegesPromise;
}

/** Saved MN college list, or null when the requested state has no saved list. */
export async function getSampleColleges(stateCode: string): Promise<{ meta: SnapshotMeta; colleges: College[] } | null> {
  const data = await loadCollegeFile();
  if (!data) return null;
  if (stateCode.trim().toUpperCase() !== data.meta.state) return null;
  return data;
}

/** Find a saved sample plan for this college and profile, or null. */
export async function findSamplePlan(collegeId: string, state: AppState): Promise<SampleMatch | null> {
  const data = await loadSnapshotFile();
  if (!data) return null;
  const { meta, responses } = data;
  const { profile, whatIf } = state;

  if (profile.state.trim().toUpperCase() !== meta.state) return null;
  if (profile.degreeType !== meta.degree_type) return null;
  if (normalize(profile.major) !== normalize(meta.major)) return null;

  const entries = responses.filter((entry) => String(entry.college_id) === String(collegeId));
  if (entries.length === 0) return null;

  const income = Math.round(profile.familyIncome);
  const parent = Math.round(whatIf.parentContribution);
  // The API takes the student work contribution per year; the app asks for a monthly saving.
  const saving = Math.round(whatIf.monthlySaving) * 12;
  const housingIsDefault = whatIf.housing === 'default';

  const exactEntry = entries.find(
    (entry) =>
      housingIsDefault &&
      entry.family_income === income &&
      entry.parent_contribution === parent &&
      entry.student_employment_contribution === saving
  );
  const chosen =
    exactEntry ??
    entries.find((entry) => entry.family_income === meta.family_income && entry.parent_contribution === parent) ??
    entries
      .slice()
      .sort(
        (a, b) =>
          Math.abs(a.parent_contribution - parent) - Math.abs(b.parent_contribution - parent) ||
          Math.abs(a.family_income - income) - Math.abs(b.family_income - income)
      )[0];

  return {
    response: chosen.response,
    meta,
    exact: !!exactEntry,
    sampleIncome: chosen.family_income,
    sampleParent: chosen.parent_contribution,
    sampleSaving: chosen.student_employment_contribution,
  };
}

/** Test helper: forget loaded chunks. */
export function resetSnapshotCache(): void {
  snapshotPromise = null;
  snapshotCache = null;
  collegesPromise = null;
}
