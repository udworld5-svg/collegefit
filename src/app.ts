import './styles.css';
import type { AppState, College, DegreeType, HousingChoice, PlanPerson, SnapshotMeta } from './types';
import {
  clearState,
  DEFAULT_STATE,
  isProfileComplete,
  loadState,
  MAX_INCOME,
  MAX_MONTHLY_SAVING,
  MAX_PARENT_CONTRIBUTION,
  MAX_PICKS,
  MIN_PICKS,
  offersDegree,
  saveState,
  togglePick,
} from './state';
import { decodeShare, DEGREE_TYPES, HOUSING_CHOICES, readShareCode, shareUrl } from './urlState';
import { getColleges, getPlan, GradBuddyError } from './api';
import { findSamplePlan, getSampleColleges, preloadSnapshot } from './snapshot';
import {
  degreeShortLabel,
  diffSummaries,
  fmtMoney,
  fmtPercent,
  fmtSignedMoney,
  formatSnapshotDate,
  housingLabel,
  monthlySavingToYearly,
  oneLineReason,
  rankByAffordability,
  sectorLabel,
  summarizePlan,
  VERDICTS,
  type PlanDelta,
  type PlanSummary,
  type VerdictTier,
} from './money';
import { majorLabel, MAJOR_OPTIONS, normalizeMajor, stateName, US_STATES } from './majors';
import { esc, safeHref } from './html';
import { buildPrintHtml, type PrintRow } from './print';

type View = 'setup' | 'colleges' | 'compare';
type SectorFilter = 'all' | 'public' | 'private';

interface SampleInfo {
  meta: SnapshotMeta;
  exact: boolean;
  sampleIncome: number;
  sampleParent: number;
  sampleSaving: number;
}

interface CardResult {
  college: College;
  status: 'ready' | 'error';
  summary?: PlanSummary;
  source?: 'live' | 'sample';
  sample?: SampleInfo;
  error?: { message: string; field?: string; closest: string[]; validation: boolean };
  delta?: PlanDelta;
}

interface App {
  state: AppState;
  view: View;
  form: { degreeType: DegreeType };
  filters: { search: string; sector: SectorFilter };
  colleges: College[];
  collegesSource: 'live' | 'sample' | 'none';
  collegesMeta: SnapshotMeta | null;
  collegesLoading: boolean;
  collegesError: string | null;
  results: Map<string, CardResult>;
  updating: boolean;
  everRan: boolean;
  apiDown: boolean;
  runToken: number;
  notice: string | null;
  shareError: string | null;
  shareLink: string | null;
  shareCopied: boolean;
  pickNotice: string | null;
  savedAt: string | null;
}

let root!: HTMLElement;
let printRoot!: HTMLElement;
let runTimer: number | undefined;

const app: App = {
  state: structuredClone(DEFAULT_STATE),
  view: 'setup',
  form: { degreeType: 'bachelors' },
  filters: { search: '', sector: 'all' },
  colleges: [],
  collegesSource: 'none',
  collegesMeta: null,
  collegesLoading: false,
  collegesError: null,
  results: new Map(),
  updating: false,
  everRan: false,
  apiDown: false,
  runToken: 0,
  notice: null,
  shareError: null,
  shareLink: null,
  shareCopied: false,
  pickNotice: null,
  savedAt: null,
};

/* ------------------------------------------------------------------ */
/* Boot                                                                 */
/* ------------------------------------------------------------------ */

export function startApp(): void {
  const appRoot = document.getElementById('app');
  const print = document.getElementById('print-root');
  if (!appRoot || !print) return;
  root = appRoot;
  printRoot = print;

  root.addEventListener('click', onClick);
  root.addEventListener('input', onInput);
  root.addEventListener('change', onChange);
  root.addEventListener('focusout', onFocusOut);
  root.addEventListener('submit', onSubmit);

  preloadSnapshot();
  boot();
}

function boot(): void {
  const shareCode = readShareCode(window.location.search);
  if (shareCode) {
    const decoded = decodeShare(shareCode);
    if (decoded.ok) {
      app.state = decoded.state;
      app.notice = 'Opened from a shared link. You can change any answer.';
      try {
        window.history.replaceState(null, '', window.location.pathname);
      } catch {
        // ignore: the page still works with the query string present
      }
      saveState(app.state);
    } else {
      app.shareError = `${decoded.error} You can start again below.`;
      const stored = loadState();
      if (stored) app.state = stored;
    }
  } else {
    const stored = loadState();
    if (stored) app.state = stored;
  }

  app.form.degreeType = app.state.profile.degreeType;

  if (isProfileComplete(app.state) && app.state.picks.length >= MIN_PICKS) {
    openCompare();
  } else if (isProfileComplete(app.state)) {
    app.view = 'colleges';
    render();
    void loadColleges();
  } else {
    app.view = 'setup';
    render();
  }
}

/* ------------------------------------------------------------------ */
/* Top-level rendering                                                  */
/* ------------------------------------------------------------------ */

function render(): void {
  root.innerHTML = `${renderTopbar()}<main class="shell" id="view">${renderView()}</main>`;
  if (app.view === 'colleges' && !app.collegesLoading && !app.collegesError) {
    renderCollegeListRegion();
  }
}

function renderView(): string {
  if (app.view === 'setup') return renderSetup();
  if (app.view === 'colleges') return renderColleges();
  return renderCompare();
}

function renderTopbar(): string {
  const inApp = app.view !== 'setup';
  return `<header class="topbar">
    <div class="topbar-inner">
      <div class="brand" aria-label="CollegeFit">
        <span class="brand-mark" aria-hidden="true">
          <svg viewBox="0 0 32 32" width="30" height="30"><rect width="32" height="32" rx="9" fill="currentColor"/><path d="M8 20 L15 11 L19 16 L24 12" fill="none" stroke="#f6f4ef" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="24" cy="12" r="2.2" fill="#f6f4ef"/></svg>
        </span>
        <span class="brand-text">CollegeFit</span>
      </div>
      <div class="topbar-right">
        ${
          inApp
            ? '<span class="topbar-tag">Free · No account · Stays on your device</span><button class="btn btn--quiet btn--small" type="button" data-action="start-over">Start over</button>'
            : '<span class="topbar-tag">For students and families</span>'
        }
      </div>
    </div>
  </header>`;
}

/* ------------------------------------------------------------------ */
/* Setup view                                                           */
/* ------------------------------------------------------------------ */

