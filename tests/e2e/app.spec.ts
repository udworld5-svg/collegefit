import { expect, test, type Page } from '@playwright/test';
import { encodeShare } from '../../src/urlState';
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

const MANKATO: College = {
  unit_id: '173920',
  name: 'Minnesota State University-Mankato',
  short_name: 'Minnesota State Mankato',
  city: 'Mankato',
  state: 'MN',
  sector: 'public',
  degrees: ['bachelors', 'masters'],
  default_housing: 'on_campus',
};

function makeState(overrides: Partial<AppState> = {}): AppState {
  return {
    profile: { state: 'MN', familyIncome: 48000, major: 'Economics', degreeType: 'bachelors' },
    whatIf: { parentContribution: 0, monthlySaving: 0, housing: 'default' },
    picks: [UMN, AUGSBURG],
    ...overrides,
  };
}

async function completeSetup(page: Page, state = 'MN', income = '48000', major = 'Economics'): Promise<void> {
  await page.locator('#f-state').selectOption(state);
  await page.locator('#f-income').fill(income);
  await page.locator('#f-major').fill(major);
  await page.getByTestId('setup-submit').click();
}

async function pickCollege(page: Page, search: string): Promise<void> {
  await page.locator('#college-search').fill(search);
  const item = page.locator('.college').first();
  await expect(item).toBeVisible();
  await expect(item).toContainText(search, { ignoreCase: true });
  await item.locator('[data-action="toggle-pick"]').click();
}

