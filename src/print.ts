import type { AppState, College } from './types';
import {
  degreeLabel,
  degreeShortLabel,
  fmtMoney,
  fmtPercent,
  housingLabel,
  oneLineReason,
  VERDICTS,
  type PlanSummary,
} from './money';
import { majorLabel, stateName } from './majors';
import { esc } from './html';

export interface PrintRow {
  college: College;
  summary: PlanSummary;
  source: 'live' | 'sample';
}

export interface PrintData {
  state: AppState;
  rows: PrintRow[];
  errors: { college: College; message: string }[];
  generatedAt: Date;
  usedSample: boolean;
  sampleCapturedAt?: string;
}

/** One printable page that a parent can read without the app. */
export function buildPrintHtml(data: PrintData): string {
  const { state, rows, errors, generatedAt } = data;
  const p = state.profile;
  const w = state.whatIf;
  const dateText = generatedAt.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  const timeText = generatedAt.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

  const profile = [
    `Home state: ${stateName(p.state)}`,
    `Family income: ${fmtMoney(p.familyIncome)} a year`,
    `Intended major: ${majorLabel(p.major)}`,
    `Degree: ${degreeLabel(p.degreeType)}`,
    `Parent contribution: ${fmtMoney(w.parentContribution)} a year`,
    `Monthly saving while studying: ${fmtMoney(w.monthlySaving)}`,
    `Housing: ${housingLabel(w.housing)}`,
  ];

  const tableRows = rows
    .map((row, index) => {
      const n = row.summary.numbers;
      return `<tr>
        <td class="num">${index + 1}</td>
        <td><strong>${esc(row.college.short_name || row.college.name)}</strong><br><span class="small">${esc(row.college.name)}${row.college.city ? `, ${esc(row.college.city)}` : ''}${row.source === 'sample' ? ' (saved sample)' : ''}</span></td>
        <td><span class="verdict verdict--${row.summary.verdict.tier}">${VERDICTS[row.summary.verdict.tier].label}</span></td>
        <td class="num">${fmtMoney(n.totalBorrowed)}</td>
        <td class="num">${fmtMoney(n.totalRepaid)}</td>
        <td class="num">${fmtMoney(n.monthlyPayment)}${n.payShare !== null ? `<br><span class="small">${fmtPercent(n.payShare)} of pay</span>` : ''}</td>
        <td class="num">${fmtMoney(n.startingSalary)}</td>
        <td class="num">${fmtMoney(n.moneyLeft)}</td>
      </tr>`;
    })
    .join('');

  const reasons = rows
    .map((row, index) => `<li><strong>${index + 1}. ${esc(row.college.short_name || row.college.name)} (${VERDICTS[row.summary.verdict.tier].label}):</strong> ${esc(oneLineReason(row.summary))}</li>`)
    .join('');

  const fixes = rows
    .filter((row) => row.summary.fixes.length > 0)
    .map((row) => {
      const fix = row.summary.fixes.find((item) => item.amount) ?? row.summary.fixes[0];
      const amount = row.summary.fixes.find((item) => item.amount)?.amount;
      return `<li><strong>${esc(row.college.short_name || row.college.name)}:</strong> ${esc(amount ? `${amount} ` : '')}${esc(fix.body)}</li>`;
    })
    .join('');

  const errorList = errors
    .map((item) => `<li><strong>${esc(item.college.name)}:</strong> ${esc(item.message)}</li>`)
    .join('');

  const sampleNote = data.usedSample
    ? `<p class="note"><strong>Saved sample used.</strong> The live GradBuddy API could not be reached when this summary was made, so some or all numbers come from real GradBuddy answers saved on ${esc(data.sampleCapturedAt ?? 'an earlier date')} for family income $48,000, parent contribution $0 to $2,500, Minnesota, Economics, bachelor's degree.</p>`
    : '';

  return `<div class="sheet">
    <div class="sheet-head">
      <div>
        <h1>CollegeFit summary</h1>
        <div class="small">Which colleges can you afford? Made with the GradBuddy Plan API.</div>
      </div>
      <div class="meta">${esc(dateText)}, ${esc(timeText)}<br>${rows.length} ${rows.length === 1 ? 'college' : 'colleges'} compared</div>
    </div>
    <div class="profile">${profile.map((line) => `<span>${esc(line)}</span>`).join('')}</div>
    ${sampleNote}
    ${
      rows.length
        ? `<h2>From most to least affordable</h2>
           <table>
             <thead><tr><th class="num">#</th><th>College</th><th>Verdict</th><th class="num">Total borrowed</th><th class="num">Repaid with interest</th><th class="num">Monthly payment</th><th class="num">Starting salary</th><th class="num">Left each month</th></tr></thead>
             <tbody>${tableRows}</tbody>
           </table>
           <h2>Why, in one line each</h2>
           <ol>${reasons}</ol>
           ${fixes ? `<h2>What would make the harder ones work</h2><ul>${fixes}</ul>` : ''}
           ${errorList ? `<h2>Not ranked</h2><ul>${errorList}</ul>` : ''}`
        : '<p>No plans were ready when this summary was printed.</p>'
    }
    <div class="foot">
      <span>Estimates from the GradBuddy Plan API (${esc(degreeShortLabel(p.degreeType))}, ${esc(majorLabel(p.major))}). These are estimates, not a final offer from any college or lender. Loans and aid can change.</span>
      <span>CollegeFit. Free, no account, answers stay on your device.</span>
    </div>
  </div>`;
}

