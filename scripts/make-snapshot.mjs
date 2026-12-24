#!/usr/bin/env node
/**
 * Captures real GradBuddy Plan API responses into src/data/snapshot/ so the
 * app has a saved sample when the API or the network is unavailable.
 *
 * Usage: npm run snapshot
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const BASE = 'https://plan.gradbuddy.io';
const PARTNER = 'cosmo-collegefit';
const META = {
  captured_at: new Date().toISOString().slice(0, 10),
  state: 'MN',
  major: 'Economics',
  degree_type: 'bachelors',
  family_income: 48000,
  parent_contributions: [0, 2500],
  student_employment_contribution: 0,
  housing: 'default',
  college_ids: ['174066', '173045', '173124', '173920'],
  note: 'Real GradBuddy Plan API responses saved for the offline sample. Minnesota, Economics, bachelor\u2019s degree, family income $48,000 a year.',
};

function curl(args) {
  const out = execFileSync('curl', ['-sS', '-m', '60', '-H', 'Accept: application/json', ...args], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  return JSON.parse(out);
}

const outDir = join('src', 'data', 'snapshot');
mkdirSync(outDir, { recursive: true });

console.log('Fetching MN college list...');
const colleges = curl([`${BASE}/v1/colleges?state=MN`]);
if (!Array.isArray(colleges) || colleges.length === 0) throw new Error('Empty college list');
writeFileSync(join(outDir, 'colleges_MN.json'), JSON.stringify(colleges));
console.log(`  saved ${colleges.length} colleges`);

const responses = [];
for (const collegeId of META.college_ids) {
  for (const parent of META.parent_contributions) {
    const body = JSON.stringify({
      partner: PARTNER,
      person: {
        college: collegeId,
        major: META.major,
        degree_type: META.degree_type,
        state: META.state,
        family_income: META.family_income,
        parent_contribution: parent,
        student_employment_contribution: META.student_employment_contribution,
      },
    });
    process.stdout.write(`Plan ${collegeId} parent=${parent} ... `);
    const plan = curl(['-X', 'POST', `${BASE}/v1/plan`, '-H', 'Content-Type: application/json', '-d', body]);
    if (!plan || !plan.outcome || !plan.explanation) throw new Error(`Unexpected plan answer for ${collegeId}`);
    responses.push({
      college_id: collegeId,
      family_income: META.family_income,
      parent_contribution: parent,
      student_employment_contribution: META.student_employment_contribution,
      response: plan,
    });
    console.log(`${plan.outcome.kind} (${plan.explanation.title})`);
  }
}

writeFileSync(join(outDir, 'plans.json'), JSON.stringify({ meta: META, responses }));
console.log(`Saved ${responses.length} plan responses to ${outDir}/plans.json`);