test('first run, live GradBuddy plans, ranking and share link', async ({ page }) => {
  const planCalls: { status: number; method: string }[] = [];
  page.on('response', (response) => {
    if (response.url().includes('plan.gradbuddy.io/v1/plan')) {
      planCalls.push({ status: response.status(), method: response.request().method() });
    }
  });

  await page.goto('./');
  await expect(page.getByRole('heading', { name: /actually\s+afford/i })).toBeVisible();

  // The form explains what is missing instead of failing silently.
  await page.getByTestId('setup-submit').click();
  await expect(page.locator('#setup-error')).toContainText('Choose your home state');

  await completeSetup(page);
  await expect(page.getByRole('heading', { name: 'Colleges in Minnesota' })).toBeVisible();
  await expect(page.locator('#college-count')).toContainText('Showing', { timeout: 30_000 });
  const liveCount = Number((await page.locator('#college-count').innerText()).match(/\d+/)?.[0]);
  expect(liveCount).toBeGreaterThan(10);

  // Search and the public/private filter work on live data.
  await page.locator('#college-search').fill('Twin Cities');
  await expect(page.locator('.college')).toHaveCount(1);
  await page.locator('#college-search').fill('');
  await page.locator('[data-action="sector"][data-sector="private"]').click();
  await expect(page.locator('.college').first()).toBeVisible();
  const privateMeta = await page.locator('.college-meta').first().innerText();
  expect(privateMeta).toContain('Private');
  await page.locator('[data-action="sector"][data-sector="all"]').click();

  await pickCollege(page, 'Twin Cities');
  await pickCollege(page, 'Augsburg University');
  await pickCollege(page, 'Bemidji State');
  await expect(page.locator('#pick-count')).toHaveText('3 of 4 selected');

  await page.getByTestId('see-plans').click();
  await expect(page.getByTestId('plan-card')).toHaveCount(3, { timeout: 60_000 });
  await expect(page.locator('.plan-card--loading')).toHaveCount(0, { timeout: 60_000 });
  await expect(page.locator('.plan-card[data-source="live"]')).toHaveCount(3);
  await expect(page.getByTestId('source-note')).toHaveText('Live GradBuddy data');

  // Three real POST calls reached the live GradBuddy Plan API and answered 200.
  const okPlanCalls = planCalls.filter((call) => call.status === 200 && call.method === 'POST');
  expect(okPlanCalls.length).toBeGreaterThanOrEqual(3);

  // Ranking: three ranked colleges, each with a plain reason. Augsburg needs more than the budget allows.
  const rankingItems = page.getByTestId('ranking-item');
  await expect(rankingItems).toHaveCount(3);
  await expect(rankingItems.nth(0)).toHaveAttribute('data-college-id', '174066');
  await expect(rankingItems.nth(2)).toHaveAttribute('data-college-id', '173045');
  await expect(rankingItems.nth(2)).toContainText('No plan');
  for (let i = 0; i < 3; i += 1) {
    await expect(rankingItems.nth(i).getByTestId('ranking-reason')).not.toBeEmpty();
  }
  await expect(rankingItems.nth(0).getByTestId('ranking-reason')).toContainText('starting pay');

  // Cards carry the real numbers, the API explanation lines, fixes and the GradBuddy link.
  const umnCard = page.locator('.plan-card[data-college-id="174066"]');
  await expect(umnCard.getByTestId('plan-title')).toContainText('Borrow $49,008');
  await expect(umnCard.locator('.metric[data-metric="borrowed"] .metric-value')).toHaveText('$49,008');
  await expect(umnCard.locator('.metric[data-metric="repaid"] .metric-value')).toHaveText('$67,309');
  await expect(umnCard.locator('.metric[data-metric="salary"] .metric-value')).toHaveText('$74,244');
  await expect(umnCard.locator('.metric[data-metric="left"] .metric-value')).toHaveText('$4,950');
  await expect(umnCard.locator('.plan-lead')).not.toBeEmpty();
  await expect(umnCard.locator('.plan-details li').first()).toBeVisible();
  await expect(umnCard.getByTestId('gradbuddy-link')).toHaveAttribute('href', /^https:\/\//);
  await expect(umnCard.getByTestId('gradbuddy-link')).toHaveAttribute('target', '_blank');

  const augsburgCard = page.locator('.plan-card[data-college-id="173045"]');
  await expect(augsburgCard).toHaveAttribute('data-verdict', 'no-plan');
  await expect(augsburgCard.locator('.fix').first()).toBeVisible();
  await expect(augsburgCard.locator('.fix-amount').first()).toContainText('$');
  await expect(augsburgCard.getByTestId('plan-title')).toContainText('more than your budget');

  // The comparison is saved on the device and survives a reload.
  await page.getByRole('button', { name: 'Copy share link' }).click();
  const shareLink = await page.getByTestId('share-link').inputValue();
  expect(shareLink).toContain('?s=');
  expect(shareLink).not.toContain('#');

  await page.reload();
  await expect(page.getByTestId('plan-card')).toHaveCount(3, { timeout: 60_000 });
  await expect(page.locator('.plan-card--loading')).toHaveCount(0, { timeout: 60_000 });
  await expect(page.getByTestId('ranking-item')).toHaveCount(3);
  await expect(page.getByTestId('share-panel')).toHaveCount(0);
});

test('share link restores the comparison and what-if changes re-run the plans with deltas', async ({ page }) => {
  const state = makeState();
  const shareCode = encodeShare(state);
  await page.goto(`./?s=${shareCode}`);

  // The app opens straight on the comparison and cleans the URL.
  await expect(page.getByRole('heading', { name: 'What these colleges would cost you' })).toBeVisible();
  expect(page.url()).not.toContain('?s=');
  await expect(page.locator('.notice')).toContainText('shared link');
  await expect(page.getByTestId('plan-card')).toHaveCount(2, { timeout: 60_000 });
  await expect(page.locator('.plan-card--loading')).toHaveCount(0, { timeout: 60_000 });
  await expect(page.locator('.plan-card[data-source="live"]')).toHaveCount(2);

  const umnCard = page.locator('.plan-card[data-college-id="174066"]');
  const augsburgCard = page.locator('.plan-card[data-college-id="173045"]');
  await expect(page.getByTestId('ranking-item').nth(0)).toHaveAttribute('data-college-id', '174066');
  await expect(page.getByTestId('ranking-item').nth(1)).toHaveAttribute('data-college-id', '173045');
  await expect(umnCard).toHaveAttribute('data-verdict', 'tight');
  await expect(augsburgCard).toHaveAttribute('data-verdict', 'no-plan');
  await expect(umnCard.locator('.metric[data-metric="borrowed"] .metric-value')).toHaveText('$49,008');

  // No change chips before any what-if edit.
  await expect(umnCard.getByTestId('delta-borrowed')).toHaveCount(0);

  // What if the family can pay $20,000 a year?
  await page.locator('#w-parent').fill('20000');
  await expect(umnCard.getByTestId('delta-borrowed')).toBeVisible({ timeout: 60_000 });
  await expect(umnCard.getByTestId('delta-borrowed')).toContainText('-$');
  await expect(umnCard.getByTestId('delta-repaid')).toContainText('-$');
  await expect(umnCard.getByTestId('delta-moneyLeft')).toContainText('+$');
  await expect(umnCard.locator('.metric[data-metric="borrowed"] .metric-value')).not.toHaveText('$49,008');
  await expect(umnCard.getByTestId('verdict-change')).toContainText('Tight to Fits');
  await expect(umnCard).toHaveAttribute('data-verdict', 'fits');
  await expect(umnCard.getByTestId('delta-borrowed')).toHaveAttribute('class', /delta--good/);
  await expect(page.locator('#whatif-status')).toHaveText('Plans updated.', { timeout: 60_000 });

  // The ranking updates too: a fits plan stays above a no-plan.
  await expect(page.getByTestId('ranking-item').nth(1)).toHaveAttribute('data-college-id', '173045');

  // Reset brings the what-if answers back to zero.
  await page.getByRole('button', { name: 'Reset' }).click();
  await expect(page.locator('#w-parent')).toHaveValue('0');
  await expect(umnCard.locator('.metric[data-metric="borrowed"] .metric-value')).toHaveText('$49,008', { timeout: 60_000 });
});

test('API blocked: the saved sample carries the whole flow without errors', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const blocked: string[] = [];
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url.startsWith('http://127.0.0.1:4173')) return route.continue();
    blocked.push(url);
    return route.abort();
  });
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(String(error)));

  await page.goto('./');
  await expect(page.locator('.setup-form')).toBeVisible();
  // 360px wide is the minimum width the app must work at.
  await page.setViewportSize({ width: 360, height: 780 });
  await completeSetup(page);

  // The college list comes from the saved sample and says so.
  await expect(page.getByTestId('sample-banner')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('sample-banner')).toContainText('Saved sample, not live');
  await expect(page.locator('#college-count')).toContainText('Showing', { timeout: 30_000 });

  await pickCollege(page, 'Twin Cities');
  await pickCollege(page, 'Augsburg University');
  await pickCollege(page, 'Minnesota State University-Mankato');
  await expect(page.locator('#pick-count')).toHaveText('3 of 4 selected');
  await page.getByTestId('see-plans').click();

  await expect(page.getByTestId('plan-card')).toHaveCount(3, { timeout: 30_000 });
  await expect(page.locator('.plan-card--loading')).toHaveCount(0, { timeout: 30_000 });
  await expect(page.locator('.plan-card[data-source="sample"]')).toHaveCount(3);
  await expect(page.getByTestId('sample-banner')).toBeVisible();
  await expect(page.getByTestId('sample-banner')).toContainText('24 December 2026');
  await expect(page.getByTestId('source-note')).toHaveText('Saved sample data');

  // Same verdicts and order as the real answers saved on 24 Dec 2026 (parent contribution $0).
  const rankingItems = page.getByTestId('ranking-item');
  await expect(rankingItems).toHaveCount(3);
  await expect(rankingItems.nth(0)).toHaveAttribute('data-college-id', '174066');
  await expect(rankingItems.nth(1)).toHaveAttribute('data-college-id', '173920');
  await expect(rankingItems.nth(2)).toHaveAttribute('data-college-id', '173045');
  await expect(rankingItems.nth(2)).toContainText('No plan');

  const umnCard = page.locator('.plan-card[data-college-id="174066"]');
  await expect(umnCard).toHaveAttribute('data-source', 'sample');
  await expect(umnCard.locator('.metric[data-metric="borrowed"] .metric-value')).toHaveText('$49,008');
  await expect(umnCard.getByTestId('gradbuddy-link')).toBeVisible();

  const augsburgCard = page.locator('.plan-card[data-college-id="173045"]');
  await expect(augsburgCard).toHaveAttribute('data-verdict', 'no-plan');
  await expect(augsburgCard.locator('.fix').first()).toBeVisible();
  await expect(augsburgCard.getByTestId('plan-title')).toContainText('more than your budget');

  // A saved sample exists for a $2,500 parent contribution too, so this what-if edit moves the numbers.
  await page.locator('#w-parent').fill('2500');
  await expect(umnCard.locator('.metric[data-metric="borrowed"] .metric-value')).toHaveText('$39,008', { timeout: 30_000 });
  await expect(umnCard.getByTestId('delta-borrowed')).toContainText('-$10,000');
  await expect(umnCard.getByTestId('sample-note')).toHaveCount(0);
  await expect(page.getByTestId('plan-card')).toHaveCount(3);

  // A what-if value with no saved answer never dead-ends: the card stays and explains that the sample did not move.
  await page.locator('#w-parent').fill('5000');
  await expect(umnCard.getByTestId('sample-note')).toBeVisible({ timeout: 30_000 });
  await expect(umnCard.getByTestId('sample-note')).toContainText('did not move');
  await expect(umnCard.locator('.metric[data-metric="borrowed"] .metric-value')).toHaveText('$39,008');
  await expect(page.getByTestId('plan-card')).toHaveCount(3);

  // The app really tried the live API before falling back.
  expect(blocked.some((url) => url.includes('plan.gradbuddy.io/v1/plan'))).toBe(true);
  expect(pageErrors).toEqual([]);
  await context.close();
});

