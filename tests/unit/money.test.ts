import { describe, expect, it } from 'vitest';
import {
  affordabilityScore,
  degreeLabel,
  diffSummaries,
  fmtMoney,
  fmtMonths,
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
  verdictForShare,
  type PlanSummary,
} from '../../src/money';
import type { PlanResponse, SnapshotFile } from '../../src/types';
import snapshot from '../../src/data/snapshot/plans.json';

const SNAPSHOT = snapshot as unknown as SnapshotFile;

function sample(collegeId: string, parent: number): PlanResponse {
  const entry = SNAPSHOT.responses.find((item) => item.college_id === collegeId && item.parent_contribution === parent);
  if (!entry) throw new Error(`No snapshot for ${collegeId}/${parent}`);
  return entry.response;
}

const UMN = { unit_id: '174066', name: 'University of Minnesota-Twin Cities', city: 'Minneapolis' };
const AUGSBURG = { unit_id: '173045', name: 'Augsburg University', city: 'Minneapolis' };
const BEMIDJI = { unit_id: '173124', name: 'Bemidji State University', city: 'Bemidji' };
const MANKATO = { unit_id: '173920', name: 'Minnesota State University-Mankato', city: 'Mankato' };

describe('summarizePlan with real saved GradBuddy answers', () => {
  it('reads every number from a plan outcome', () => {
    const summary = summarizePlan(sample('174066', 2500), UMN);
    expect(summary.isPlan).toBe(true);
    expect(summary.numbers.totalBorrowed).toBeCloseTo(39008.32, 2);
    expect(summary.numbers.totalRepaid).toBeCloseTo(49749.47, 2);
    expect(summary.numbers.interest).toBeCloseTo(49749.47 - 39008.32, 2);
    expect(summary.numbers.monthlyPayment).toBeCloseTo(1237.4, 2);
    expect(summary.numbers.startingSalary).toBe(74244);
    expect(summary.numbers.monthlyPay).toBeCloseTo(74244 / 12, 5);
    expect(summary.numbers.moneyLeft).toBeCloseTo(74244 / 12 - 1237.4, 2);
    expect(summary.numbers.payShare).toBeCloseTo(1237.4 / (74244 / 12), 5);
    // 20% of starting pay is above our 15% comfort line, so the verdict is Tight.
    expect(summary.verdict.tier).toBe('tight');
    expect(summary.title).toContain('Borrow $39,008');
    expect(summary.linkUrl).toMatch(/^https:\/\//);
    expect(summary.numbers.loans.length).toBe(3);
    expect(summary.numbers.grantAid).toBe(26279);
  });

  it('treats a lower parent contribution as a tighter but still possible plan', () => {
    const summary = summarizePlan(sample('174066', 0), UMN);
    expect(summary.isPlan).toBe(true);
    expect(summary.numbers.totalBorrowed).toBeCloseTo(49008.32, 2);
    expect(summary.numbers.totalRepaid).toBeCloseTo(67308.93, 2);
    expect(summary.verdict.tier).toBe('tight');
    expect(fmtMoney(summary.numbers.totalBorrowed)).toBe('$49,008');
  });

  it('reads a no-plan outcome: borrowed amount, needed payment, total cost and fixes', () => {
    const summary = summarizePlan(sample('173045', 0), AUGSBURG);
    expect(summary.isPlan).toBe(false);
    expect(summary.verdict.tier).toBe('no-plan');
    expect(summary.numbers.totalBorrowed).toBe(115247);
    expect(summary.numbers.monthlyPayment).toBeGreaterThan(1500);
    expect(summary.numbers.totalRepaid).toBeGreaterThan(200000);
    expect(summary.numbers.paymentLabel).toBe('Lowest payment that would work');
    // Money left is starting pay minus the payment that would be needed.
    expect(summary.numbers.moneyLeft).toBeCloseTo(59654 / 12 - (summary.numbers.monthlyPayment as number), 2);
    expect(summary.numbers.payShare).toBeGreaterThan(0.3);
    expect(summary.title).toMatch(/more than your budget/i);
    expect(summary.fixes.length).toBeGreaterThanOrEqual(2);
    expect(summary.fixes.some((fix) => typeof fix.amount === 'string' && fix.amount.includes('$'))).toBe(true);
    expect(summary.linkUrl).toMatch(/^https:\/\//);
  });

  it('survives a malformed response without throwing', () => {
    const broken = {
      person: {},
      outcome: { kind: 'no-plan', result: null },
      explanation: { title: 'No answer', lead: 'Nothing to show.' },
    } as unknown as PlanResponse;
    const summary = summarizePlan(broken, UMN);
    expect(summary.verdict.tier).toBe('no-plan');
    expect(summary.numbers.totalBorrowed).toBeNull();
    expect(summary.numbers.moneyLeft).toBeNull();
    expect(summary.linkUrl).toBeNull();
  });
});

describe('verdict rule', () => {
  it('fits at 15% of starting pay or less, tight above it', () => {
    expect(verdictForShare(0.15).tier).toBe('fits');
    expect(verdictForShare(0.1).tier).toBe('fits');
    expect(verdictForShare(0.1501).tier).toBe('tight');
    expect(verdictForShare(0.2).tier).toBe('tight');
    expect(VERDICTS['no-plan'].label).toBe('No plan');
  });

  it('falls back to tight when the share is unknown but a plan exists', () => {
    expect(verdictForShare(null).tier).toBe('tight');
  });
});

function fakeSummary(tier: 'fits' | 'tight' | 'no-plan', share: number, repaid: number, name = 'x'): PlanSummary {
  return {
    isPlan: tier !== 'no-plan',
    verdict: VERDICTS[tier],
    title: name,
    lead: '',
    details: [],
    fixes: [],
    linkUrl: null,
    numbers: {
      collegeId: name,
      collegeName: name,
      city: '',
      totalBorrowed: repaid * 0.7,
      totalRepaid: repaid,
      interest: repaid * 0.3,
      monthlyPayment: share * 1000,
      paymentLabel: 'Suggested monthly payment',
      startingSalary: 12000,
      monthlyPay: 1000,
      moneyLeft: 1000 - share * 1000,
      payShare: share,
      repayMonths: 48,
      grantAid: null,
      costOfAttendance: null,
      loans: [],
    },
  };
}

describe('ranking', () => {
  it('orders real saved plans from most to least affordable', () => {
    const items = [
      { summary: summarizePlan(sample('173045', 0), AUGSBURG) },
      { summary: summarizePlan(sample('173920', 0), MANKATO) },
      { summary: summarizePlan(sample('173124', 0), BEMIDJI) },
      { summary: summarizePlan(sample('174066', 0), UMN) },
    ];
    const ranked = rankByAffordability(items);
    // Feasible plans come first, ordered by the share of starting pay the suggested payment takes.
    expect(ranked.map((item) => item.summary.numbers.collegeId)).toEqual(['174066', '173920', '173124', '173045']);
    expect(ranked[3].summary.verdict.tier).toBe('no-plan');
    const shares = ranked.slice(0, 3).map((item) => item.summary.numbers.payShare as number);
    // Later in the ranking means a bigger slice of starting pay goes to the payment.
    expect(shares[0]).toBeLessThanOrEqual(shares[1]);
    expect(shares[1]).toBeLessThanOrEqual(shares[2]);
    expect(shares[2]).toBeGreaterThan(0.2);
  });

  it('puts fits above tight above no plan, whatever the share', () => {
    const noPlan = { summary: fakeSummary('no-plan', 0.2, 100) };
    const tight = { summary: fakeSummary('tight', 0.16, 200) };
    const fits = { summary: fakeSummary('fits', 0.14, 300) };
    const ranked = rankByAffordability([noPlan, tight, fits]);
    expect(ranked.map((item) => item.summary.verdict.tier)).toEqual(['fits', 'tight', 'no-plan']);
    expect(affordabilityScore(fits.summary)).toBeLessThan(affordabilityScore(tight.summary));
    expect(affordabilityScore(tight.summary)).toBeLessThan(affordabilityScore(noPlan.summary));
  });
});

describe('one-line reasons', () => {
  it('gives a plain sentence for each verdict', () => {
    const tightLine = oneLineReason(summarizePlan(sample('174066', 2500), UMN));
    expect(tightLine).toContain('Doable, but');
    expect(tightLine).toContain('$1,237 a month');
    expect(tightLine).toContain('20%');

    const noPlanLine = oneLineReason(summarizePlan(sample('173045', 0), AUGSBURG));
    expect(noPlanLine).toContain('Needs about');
    expect(noPlanLine).toContain('closes the gap');
    expect(noPlanLine).not.toContain('more a year from family, work or scholarships more a year');

    const fitsLine = oneLineReason(fakeSummary('fits', 0.1, 300));
    expect(fitsLine).toBe('About $100 a month from a $1,000 starting pay. That is 10% of your pay.');
  });
});

describe('what-if deltas', () => {
  it('shows what moved between two real plans', () => {
    const before = summarizePlan(sample('174066', 0), UMN);
    const after = summarizePlan(sample('174066', 2500), UMN);
    const delta = diffSummaries(before, after);
    expect(delta.any).toBe(true);
    expect(Math.round(delta.borrowed as number)).toBe(-10000);
    expect(delta.repaid as number).toBeLessThan(0);
    // The suggested payment stays at 20% of the same starting pay, so it does not move.
    expect(delta.monthlyPayment).toBe(0);
    expect(delta.moneyLeft).toBe(0);
    expect(delta.verdictChanged).toBe(false);
    expect(delta.verdictFrom).toBe('tight');
    expect(delta.verdictTo).toBe('tight');
  });

  it('turns a plan with no loans into a clean Fits verdict', () => {
    const noLoans = {
      person: { starting_income: 74244 },
      outcome: { kind: 'plan', result: { total_borrowed: 0, total_cost: 0, total_monthly_payments: [] } },
      headline: { kind: 'plan' },
      explanation: { title: 'No loans needed', lead: 'Grants and scholarships cover the full cost.' },
    } as unknown as PlanResponse;
    const summary = summarizePlan(noLoans, UMN);
    expect(summary.isPlan).toBe(true);
    expect(summary.numbers.totalBorrowed).toBe(0);
    expect(summary.numbers.monthlyPayment).toBe(0);
    expect(summary.numbers.moneyLeft).toBeCloseTo(74244 / 12, 5);
    expect(summary.verdict.tier).toBe('fits');
    expect(oneLineReason(summary)).toContain('No loans needed');
    const delta = diffSummaries(summarizePlan(sample('174066', 0), UMN), summary);
    expect(delta.verdictChanged).toBe(true);
    expect(delta.verdictFrom).toBe('tight');
    expect(delta.verdictTo).toBe('fits');
    expect(Math.round(delta.borrowed as number)).toBe(-49008);
    expect(Math.round(delta.moneyLeft as number)).toBe(1237);
  });

  it('detects a verdict change and ignores numbers that did not move', () => {
    const before = fakeSummary('tight', 0.18, 300);
    const after = fakeSummary('fits', 0.12, 300);
    const delta = diffSummaries(before, after);
    expect(delta.verdictChanged).toBe(true);
    expect(delta.any).toBe(true);
    expect(delta.borrowed).toBe(0);
    const same = diffSummaries(before, before);
    expect(same.any).toBe(false);
    expect(diffSummaries(undefined, before).any).toBe(false);
  });
});

describe('formatters and labels', () => {
  it('formats money, signed money, percentages and months', () => {
    expect(fmtMoney(39008.32)).toBe('$39,008');
    expect(fmtMoney(0)).toBe('$0');
    expect(fmtMoney(-905.2)).toBe('-$905');
    expect(fmtMoney(null)).toBe('—');
    expect(fmtMoney(Number.NaN)).toBe('—');
    expect(fmtSignedMoney(6000)).toBe('+$6,000');
    expect(fmtSignedMoney(-6000)).toBe('-$6,000');
    expect(fmtSignedMoney(0)).toBe('$0');
    expect(fmtSignedMoney(null)).toBe('');
    expect(fmtPercent(0.2)).toBe('20%');
    expect(fmtPercent(0.164)).toBe('16%');
    expect(fmtPercent(null)).toBe('—');
    expect(fmtMonths(39)).toBe('3.3 years');
    expect(fmtMonths(8)).toBe('8 months');
    expect(fmtMonths(18)).toBe('1.5 years');
    expect(fmtMonths(12)).toBe('1 year');
  });

  it('translates the monthly saving into the yearly API field', () => {
    expect(monthlySavingToYearly(75)).toBe(900);
    expect(monthlySavingToYearly(0)).toBe(0);
    expect(monthlySavingToYearly(-5)).toBe(0);
  });

  it('labels housing, degree, sector and snapshot dates', () => {
    expect(housingLabel('on_campus')).toBe('On campus');
    expect(housingLabel('off_campus_with_family')).toBe('Off campus, with family');
    expect(housingLabel('off_campus_not_with_family')).toBe('Off campus, not with family');
    expect(housingLabel('default')).toBe('College default');
    expect(degreeLabel('bachelors')).toBe("Bachelor's degree");
    expect(sectorLabel('public')).toBe('Public');
    expect(formatSnapshotDate('2026-12-24')).toBe('24 December 2026');
  });
});