function renderSetup(): string {
  const p = app.state.profile;
  const income = Math.max(0, Math.round(p.familyIncome));
  const stateOptions = US_STATES.map(
    (item) => `<option value="${item.code}" ${item.code === p.state ? 'selected' : ''}>${esc(item.name)}</option>`
  ).join('');
  const majorOptions = MAJOR_OPTIONS.map((option) => `<option value="${esc(option.value)}">${esc(option.label)}</option>`).join('');
  return `<section class="setup">
    <div class="hero">
      <p class="eyebrow">For high school students and their families</p>
      <h1>Which colleges can you <em>actually</em> afford?</h1>
      <p class="hero-lead">Pick the schools on your list. In a minute, CollegeFit shows what each one would cost you after aid, what you would borrow, and what to change to make the one you want work.</p>
      <ul class="hero-points">
        <li>Real plans from the GradBuddy Plan API.</li>
        <li>Compare 2 to 4 colleges side by side.</li>
        <li>Try "what if" changes and watch every number move.</li>
        <li>Free. No account. Your answers stay on this device.</li>
      </ul>
      <div class="hero-example" aria-label="Example comparison">
        <p class="hero-example-label">A real example from the app</p>
        <p class="hero-example-title">University of Minnesota Twin Cities, Economics</p>
        <div class="hero-example-grid">
          <div><span>Total borrowed</span><strong>$39,008</strong></div>
          <div><span>Repaid with interest</span><strong>$49,749</strong></div>
          <div><span>Suggested each month</span><strong>$1,237</strong></div>
        </div>
        <p class="hero-example-foot">Family income $48,000 a year and parent contribution $2,500 a year. Verdict: Tight, because the payment is 20% of starting pay.</p>
      </div>
    </div>
    <form class="card setup-form" id="setup-form" novalidate>
      <h2>Tell us about you</h2>
      <p class="hint">Four quick answers. You can change any of them later.</p>
      ${app.shareError ? `<p class="form-error" role="alert" data-testid="share-error">${esc(app.shareError)}</p>` : ''}
      <div class="field">
        <label for="f-state">Home state</label>
        <select id="f-state" name="state" autocomplete="address-level1">
          <option value="">Choose your state</option>
          ${stateOptions}
        </select>
        <p class="field-hint">We show colleges in this state.</p>
      </div>
      <div class="field">
        <label for="f-income">Family income per year</label>
        <div class="money-row">
          <span class="money-prefix">$</span>
          <input id="f-income" name="income" type="number" inputmode="numeric" min="0" max="1000000" step="1000" value="${income}" />
          <span class="money-suffix">a year</span>
        </div>
        <input type="range" id="f-income-range" min="0" max="250000" step="1000" value="${Math.min(income, 250000)}" aria-label="Family income per year slider" />
        <p class="field-hint">Before taxes, for everyone who supports you. A rough estimate is fine.</p>
      </div>
      <div class="field">
        <label for="f-major">Intended major</label>
        <input id="f-major" name="major" type="text" list="major-list" value="${esc(majorLabel(p.major))}" autocomplete="off" autocapitalize="words" />
        <datalist id="major-list">${majorOptions}</datalist>
        <p class="field-hint">Start typing and pick from the list, or type your own subject.</p>
      </div>
      <fieldset class="field">
        <legend>Degree type</legend>
        <div class="seg seg--wide" role="radiogroup" aria-label="Degree type">
          <button type="button" class="seg-btn ${app.form.degreeType === 'bachelors' ? 'is-active' : ''}" role="radio" aria-checked="${app.form.degreeType === 'bachelors'}" data-action="degree" data-degree="bachelors">Bachelor's</button>
          <button type="button" class="seg-btn ${app.form.degreeType === 'masters' ? 'is-active' : ''}" role="radio" aria-checked="${app.form.degreeType === 'masters'}" data-action="degree" data-degree="masters">Master's</button>
        </div>
        <p class="field-hint">A bachelor's takes about 4 years. A master's comes after a bachelor's.</p>
      </fieldset>
      <p class="form-error" id="setup-error" role="alert" hidden></p>
      <button type="submit" class="btn btn--primary btn--wide" data-testid="setup-submit">Find colleges in <span id="setup-state-name">${p.state ? esc(stateName(p.state)) : 'my state'}</span></button>
      <p class="privacy">CollegeFit keeps your answers in this browser only. They go nowhere except the GradBuddy Plan API calls needed to build your plans.</p>
    </form>
  </section>`;
}

function updateDegreeButtons(): void {
  root.querySelectorAll<HTMLElement>('[data-action="degree"]').forEach((button) => {
    const active = button.dataset.degree === app.form.degreeType;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-checked', active ? 'true' : 'false');
  });
}

function handleSetupSubmit(event: Event): void {
  event.preventDefault();
  const form = document.getElementById('setup-form') as HTMLFormElement | null;
  if (!form) return;
  const stateEl = form.querySelector<HTMLSelectElement>('#f-state');
  const incomeEl = form.querySelector<HTMLInputElement>('#f-income');
  const majorEl = form.querySelector<HTMLInputElement>('#f-major');
  const errorEl = form.querySelector<HTMLElement>('#setup-error');
  if (!stateEl || !incomeEl || !majorEl || !errorEl) return;

  const errors: string[] = [];
  const stateCode = stateEl.value.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(stateCode)) errors.push('Choose your home state.');

  const incomeText = incomeEl.value.trim();
  const incomeRaw = Number(incomeText);
  const income = Number.isFinite(incomeRaw) ? Math.min(MAX_INCOME, Math.max(0, Math.round(incomeRaw))) : NaN;
  if (incomeText === '' || !Number.isFinite(income)) errors.push('Enter your family income per year. A rough estimate is fine.');

  const major = normalizeMajor(majorEl.value);
  if (!major) errors.push('Type the major you want to study.');

  if (errors.length > 0) {
    errorEl.hidden = false;
    errorEl.innerHTML = errors.map(esc).join('<br>');
    return;
  }
  errorEl.hidden = true;

  const stateChanged = stateCode !== app.state.profile.state;
  app.state.profile = { state: stateCode, familyIncome: income, major, degreeType: app.form.degreeType };
  if (stateChanged) {
    app.state.picks = [];
    app.results.clear();
    app.everRan = false;
    app.colleges = [];
    app.collegesSource = 'none';
    app.collegesMeta = null;
    app.collegesError = null;
  }
  app.filters.search = '';
  app.pickNotice = null;
  app.notice = null;
  app.shareError = null;
  app.shareLink = null;
  app.view = 'colleges';
  saveState(app.state);
  render();
  if (app.colleges.length === 0) void loadColleges();
}

