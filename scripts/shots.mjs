#!/usr/bin/env node
/**
 * Captures the six real-app screenshots in shots/ from a running URL.
 * Usage: node scripts/shots.mjs [baseUrl] [outDir]
 */
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const base = process.argv[2] || 'http://127.0.0.1:4173/collegefit/';
const outDir = process.argv[3] || 'shots';
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch();

async function waitForCards(page, count) {
  await page.waitForFunction(
    (n) => document.querySelectorAll('[data-testid="plan-card"]').length === n && !document.querySelector('.plan-card--loading'),
    count,
    { timeout: 90_000 }
  );
  await page.waitForTimeout(400);
}

async function startFresh(page) {
  await page.goto(base);
  await page.evaluate(() => localStorage.clear());
  await page.goto(base);
  await page.waitForSelector('.setup-form');
}

async function fillSetup(page) {
  await page.selectOption('#f-state', 'MN');
  await page.fill('#f-income', '48000');
  await page.fill('#f-major', 'Economics');
  await page.click('[data-testid="setup-submit"]');
  await page.waitForSelector('#college-count');
  await page.waitForFunction(() => /Showing/.test(document.querySelector('#college-count')?.textContent || ''), null, { timeout: 60_000 });
  await page.waitForTimeout(300);
}

async function addCollege(page, query) {
  await page.fill('#college-search', query);
  await page.waitForTimeout(150);
  const item = page.locator('.college').first();
  await item.locator('[data-action="toggle-pick"]').click();
}

/* ---------------- Desktop ---------------- */
{
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  await startFresh(page);
  await page.screenshot({ path: `${outDir}/01-setup-desktop.png` });

  await fillSetup(page);
  await page.screenshot({ path: `${outDir}/02-colleges-desktop.png` });

  await addCollege(page, 'Twin Cities');
  await addCollege(page, 'Augsburg University');
  await addCollege(page, 'Bemidji State');
  await addCollege(page, 'Minnesota State University-Mankato');
  await page.fill('#college-search', '');
  await page.locator('.pick-bar').scrollIntoViewIfNeeded();
  await page.waitForTimeout(150);
  await page.click('[data-testid="see-plans"]');
  await waitForCards(page, 4);
  // Show cause and effect: raise the parent contribution and let the cards show the change.
  await page.fill('#w-parent', '2500');
  await page.waitForSelector('[data-testid="delta-borrowed"]', { timeout: 60_000 });
  await page.waitForTimeout(700);
  await page.setViewportSize({ width: 1280, height: 1080 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${outDir}/03-compare-desktop.png` });
  await context.close();
}

/* ---------------- Phone (390 wide) ---------------- */
{
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await startFresh(page);
  await page.screenshot({ path: `${outDir}/04-setup-phone.png` });

  await fillSetup(page);
  await addCollege(page, 'Twin Cities');
  await addCollege(page, 'Augsburg University');
  await addCollege(page, 'Bemidji State');
  await page.fill('#college-search', '');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${outDir}/05-colleges-phone.png` });

  await page.locator('#pick-bar').scrollIntoViewIfNeeded();
  await page.click('[data-testid="see-plans"]');
  await waitForCards(page, 3);
  await page.fill('#w-parent', '2500');
  await page.waitForSelector('[data-testid="delta-borrowed"]', { timeout: 60_000 });
  await page.waitForTimeout(700);
  // Show the verdict, the numbers that moved and the API's own explanation lines.
  await page.locator('.plan-card').first().scrollIntoViewIfNeeded();
  await page.evaluate(() => {
    const card = document.querySelector('.plan-card');
    if (card) window.scrollTo(0, card.getBoundingClientRect().top + window.scrollY - 70);
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${outDir}/06-compare-phone.png` });
  await context.close();
}

await browser.close();
console.log(`Screenshots saved in ${outDir}`);
