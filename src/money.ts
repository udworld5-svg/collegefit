import type { PlanResponse } from './types';

/**
 * Money logic for CollegeFit. Everything here is pure so it can be unit tested
 * without a browser or a network.
 *
 * Verdict rule (our own, on top of the GradBuddy API outcome):
 *   - no plan  : the API outcome kind is "no-plan" (no repayment fits the budget).
 *   - fits     : a plan exists and the suggested monthly payment is 15% or less
 *                of the student's gross monthly starting pay.
 *   - tight    : a plan exists and the suggested payment is more than 15%.
 */

export const FITS_MAX_SHARE = 0.15;

export type VerdictTier = 'fits' | 'tight' | 'no-plan';

export interface VerdictInfo {
  tier: VerdictTier;
  label: string;
  description: string;
}

export const VERDICTS: Record<VerdictTier, VerdictInfo> = {
  fits: {
    tier: 'fits',
    label: 'Fits',
    description: 'A plan exists and the payment stays under 15% of starting pay.',
  },
  tight: {
    tier: 'tight',
    label: 'Tight',
    description: 'A plan exists, but the payment takes a big share of starting pay.',
  },
  'no-plan': {
    tier: 'no-plan',
    label: 'No plan',
    description: 'The loan payments would be more than starting pay can carry.',
  },
};

export interface PlanNumbers {
  collegeId: string;
  collegeName: string;
  city: string;
  totalBorrowed: number | null;
  totalRepaid: number | null;
  interest: number | null;
  monthlyPayment: number | null;
  paymentLabel: string;
  startingSalary: number | null;
  monthlyPay: number | null;
  moneyLeft: number | null;
  payShare: number | null;
  repayMonths: number | null;
  grantAid: number | null;
  costOfAttendance: number | null;
  loans: { name: string; borrowed: number }[];
}

export interface PlanSummary {
  isPlan: boolean;
  numbers: PlanNumbers;
  verdict: VerdictInfo;
  title: string;
  lead: string;
  details: string[];
  fixes: { title: string; body: string; amount?: string }[];
  linkUrl: string | null;
}

function toNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function summarizePlan(
  plan: PlanResponse,
  college: { unit_id: string; name: string; city?: string }
): PlanSummary {
  const kind = plan?.outcome?.kind ?? 'no-plan';
  const isPlan = kind === 'plan' && !!plan.outcome.result;
  const result = plan.outcome?.result ?? plan.lowest_fixed_payment?.result ?? plan.result ?? null;
  const headline = plan.headline;
  const lfp = plan.lowest_fixed_payment;

  const startingSalary =
    toNumber(plan.person?.starting_income) ??
    toNumber(plan.defaults?.salary?.amount) ??
    toNumber(result?.first_year_income);

  let totalBorrowed: number | null;
  let totalRepaid: number | null;
  let monthlyPayment: number | null;
  let paymentLabel: string;

  if (isPlan) {
    totalBorrowed = toNumber(result?.total_borrowed) ?? toNumber(headline?.total_borrowed);
    totalRepaid = toNumber(result?.total_cost);
    const firstMonthly = Array.isArray(result?.total_monthly_payments)
      ? toNumber(result?.total_monthly_payments[0])
      : null;
    // A plan can need no loans at all ($0 borrowed, empty payment list). Then the payment is $0.
    const noLoans = firstMonthly === null && totalRepaid !== null && totalRepaid <= 0.5;
    monthlyPayment = toNumber(headline?.monthly_payment) ?? firstMonthly ?? (noLoans ? 0 : null);
    paymentLabel = 'Suggested monthly payment';
  } else {
    const borrowedHeadline = headline?.borrowed;
    totalBorrowed =
      toNumber(headline?.total_borrowed) ??
      (typeof borrowedHeadline === 'number' ? borrowedHeadline : toNumber(borrowedHeadline?.borrowed));
    totalRepaid = toNumber(lfp?.result?.total_cost);
    monthlyPayment = toNumber(lfp?.monthly_payment);
    paymentLabel = 'Lowest payment that would work';
  }

  const interest =
    totalRepaid !== null && totalBorrowed !== null ? Math.max(0, totalRepaid - totalBorrowed) : null;
  const repayMonths = toNumber(headline?.repayment_months);
  const monthlyPay = startingSalary !== null ? startingSalary / 12 : null;
  const moneyLeft = monthlyPay !== null && monthlyPayment !== null ? monthlyPay - monthlyPayment : null;
  const payShare = monthlyPay !== null && monthlyPay > 0 && monthlyPayment !== null ? monthlyPayment / monthlyPay : null;

  const rawLoans = headline?.breakdown?.loans ?? (typeof headline?.borrowed === 'object' ? headline?.borrowed?.loans : undefined);
  const loans = Array.isArray(rawLoans)
    ? rawLoans
        .filter((loan) => loan && typeof loan.name === 'string' && typeof loan.borrowed === 'number')
        .map((loan) => ({ name: loan.name, borrowed: loan.borrowed }))
    : [];

  const numbers: PlanNumbers = {
    collegeId: college.unit_id,
    collegeName: college.name,
    city: college.city ?? '',
    totalBorrowed,
    totalRepaid,
    interest,
    monthlyPayment,
    paymentLabel,
    startingSalary,
    monthlyPay,
    moneyLeft,
    payShare,
    repayMonths,
    grantAid: toNumber(plan.defaults?.aid?.grants),
    costOfAttendance: toNumber(plan.defaults?.costs?.total),
    loans,
  };

  const verdict = isPlan ? verdictForShare(payShare) : VERDICTS['no-plan'];
  const fixes = Array.isArray(plan.explanation?.fixes)
    ? plan.explanation.fixes
        .filter((fix) => fix && typeof fix.title === 'string')
        .map((fix) => ({ title: fix.title, body: fix.body ?? '', amount: fix.amount }))
    : [];

  return {
    isPlan,
    numbers,
    verdict,
    title: plan.explanation?.title ?? '',
    lead: plan.explanation?.lead ?? '',
    details: Array.isArray(plan.explanation?.details) ? plan.explanation.details.filter((d) => typeof d === 'string') : [],
    fixes,
    linkUrl: typeof plan.link?.url === 'string' && plan.link.url.startsWith('http') ? plan.link.url : null,
  };
}