/* ------------------------------------------------------------------ */
/* Colleges view                                                        */
/* ------------------------------------------------------------------ */

async function loadColleges(): Promise<void> {
  const stateCode = app.state.profile.state;
  app.collegesLoading = true;
  app.collegesError = null;
  if (app.view === 'colleges') render();
  try {
    const list = await getColleges(stateCode);
    if (app.state.profile.state !== stateCode) return;
    app.colleges = list;
    app.collegesSource = 'live';
    app.collegesMeta = null;
  } catch (error) {
    if (app.state.profile.state !== stateCode) return;
    const fallback = await getSampleColleges(stateCode);
    if (fallback) {
      app.colleges = fallback.colleges;
      app.collegesSource = 'sample';
      app.collegesMeta = fallback.meta;
    } else {
      app.colleges = [];
      app.collegesSource = 'none';
      app.collegesError =
        error instanceof GradBuddyError && !error.unavailable
          ? error.message
          : `We could not reach the GradBuddy Plan API to load colleges in ${stateName(stateCode)}, and there is no saved list for this state.`;
    }
  }
  app.collegesLoading = false;
  if (app.view === 'colleges') render();
}

function renderColleges(): string {
  const p = app.state.profile;
  const degreeText = degreeShortLabel(p.degreeType).toLowerCase();
  const head = `<section class="view-head">
    <p class="eyebrow">Step 2 of 3</p>
    <h1>Colleges in ${esc(stateName(p.state))}</h1>
    <p class="lead">Pick 2 to 4 colleges to compare. Showing ${p.degreeType === 'bachelors' ? "bachelor's" : "master's"} programs for ${esc(majorLabel(p.major))}.</p>
    <div class="chips">${profileChips()}<button type="button" class="chip chip--action" data-action="edit-profile">Edit answers</button></div>
  </section>`;

  if (app.collegesLoading) {
    return `${head}<div class="card state-panel" data-testid="colleges-loading" role="status"><span class="spinner" aria-hidden="true"></span><div><strong>Loading ${esc(degreeText)} colleges from GradBuddy…</strong><p class="hint">This takes a moment.</p></div></div>`;
  }

  if (app.collegesError) {
    return `${head}<div class="card state-panel state-panel--error" data-testid="colleges-error" role="alert">
      <div><h2>We could not load colleges</h2><p>${esc(app.collegesError)}</p></div>
      <div class="state-actions">
        <button type="button" class="btn btn--primary" data-action="retry-colleges">Try again</button>
        ${p.state !== 'MN' ? '<button type="button" class="btn btn--outline" data-action="show-mn-sample">Look at Minnesota with the saved sample</button>' : ''}
        <button type="button" class="btn btn--quiet" data-action="edit-profile">Edit answers</button>
      </div>
    </div>`;
  }

  const sampleBanner =
    app.collegesSource === 'sample'
      ? `<div class="banner banner--sample" data-testid="sample-banner" role="status">
          <div><strong>Saved sample, not live.</strong> The live GradBuddy API could not be reached. Showing the ${esc(stateName(p.state))} college list saved on ${esc(formatSnapshotDate(app.collegesMeta?.captured_at))}.</div>
          <button type="button" class="btn btn--outline btn--small" data-action="retry-colleges">Try the live API again</button>
        </div>`
      : '';

  return `${head}${sampleBanner}
    <div class="list-controls">
      <div class="search-box">
        <label class="sr-only" for="college-search">Search colleges</label>
        <input id="college-search" type="search" placeholder="Search by college or city" value="${esc(app.filters.search)}" autocomplete="off" />
      </div>
      <div class="seg" role="group" aria-label="Filter by type">
        <button type="button" class="seg-btn ${app.filters.sector === 'all' ? 'is-active' : ''}" data-action="sector" data-sector="all" aria-pressed="${app.filters.sector === 'all'}">All</button>
        <button type="button" class="seg-btn ${app.filters.sector === 'public' ? 'is-active' : ''}" data-action="sector" data-sector="public" aria-pressed="${app.filters.sector === 'public'}">Public</button>
        <button type="button" class="seg-btn ${app.filters.sector === 'private' ? 'is-active' : ''}" data-action="sector" data-sector="private" aria-pressed="${app.filters.sector === 'private'}">Private</button>
      </div>
    </div>
    <p class="list-meta" id="college-count" role="status"></p>
    <div id="college-list" class="college-list"></div>
    <div id="pick-bar" class="pick-bar"></div>`;
}