test('offline after first visit: service worker shell, saved sample, persistence and print summary', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await page.addInitScript(() => {
    window.print = () => {
      (window as unknown as { __printed?: number }).__printed = ((window as unknown as { __printed?: number }).__printed ?? 0) + 1;
    };
  });

  // First visit online: let the service worker install and take control.
  await page.goto('./');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise<void>((resolve) => navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true }));
    }
  });
  await context.setOffline(true);
  await page.reload();

  await expect(page.getByRole('heading', { name: /actually\s+afford/i })).toBeVisible();
  await completeSetup(page);
  await expect(page.getByTestId('sample-banner')).toBeVisible({ timeout: 30_000 });
  await pickCollege(page, 'Bemidji State');
  await pickCollege(page, 'Twin Cities');
  await page.getByTestId('see-plans').click();

  await expect(page.getByTestId('plan-card')).toHaveCount(2, { timeout: 30_000 });
  await expect(page.locator('.plan-card[data-source="sample"]')).toHaveCount(2);
  await expect(page.locator('.plan-card[data-college-id="173124"] .metric[data-metric="borrowed"] .metric-value')).toHaveText('$55,783');

  // The comparison survives an offline reload.
  await page.reload();
  await expect(page.getByTestId('plan-card')).toHaveCount(2, { timeout: 30_000 });
  await expect(page.locator('.plan-card[data-source="sample"]')).toHaveCount(2);
  await expect(page.getByTestId('ranking-item')).toHaveCount(2);

  // The printable parent summary is built and print is called.
  await page.getByRole('button', { name: 'Print for parents' }).click();
  expect(await page.evaluate(() => (window as unknown as { __printed?: number }).__printed)).toBe(1);
  const printText = await page.locator('#print-root').innerText();
  expect(printText).toContain('CollegeFit summary');
  expect(printText).toContain('From most to least affordable');
  expect(printText).toContain('University of Minnesota');
  expect(printText).toContain('Saved sample');
  await context.close();
});