export function verdictForShare(payShare: number | null): VerdictInfo {
  if (payShare !== null && payShare <= FITS_MAX_SHARE + 1e-9) return VERDICTS.fits;
  return VERDICTS.tight;
}

/**
 * Lower is better. The verdict tier comes first, then the share of starting
 * pay that the payment takes, then the total repaid.
 */
export function affordabilityScore(summary: PlanSummary): number {
  const tierBase = summary.verdict.tier === 'fits' ? 0 : summary.verdict.tier === 'tight' ? 1 : 2;
  const share = summary.numbers.payShare ?? 1;
  return tierBase * 10 + share;
}

export function rankByAffordability<T extends { summary: PlanSummary }>(items: T[]): T[] {
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => {
      const diff = affordabilityScore(a.item.summary) - affordabilityScore(b.item.summary);
      if (Math.abs(diff) > 1e-9) return diff;
      const repaidA = a.item.summary.numbers.totalRepaid ?? Number.MAX_SAFE_INTEGER;
      const repaidB = b.item.summary.numbers.totalRepaid ?? Number.MAX_SAFE_INTEGER;
      if (repaidA !== repaidB) return repaidA - repaidB;
      return a.index - b.index;
    })
    .map((entry) => entry.item);
}

/** One plain sentence a 16 year old can read quickly. */
export function oneLineReason(summary: PlanSummary): string {
  const n = summary.numbers;
  const pay = n.monthlyPay !== null ? fmtMoney(n.monthlyPay) : 'the starting pay';
  const share = n.payShare !== null ? fmtPercent(n.payShare) : 'a large part';
  if (summary.isPlan && (n.totalBorrowed ?? 0) <= 0.5 && (n.monthlyPayment ?? 0) <= 0.5) {
    return 'No loans needed. Grants, scholarships, savings and family contributions cover the cost.';
  }
  if (summary.verdict.tier === 'fits') {
    return `About ${fmtMoney(n.monthlyPayment)} a month from a ${pay} starting pay. That is ${share} of your pay.`;
  }
  if (summary.verdict.tier === 'tight') {
    return `Doable, but ${fmtMoney(n.monthlyPayment)} a month is ${share} of your ${pay} starting pay, so money will be tight.`;
  }
  const gap = summary.fixes.find((fix) => fix.amount)?.amount?.trim();
  const base = `Needs about ${fmtMoney(n.monthlyPayment)} a month, more than your ${pay} starting pay can carry.`;
  // The API's own fix line already says how much more would close the gap.
  return gap ? `${base} ${gap}` : base;
}