function filteredColleges(): College[] {
  const degree = app.state.profile.degreeType;
  const query = app.filters.search.trim().toLowerCase();
  return app.colleges
    .filter((college) => offersDegree(college, degree))
    .filter((college) => app.filters.sector === 'all' || college.sector.trim().toLowerCase() === app.filters.sector)
    .filter((college) => {
      if (!query) return true;
      return `${college.name} ${college.short_name} ${college.city} ${college.alias ?? ''}`.toLowerCase().includes(query);
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

function renderCollegeListRegion(): void {
  const listEl = document.getElementById('college-list');
  if (!listEl) return;
  root.querySelectorAll<HTMLElement>('[data-action="sector"]').forEach((button) => {
    const active = button.dataset.sector === app.filters.sector;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
  const items = filteredColleges();
  const countEl = document.getElementById('college-count');
  if (countEl) {
    countEl.textContent = items.length
      ? `Showing ${items.length} ${items.length === 1 ? 'college' : 'colleges'}`
      : 'No colleges found';
  }
  listEl.innerHTML = items.length
    ? items.map(renderCollegeItem).join('')
    : `<div class="card state-panel"><div><strong>No colleges match your search.</strong><p class="hint">Try a shorter name, or clear the search and the filter.</p></div></div>`;
  renderPickBar();
}

function renderCollegeItem(college: College): string {
  const index = app.state.picks.findIndex((pick) => pick.unit_id === college.unit_id);
  const picked = index >= 0;
  const full = !picked && app.state.picks.length >= MAX_PICKS;
  return `<article class="college ${picked ? 'is-picked' : ''}" data-college-id="${esc(college.unit_id)}">
    <div class="college-main">
      <h3>${esc(college.name)}</h3>
      <p class="college-meta">${esc(college.city)} · ${esc(sectorLabel(college.sector))} · ${esc(degreeList(college.degrees))}</p>
    </div>
    <button type="button" class="btn ${picked ? 'btn--picked' : 'btn--outline'} btn--small" data-action="toggle-pick" data-id="${esc(college.unit_id)}" aria-pressed="${picked ? 'true' : 'false'}" ${full ? 'disabled' : ''}>${picked ? `Added · ${index + 1}` : 'Add'}</button>
  </article>`;
}

function degreeList(degrees: string[]): string {
  const labels = degrees
    .filter((degree) => degree === 'bachelors' || degree === 'masters' || degree === 'associates')
    .map((degree) => (degree === 'bachelors' ? "Bachelor's" : degree === 'masters' ? "Master's" : "Associate's"));
  return labels.length ? labels.join(', ') : 'Other programs';
}

function renderPickBar(): void {
  const bar = document.getElementById('pick-bar');
  if (!bar) return;
  const count = app.state.picks.length;
  const hint =
    app.pickNotice ??
    (count < MIN_PICKS
      ? `Pick at least ${MIN_PICKS} colleges to compare.`
      : count >= MAX_PICKS
        ? `You have ${MAX_PICKS} colleges. That is the most you can compare.`
        : 'Ready to compare. You can add more, up to four.');
  bar.innerHTML = `<div class="pick-bar-inner">
    <div>
      <span class="pick-count" id="pick-count">${count} of ${MAX_PICKS} selected</span>
      <span class="pick-hint" id="pick-notice" role="status">${esc(hint)}</span>
    </div>
    <button type="button" class="btn btn--primary" data-action="see-plans" data-testid="see-plans" ${count < MIN_PICKS ? 'disabled' : ''}>See my plans</button>
  </div>`;
}

function profileChips(): string {
  const p = app.state.profile;
  return [stateName(p.state), `${fmtMoney(p.familyIncome)} a year`, majorLabel(p.major), degreeShortLabel(p.degreeType)]
    .map((text) => `<span class="chip">${esc(text)}</span>`)
    .join('');
}

/* ------------------------------------------------------------------ */
/* Compare view                                                         */
/* ------------------------------------------------------------------ */

function openCompare(): void {
  app.view = 'compare';
  app.shareLink = null;
  app.shareCopied = false;
  app.pickNotice = null;
  saveState(app.state);
  render();
  setBusy(true);
  void runPlans();
}

function renderCompare(): string {
  return `<section class="view-head">
    <p class="eyebrow">Step 3 of 3</p>
    <h1>What these colleges would cost you</h1>
    <p class="lead">Ranked from most to least affordable. Change one thing under "What if" and every plan runs again, showing what moved.</p>
    <div class="chips">${profileChips()}<button type="button" class="chip chip--action" data-action="edit-profile">Edit answers</button></div>
  </section>
  <div class="compare-grid">
    ${renderWhatIfPanel()}
    <div id="cards-region" class="cards-region">${renderSkeletonCards()}</div>
  </div>`;
}

function renderWhatIfPanel(): string {
  const p = app.state.profile;
  const w = app.state.whatIf;
  const income = Math.round(p.familyIncome);
  const parent = Math.round(w.parentContribution);
  const saving = Math.round(w.monthlySaving);
  const housingOptions = HOUSING_CHOICES.map(
    (choice) => `<option value="${choice}" ${choice === w.housing ? 'selected' : ''}>${esc(housingLabel(choice))}</option>`
  ).join('');
  return `<aside class="card whatif" id="whatif-panel" aria-label="What if panel">
    <div class="whatif-head">
      <h2>What if…</h2>
      <button type="button" class="btn btn--quiet btn--small" data-action="reset-whatif">Reset</button>
    </div>
    <p class="hint">Change one thing. Every plan runs again and shows what moved.</p>
    <div class="field field--compact">
      <label for="w-income">Family income per year</label>
      <div class="money-row money-row--compact"><span class="money-prefix">$</span><input id="w-income" type="number" inputmode="numeric" min="0" max="1000000" step="1000" value="${income}" /></div>
      <input type="range" id="w-income-range" min="0" max="250000" step="1000" value="${Math.min(income, 250000)}" aria-label="Family income per year slider" />
    </div>
    <div class="field field--compact">
      <label for="w-parent">Parent contribution per year</label>
      <div class="money-row money-row--compact"><span class="money-prefix">$</span><input id="w-parent" type="number" inputmode="numeric" min="0" max="1000000" step="250" value="${parent}" /></div>
      <input type="range" id="w-parent-range" min="0" max="30000" step="250" value="${Math.min(parent, 30000)}" aria-label="Parent contribution per year slider" />
      <p class="field-hint">What your family can pay each year.</p>
    </div>
    <div class="field field--compact">
      <label for="w-saving">Monthly saving while studying</label>
      <div class="money-row money-row--compact"><span class="money-prefix">$</span><input id="w-saving" type="number" inputmode="numeric" min="0" max="100000" step="25" value="${saving}" /></div>
      <input type="range" id="w-saving-range" min="0" max="1000" step="25" value="${Math.min(saving, 1000)}" aria-label="Monthly saving while studying slider" />
      <p class="field-hint">From a part-time or summer job.</p>
    </div>
    <div class="field field--compact">
      <label for="w-housing">Housing</label>
      <select id="w-housing">${housingOptions}</select>
      <p class="field-hint">On campus, off campus, or with family.</p>
    </div>
    <p class="whatif-status" id="whatif-status" role="status" aria-live="polite"></p>
  </aside>`;
}

function renderSkeletonCards(): string {
  return `<div class="card plan-card plan-card--loading" data-testid="plan-loading" role="status">
    <div class="skeleton-line skeleton-line--title"></div>
    <div class="skeleton-grid">${'<div class="skeleton-block"></div>'.repeat(5)}</div>
    <div class="skeleton-line"></div>
    <div class="skeleton-line skeleton-line--short"></div>
    <p class="loading-text">Building your plans with the GradBuddy Plan API…</p>
  </div>`;
}

function buildPerson(college: College): PlanPerson {
  const p = app.state.profile;
  const w = app.state.whatIf;
  const person: PlanPerson = {
    college: college.unit_id,
    major: p.major,
    degree_type: p.degreeType,
    state: p.state,
    family_income: Math.round(p.familyIncome),
    parent_contribution: Math.round(w.parentContribution),
    student_employment_contribution: monthlySavingToYearly(w.monthlySaving),
  };
  if (w.housing !== 'default') person.housing = w.housing;
  return person;
}

async function evaluateCollege(college: College): Promise<CardResult> {
  if (!app.apiDown) {
    try {
      const data = await getPlan(buildPerson(college));
      return { college, status: 'ready', summary: summarizePlan(data, college), source: 'live' };
    } catch (error) {
      if (error instanceof GradBuddyError && !error.unavailable) {
        return {
          college,
          status: 'error',
          error: { message: error.message, field: error.field, closest: error.closest, validation: true },
        };
      }
      app.apiDown = true;
    }
  }
  const sample = await findSamplePlan(college.unit_id, app.state);
  if (sample) {
    return {
      college,
      status: 'ready',
      summary: summarizePlan(sample.response, college),
      source: 'sample',
      sample: {
        meta: sample.meta,
        exact: sample.exact,
        sampleIncome: sample.sampleIncome,
        sampleParent: sample.sampleParent,
        sampleSaving: sample.sampleSaving,
      },
    };
  }
  return {
    college,
    status: 'error',
    error: {
      message: 'The live GradBuddy API could not be reached, and there is no saved sample for this college, major and degree. Check your connection, then try again.',
      closest: [],
      validation: false,
    },
  };
}

function currentSummaryMap(): Map<string, PlanSummary> {
  const map = new Map<string, PlanSummary>();
  for (const [id, result] of app.results) {
    if (result.status === 'ready' && result.summary) map.set(id, result.summary);
  }
  return map;
}

async function runPlans(options: { previous?: Map<string, PlanSummary> } = {}): Promise<void> {
  const token = ++app.runToken;
  const picks = app.state.picks.slice(0, MAX_PICKS);
  const previous = options.previous ?? null;
  app.updating = true;
  setBusy(true);

  const outcomes = await Promise.all(picks.map((college) => evaluateCollege(college)));
  if (token !== app.runToken) return;

  const next = new Map<string, CardResult>();
  picks.forEach((college, index) => {
    const item: CardResult = { ...outcomes[index], college };
    if (item.status === 'ready' && item.summary && previous) {
      const delta = diffSummaries(previous.get(college.unit_id), item.summary);
      if (delta.any) item.delta = delta;
    }
    next.set(college.unit_id, item);
  });

  app.results = next;
  app.updating = false;
  app.everRan = true;
  app.savedAt = new Date().toISOString();
  saveState(app.state);
  setBusy(false);
  if (app.view === 'compare') renderCardsRegion();
}

function setBusy(busy: boolean): void {
  const region = document.getElementById('cards-region');
  if (region) {
    region.classList.toggle('is-updating', busy);
    region.setAttribute('aria-busy', busy ? 'true' : 'false');
  }
  const progress = document.getElementById('cards-progress');
  if (progress) progress.hidden = !busy;
  const status = document.getElementById('whatif-status');
  if (status) status.textContent = busy ? 'Updating plans…' : app.everRan ? 'Plans updated.' : '';
}

function scheduleRun(delay = 600): void {
  window.clearTimeout(runTimer);
  const previous = currentSummaryMap();
  setBusy(true);
  const status = document.getElementById('whatif-status');
  if (status) status.textContent = 'Updating plans…';
  runTimer = window.setTimeout(() => {
    void runPlans({ previous });
  }, delay);
}

function timeLabel(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

function renderCardsRegion(): void {
  const region = document.getElementById('cards-region');
  if (!region) return;
  const results = app.state.picks
    .map((college) => app.results.get(college.unit_id))
    .filter((result): result is CardResult => !!result);

  if (results.length === 0) {
    region.innerHTML = renderSkeletonCards();
    return;
  }

  const ranked = rankByAffordability(
    results
      .filter((result) => result.status === 'ready' && result.summary)
      .map((result) => ({ result, summary: result.summary as PlanSummary }))
  );
  const errors = results.filter((result) => result.status === 'error');
  const anySample = results.some((result) => result.source === 'sample');
  const savedText = app.savedAt ? `Saved on this device · ${timeLabel(app.savedAt)}` : 'Saved on this device';

  const html = `<div class="actions-bar">
      <div class="actions-info">
        <span class="saved-note" data-testid="saved-note">${esc(savedText)}</span>
        <span class="source-note" data-testid="source-note">${anySample ? 'Saved sample data' : 'Live GradBuddy data'}</span>
        <button type="button" class="btn btn--quiet btn--small" data-action="back-to-colleges">Change colleges</button>
      </div>
      <div class="actions-buttons">
        <button type="button" class="btn btn--outline btn--small" data-action="copy-share">Copy share link</button>
        <button type="button" class="btn btn--primary btn--small" data-action="print">Print for parents</button>
      </div>
    </div>
    <div class="progress" id="cards-progress" ${app.updating ? '' : 'hidden'}><span></span></div>
    ${app.notice ? `<p class="notice" role="status">${esc(app.notice)}</p>` : ''}
    ${app.shareLink ? renderSharePanel() : ''}
    ${anySample ? renderSampleBanner(results) : ''}
    ${ranked.length ? renderRanking(ranked) : ''}
    <div class="plan-list">
      ${ranked.map((entry, index) => renderPlanCard(entry.result, index + 1, entry.summary)).join('')}
      ${errors.map((result) => renderErrorCard(result)).join('')}
    </div>`;

  region.innerHTML = html;
  const progress = document.getElementById('cards-progress');
  if (progress) progress.hidden = !app.updating;
  const status = document.getElementById('whatif-status');
  if (status) status.textContent = app.updating ? 'Updating plans…' : app.everRan ? 'Plans updated.' : '';
}

function renderSharePanel(): string {
  return `<div class="share-panel" data-testid="share-panel">
    <label for="share-link">Your share link</label>
    <div class="share-row">
      <input id="share-link" type="text" readonly value="${esc(app.shareLink ?? '')}" data-testid="share-link" />
      <button type="button" class="btn btn--primary btn--small" data-action="copy-share-text">Copy</button>
    </div>
    <p class="hint" id="share-copy-status">${app.shareCopied ? 'Copied to your clipboard. ' : ''}Anyone with this link can see the numbers you entered. It opens this comparison on their device.</p>
  </div>`;
}

function renderSampleBanner(results: CardResult[]): string {
  const sample = results.find((result) => result.sample)?.sample;
  if (!sample) return '';
  return `<div class="banner banner--sample" data-testid="sample-banner" role="status">
    <div><strong>Saved sample, not live.</strong> The live GradBuddy API could not be reached, so these are real GradBuddy answers saved on ${esc(formatSnapshotDate(sample.meta.captured_at))} for ${esc(stateName(sample.meta.state))}, ${esc(majorLabel(sample.meta.major))}, ${esc(sample.meta.degree_type === 'masters' ? "master's" : "bachelor's")} degree, family income ${fmtMoney(sample.meta.family_income)} a year and parent contribution ${fmtMoney(sample.sampleParent)} a year.</div>
    <button type="button" class="btn btn--outline btn--small" data-action="retry-live">Try the live API again</button>
  </div>`;
}

function verdictBadge(tier: VerdictTier, testId = 'verdict'): string {
  return `<span class="badge badge--${tier}" data-testid="${testId}" data-verdict="${tier}" title="${esc(VERDICTS[tier].description)}">${VERDICTS[tier].label}</span>`;
}

function renderRanking(ranked: { result: CardResult; summary: PlanSummary }[]): string {
  const items = ranked
    .map((entry, index) => {
      const college = entry.result.college;
      return `<li class="ranking-item" data-testid="ranking-item" data-college-id="${esc(college.unit_id)}">
        <span class="rank-num" aria-hidden="true">${index + 1}</span>
        <div class="ranking-main">
          <div class="ranking-title">
            <strong>${esc(college.short_name || college.name)}</strong>
            ${verdictBadge(entry.summary.verdict.tier)}
            ${entry.result.source === 'sample' ? '<span class="tag tag--sample">Saved sample</span>' : ''}
          </div>
          <p class="ranking-reason" data-testid="ranking-reason">${esc(oneLineReason(entry.summary))}</p>
        </div>
      </li>`;
    })
    .join('');
  return `<section class="card ranking" data-testid="ranking" aria-label="Affordability ranking">
    <div class="ranking-head">
      <h2>From most to least affordable</h2>
      <span class="ranking-note">Ranked by the payment as a share of starting pay.</span>
    </div>
    <ol class="ranking-list">${items}</ol>
  </section>`;
}

function renderPlanCard(result: CardResult, rank: number, summary: PlanSummary): string {
  const college = result.college;
  const n = summary.numbers;
  const delta = result.delta;
  const total = app.state.picks.length;

  const deltaChip = (key: 'borrowed' | 'repaid' | 'monthlyPayment' | 'moneyLeft' | 'startingSalary', mode: 'down' | 'up' | 'neutral'): string => {
    const value = delta ? delta[key] : null;
    if (value === null || value === undefined || value === 0) return '';
    let tone = 'flat';
    if (mode === 'down') tone = value < 0 ? 'good' : 'bad';
    if (mode === 'up') tone = value > 0 ? 'good' : 'bad';
    return `<span class="delta delta--${tone}" data-testid="delta-${key}">${fmtSignedMoney(value)} vs before</span>`;
  };

  const metrics: { key: string; label: string; value: string; note: string; delta: string }[] = [
    {
      key: 'borrowed',
      label: 'Total borrowed',
      value: fmtMoney(n.totalBorrowed),
      note: 'Over the whole degree',
      delta: deltaChip('borrowed', 'down'),
    },
    {
      key: 'repaid',
      label: 'Total repaid with interest',
      value: fmtMoney(n.totalRepaid),
      note: n.interest !== null ? `Includes ${fmtMoney(n.interest)} of interest` : '',
      delta: deltaChip('repaid', 'down'),
    },
    {
      key: 'payment',
      label: n.paymentLabel,
      value: fmtMoney(n.monthlyPayment),
      note: n.payShare !== null ? `${fmtPercent(n.payShare)} of starting pay each month` : '',
      delta: deltaChip('monthlyPayment', 'down'),
    },
    {
      key: 'salary',
      label: 'Starting salary',
      value: fmtMoney(n.startingSalary),
      note: `${majorLabel(app.state.profile.major)} graduates, first year`,
      delta: deltaChip('startingSalary', 'neutral'),
    },
    {
      key: 'left',
      label: 'Money left each month',
      value: fmtMoney(n.moneyLeft),
      note: 'From starting pay, before tax',
      delta: deltaChip('moneyLeft', 'up'),
    },
  ];

  const metricHtml = metrics
    .map(
      (metric) => `<div class="metric" data-metric="${metric.key}">
        <span class="metric-label">${esc(metric.label)}</span>
        <span class="metric-value">${esc(metric.value)}</span>
        ${metric.delta}
        ${metric.note ? `<span class="metric-note">${esc(metric.note)}</span>` : ''}
      </div>`
    )
    .join('');

  const link = safeHref(summary.linkUrl);
  const verdictChanged = delta?.verdictChanged && delta.verdictFrom && delta.verdictTo;

  return `<article class="card plan-card" data-testid="plan-card" data-college-id="${esc(college.unit_id)}" data-source="${esc(result.source)}" data-verdict="${summary.verdict.tier}">
    <header class="plan-head">
      <span class="plan-rank" aria-label="Rank ${rank} of ${total}">${rank}</span>
      <div class="plan-title">
        <h3>${esc(college.name)}</h3>
        <p class="plan-sub">${esc(college.city)}${college.state ? `, ${esc(college.state)}` : ''} · ${esc(sectorLabel(college.sector))} · Ranked ${rank} of ${total}</p>
      </div>
      <div class="plan-badges">
        ${verdictBadge(summary.verdict.tier)}
        ${result.source === 'sample' ? '<span class="tag tag--sample">Saved sample</span>' : ''}
      </div>
    </header>
    <p class="plan-title-line" data-testid="plan-title">${esc(summary.title)}</p>
    ${verdictChanged ? `<p class="verdict-change" data-testid="verdict-change">Verdict changed: ${VERDICTS[delta!.verdictFrom as VerdictTier].label} to ${VERDICTS[delta!.verdictTo as VerdictTier].label}.</p>` : ''}
    <div class="metrics">${metricHtml}</div>
    ${result.sample && !result.sample.exact ? `<p class="sample-note" data-testid="sample-note">${esc(sampleMismatchNote(result.sample))}</p>` : ''}
    <div class="plan-why">
      <p class="plan-lead">${esc(summary.lead)}</p>
      ${
        summary.details.length
          ? `<ul class="plan-details">${summary.details.map((line) => `<li>${esc(line)}</li>`).join('')}</ul>`
          : ''
      }
    </div>
    ${
      summary.fixes.length
        ? `<div class="fixes">
            <h4>What would make this work</h4>
            <ul class="fix-list">
              ${summary.fixes
                .map(
                  (fix) => `<li class="fix">
                    <div class="fix-head"><strong>${esc(fix.title)}</strong>${fix.amount ? `<span class="fix-amount">${esc(fix.amount)}</span>` : ''}</div>
                    <p>${esc(fix.body)}</p>
                  </li>`
                )
                .join('')}
            </ul>
          </div>`
        : ''
    }
    ${
      n.loans.length
        ? `<p class="plan-loans"><strong>Loans in this plan:</strong> ${n.loans.map((loan) => `${esc(loan.name)} ${fmtMoney(loan.borrowed)}`).join(' · ')}</p>`
        : ''
    }
    <footer class="plan-foot">
      ${link ? `<a class="btn btn--outline btn--small" href="${esc(link)}" target="_blank" rel="noopener noreferrer" data-testid="gradbuddy-link">Open this plan on GradBuddy</a>` : ''}
      ${result.source === 'sample' ? '<span class="tag tag--sample">Saved sample, not live</span>' : '<span class="tag tag--live">Live GradBuddy answer</span>'}
    </footer>
  </article>`;
}

function sampleMismatchNote(sample: SampleInfo): string {
  const parts = [
    `family income ${fmtMoney(sample.sampleIncome)} a year`,
    `parent contribution ${fmtMoney(sample.sampleParent)} a year`,
  ];
  if (sample.sampleSaving > 0) parts.push(`${fmtMoney(sample.sampleSaving)} a year from student work`);
  return `Saved sample: GradBuddy worked this plan out for ${parts.join(' and ')}. Your What-if change needs the live API, so these numbers did not move.`;
}

function renderErrorCard(result: CardResult): string {
  const college = result.college;
  const error = result.error;
  if (!error) return '';
  const closest = error.closest.slice(0, 6);
  return `<article class="card plan-card plan-card--error" data-testid="plan-card" data-college-id="${esc(college.unit_id)}" data-source="error">
    <header class="plan-head">
      <span class="plan-rank" aria-hidden="true">!</span>
      <div class="plan-title">
        <h3>${esc(college.name)}</h3>
        <p class="plan-sub">${esc(college.city)}${college.state ? `, ${esc(college.state)}` : ''} · ${esc(sectorLabel(college.sector))}</p>
      </div>
      <div class="plan-badges"><span class="badge badge--error">Needs a fix</span></div>
    </header>
    <p class="plan-lead" data-testid="error-message">${esc(error.message)}</p>
    ${
      closest.length
        ? `<p class="hint">Closest valid values: ${closest
            .map((value) => `<button type="button" class="chip chip--action" data-action="use-closest" data-value="${esc(value)}">${esc(value)}</button>`)
            .join(' ')}</p>`
        : ''
    }
    <div class="error-actions">
      ${error.validation ? '<button type="button" class="btn btn--outline btn--small" data-action="edit-profile">Edit my answers</button>' : ''}
      <button type="button" class="btn btn--primary btn--small" data-action="retry-card">Try again</button>
    </div>
  </article>`;
}

/* ------------------------------------------------------------------ */
/* What-if helpers                                                      */
/* ------------------------------------------------------------------ */

type WhatIfKey = 'income' | 'parent' | 'saving';

const WHAT_IF_INPUTS: Record<string, { key: WhatIfKey; partner: string }> = {
  'w-income': { key: 'income', partner: 'w-income-range' },
  'w-income-range': { key: 'income', partner: 'w-income' },
  'w-parent': { key: 'parent', partner: 'w-parent-range' },
  'w-parent-range': { key: 'parent', partner: 'w-parent' },
  'w-saving': { key: 'saving', partner: 'w-saving-range' },
  'w-saving-range': { key: 'saving', partner: 'w-saving' },
};

function clampWhatIf(key: WhatIfKey, value: number): number {
  if (key === 'income') return Math.min(MAX_INCOME, Math.max(0, Math.round(value)));
  if (key === 'parent') return Math.min(MAX_PARENT_CONTRIBUTION, Math.max(0, Math.round(value)));
  return Math.min(MAX_MONTHLY_SAVING, Math.max(0, Math.round(value)));
}

function whatIfValue(key: WhatIfKey): number {
  if (key === 'income') return app.state.profile.familyIncome;
  if (key === 'parent') return app.state.whatIf.parentContribution;
  return app.state.whatIf.monthlySaving;
}

function applyWhatIf(key: WhatIfKey, value: number): void {
  if (key === 'income') app.state.profile.familyIncome = value;
  else if (key === 'parent') app.state.whatIf.parentContribution = value;
  else app.state.whatIf.monthlySaving = value;
  saveState(app.state);
}

function resetWhatIf(): void {
  const previous = currentSummaryMap();
  app.state.whatIf = { parentContribution: 0, monthlySaving: 0, housing: 'default' };
  saveState(app.state);
  render();
  renderCardsRegion();
  setBusy(true);
  void runPlans({ previous });
}

/* ------------------------------------------------------------------ */
/* Sharing, printing, resetting                                         */
/* ------------------------------------------------------------------ */

async function onCopyShare(): Promise<void> {
  app.shareLink = shareUrl(window.location.origin + window.location.pathname, app.state);
  let copied = false;
  try {
    await navigator.clipboard.writeText(app.shareLink);
    copied = true;
  } catch {
    copied = false;
  }
  app.shareCopied = copied;
  renderCardsRegion();
  const input = document.getElementById('share-link') as HTMLInputElement | null;
  if (input) {
    input.focus();
    input.select();
  }
}

async function copyShareText(): Promise<void> {
  const input = document.getElementById('share-link') as HTMLInputElement | null;
  const status = document.getElementById('share-copy-status');
  if (!input) return;
  input.select();
  let copied = false;
  try {
    await navigator.clipboard.writeText(input.value);
    copied = true;
  } catch {
    try {
      copied = document.execCommand('copy');
    } catch {
      copied = false;
    }
  }
  if (status) {
    status.textContent = copied
      ? 'Copied to your clipboard. Anyone with this link can see the numbers you entered.'
      : 'Select the link above and copy it. Anyone with this link can see the numbers you entered.';
  }
}

function onPrint(): void {
  const results = app.state.picks
    .map((college) => app.results.get(college.unit_id))
    .filter((result): result is CardResult => !!result);
  const rows: PrintRow[] = rankByAffordability(
    results
      .filter((result) => result.status === 'ready' && result.summary)
      .map((result) => ({
        college: result.college,
        summary: result.summary as PlanSummary,
        source: (result.source ?? 'live') as 'live' | 'sample',
      }))
  );
  const errors = results
    .filter((result) => result.status === 'error')
    .map((result) => ({ college: result.college, message: result.error?.message ?? 'No plan was returned.' }));
  const sampleResult = results.find((result) => result.sample);
  printRoot.innerHTML = buildPrintHtml({
    state: app.state,
    rows,
    errors,
    generatedAt: new Date(),
    usedSample: results.some((result) => result.source === 'sample'),
    sampleCapturedAt: sampleResult?.sample ? formatSnapshotDate(sampleResult.sample.meta.captured_at) : undefined,
  });
  window.print();
}

function startOver(): void {
  window.clearTimeout(runTimer);
  app.runToken += 1;
  clearState();
  app.state = structuredClone(DEFAULT_STATE);
  app.view = 'setup';
  app.form.degreeType = 'bachelors';
  app.filters = { search: '', sector: 'all' };
  app.colleges = [];
  app.collegesSource = 'none';
  app.collegesMeta = null;
  app.collegesLoading = false;
  app.collegesError = null;
  app.results = new Map();
  app.updating = false;
  app.everRan = false;
  app.apiDown = false;
  app.notice = null;
  app.shareError = null;
  app.shareLink = null;
  app.shareCopied = false;
  app.pickNotice = null;
  app.savedAt = null;
  render();
}

/* ------------------------------------------------------------------ */
/* Events                                                               */
/* ------------------------------------------------------------------ */

function onClick(event: MouseEvent): void {
  const target = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-action]');
  if (!target || target.hasAttribute('disabled')) return;
  const action = target.dataset.action;
  switch (action) {
    case 'degree': {
      const degree = target.dataset.degree as DegreeType;
      if (DEGREE_TYPES.includes(degree)) {
        app.form.degreeType = degree;
        updateDegreeButtons();
      }
      break;
    }
    case 'edit-profile': {
      app.form.degreeType = app.state.profile.degreeType;
      app.view = 'setup';
      render();
      break;
    }
    case 'start-over': {
      startOver();
      break;
    }
    case 'toggle-pick': {
      const id = target.dataset.id;
      const college = app.colleges.find((item) => item.unit_id === id);
      if (!college) break;
      const outcome = togglePick(app.state.picks, college);
      app.pickNotice = outcome.message;
      if (outcome.picks !== app.state.picks) {
        app.state.picks = outcome.picks;
        app.results.clear();
        app.everRan = false;
        saveState(app.state);
      }
      renderCollegeListRegion();
      break;
    }
    case 'sector': {
      const sector = target.dataset.sector;
      if (sector === 'all' || sector === 'public' || sector === 'private') {
        app.filters.sector = sector;
        app.pickNotice = null;
        renderCollegeListRegion();
      }
      break;
    }
    case 'see-plans': {
      if (app.state.picks.length >= MIN_PICKS) openCompare();
      break;
    }
    case 'retry-colleges': {
      void loadColleges();
      break;
    }
    case 'show-mn-sample': {
      app.state.profile.state = 'MN';
      app.state.picks = [];
      app.results.clear();
      app.everRan = false;
      app.filters.search = '';
      app.shareLink = null;
      saveState(app.state);
      render();
      void loadColleges();
      break;
    }
    case 'back-to-colleges': {
      app.view = 'colleges';
      app.pickNotice = null;
      render();
      if (app.colleges.length === 0) void loadColleges();
      break;
    }
    case 'retry-card':
    case 'retry-live': {
      app.apiDown = false;
      setBusy(true);
      void runPlans();
      break;
    }
    case 'use-closest': {
      const value = target.dataset.value;
      if (value) {
        app.state.profile.major = normalizeMajor(value);
        app.apiDown = false;
        saveState(app.state);
        setBusy(true);
        void runPlans();
      }
      break;
    }
    case 'reset-whatif': {
      resetWhatIf();
      break;
    }
    case 'copy-share': {
      void onCopyShare();
      break;
    }
    case 'copy-share-text': {
      void copyShareText();
      break;
    }
    case 'print': {
      onPrint();
      break;
    }
    default:
      break;
  }
}

function onInput(event: Event): void {
  const el = event.target as HTMLInputElement | HTMLSelectElement | null;
  if (!el || !el.id) return;

  if (el.id === 'college-search') {
    app.filters.search = (el as HTMLInputElement).value;
    app.pickNotice = null;
    renderCollegeListRegion();
    return;
  }
  if (el.id === 'f-income') {
    const range = document.getElementById('f-income-range') as HTMLInputElement | null;
    const value = Number((el as HTMLInputElement).value);
    if (range && (el as HTMLInputElement).value.trim() !== '' && Number.isFinite(value)) {
      range.value = String(Math.min(250000, Math.max(0, value)));
    }
    return;
  }
  if (el.id === 'f-income-range') {
    const number = document.getElementById('f-income') as HTMLInputElement | null;
    if (number) number.value = (el as HTMLInputElement).value;
    return;
  }

  const whatIf = WHAT_IF_INPUTS[el.id];
  if (whatIf) {
    const input = el as HTMLInputElement;
    if (input.value.trim() === '') return;
    const value = Number(input.value);
    if (!Number.isFinite(value)) return;
    const clamped = clampWhatIf(whatIf.key, value);
    applyWhatIf(whatIf.key, clamped);
    const partner = document.getElementById(whatIf.partner) as HTMLInputElement | null;
    if (partner) {
      if (input.type === 'range') partner.value = String(clamped);
      else partner.value = String(Math.min(Number(partner.max), clamped));
    }
    scheduleRun(600);
  }
}

function onChange(event: Event): void {
  const el = event.target as HTMLInputElement | HTMLSelectElement | null;
  if (!el || !el.id) return;
  if (el.id === 'f-state') {
    const label = document.getElementById('setup-state-name');
    if (label) label.textContent = el.value ? stateName(el.value) : 'my state';
    return;
  }
  if (el.id === 'w-housing') {
    const value = el.value as HousingChoice;
    if (HOUSING_CHOICES.includes(value) && value !== app.state.whatIf.housing) {
      app.state.whatIf.housing = value;
      saveState(app.state);
      scheduleRun(120);
    }
  }
}

function onFocusOut(event: Event): void {
  const el = event.target as HTMLInputElement | null;
  if (!el || !el.id) return;
  const whatIf = WHAT_IF_INPUTS[el.id];
  if (whatIf && el.type === 'number') {
    el.value = String(whatIfValue(whatIf.key));
  }
}

function onSubmit(event: Event): void {
  const form = event.target as HTMLFormElement | null;
  if (form && form.id === 'setup-form') handleSetupSubmit(event);
}