export interface PlanDelta {
  borrowed: number | null;
  repaid: number | null;
  monthlyPayment: number | null;
  moneyLeft: number | null;
  startingSalary: number | null;
  verdictFrom: VerdictTier | null;
  verdictTo: VerdictTier | null;
  verdictChanged: boolean;
  any: boolean;
}

function diff(a: number | null | undefined, b: number | null | undefined): number | null {
  if (typeof a !== 'number' || typeof b !== 'number') return null;
  const delta = b - a;
  return Math.abs(delta) < 0.005 ? 0 : delta;
}

export function diffSummaries(previous: PlanSummary | undefined, next: PlanSummary): PlanDelta {
  if (!previous) {
    return {
      borrowed: null,
      repaid: null,
      monthlyPayment: null,
      moneyLeft: null,
      startingSalary: null,
      verdictFrom: null,
      verdictTo: null,
      verdictChanged: false,
      any: false,
    };
  }
  const p = previous.numbers;
  const n = next.numbers;
  const delta: PlanDelta = {
    borrowed: diff(p.totalBorrowed, n.totalBorrowed),
    repaid: diff(p.totalRepaid, n.totalRepaid),
    monthlyPayment: diff(p.monthlyPayment, n.monthlyPayment),
    moneyLeft: diff(p.moneyLeft, n.moneyLeft),
    startingSalary: diff(p.startingSalary, n.startingSalary),
    verdictFrom: previous.verdict.tier,
    verdictTo: next.verdict.tier,
    verdictChanged: previous.verdict.tier !== next.verdict.tier,
    any: false,
  };
  delta.any =
    [delta.borrowed, delta.repaid, delta.monthlyPayment, delta.moneyLeft, delta.startingSalary].some(
      (value) => value !== null && value !== 0
    ) || delta.verdictChanged;
  return delta;
}

export function fmtMoney(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const rounded = Math.round(value);
  const abs = Math.abs(rounded).toLocaleString('en-US');
  return rounded < 0 ? `-$${abs}` : `$${abs}`;
}

/** Signed money for change chips: "+$6,000", "-$6,000", "$0". */
export function fmtSignedMoney(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '';
  const rounded = Math.round(value);
  if (rounded === 0) return '$0';
  const abs = Math.abs(rounded).toLocaleString('en-US');
  return rounded > 0 ? `+$${abs}` : `-$${abs}`;
}

export function fmtPercent(share: number | null | undefined): string {
  if (share === null || share === undefined || !Number.isFinite(share)) return '—';
  return `${Math.round(share * 100)}%`;
}

export function degreeLabel(degree: string): string {
  return degree === 'masters' ? "Master's degree" : "Bachelor's degree";
}

export function degreeShortLabel(degree: string): string {
  return degree === 'masters' ? "Master's" : "Bachelor's";
}

export function sectorLabel(sector: string): string {
  const value = (sector || '').trim().toLowerCase();
  if (value === 'public') return 'Public';
  if (value === 'private') return 'Private';
  if (!value) return 'College';
  return value.charAt(0).toUpperCase() + value.slice(1);
}

/** "2026-12-24" -> "24 December 2026" */
export function formatSnapshotDate(iso: string | undefined): string {
  if (!iso) return 'an earlier date';
  const date = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

export function fmtMonths(months: number | null | undefined): string {
  if (months === null || months === undefined || !Number.isFinite(months)) return '—';
  if (months < 12) return `${Math.round(months)} months`;
  const years = months / 12;
  const rounded = Math.round(years * 10) / 10;
  return `${rounded} ${rounded === 1 ? 'year' : 'years'}`;
}

/** The API takes a yearly student work contribution. The app asks for a monthly saving. */
export function monthlySavingToYearly(monthlySaving: number): number {
  if (!Number.isFinite(monthlySaving) || monthlySaving <= 0) return 0;
  return Math.round(monthlySaving) * 12;
}

/** Plain-language label for a housing choice. */
export function housingLabel(choice: string): string {
  switch (choice) {
    case 'on_campus':
      return 'On campus';
    case 'off_campus_with_family':
      return 'Off campus, with family';
    case 'off_campus_not_with_family':
      return 'Off campus, not with family';
    default:
      return 'College default';
  }
}
