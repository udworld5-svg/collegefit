# CollegeFit

**Which colleges can you actually afford, and what would you have to change to afford the one you want?**

CollegeFit is a free, phone-first web app for high school students and their families. Pick your home state, family income, intended major and degree type. Pick 2 to 4 colleges. In a few seconds you get a real plan for each one from the [GradBuddy Plan API](https://plan.gradbuddy.io): what you would borrow, what you would repay with interest, the suggested monthly payment, your starting salary, the money left each month, and a plain verdict: **Fits**, **Tight** or **No plan**.

Live app: https://udworld5-svg.github.io/collegefit/

Built solo for **Cosmo Hacks 2026** (Middle/High School division) by Udipta Patgiri.

## What it does

- **First run**: home state, family income per year, intended major, degree type (bachelor's or master's). Big touch targets, works from 360 px wide.
- **College list**: loads that state's colleges from the live GradBuddy API, with search and a public/private filter. Shows the colleges that offer the chosen degree.
- **Compare 2 to 4 colleges**: one `POST /v1/plan` call per college. Each card shows total borrowed, total repaid with interest, the suggested monthly payment (or the lowest payment that would work when there is no plan), starting salary for that college and major, money left each month, the API's own explanation lines, the API's "fixes" when a plan does not fit, and a link to open the full plan on GradBuddy.
- **What if**: change family income, parent contribution, monthly saving while studying, or housing. Every plan runs again and each card shows what moved (for example "-$10,000 vs before") and whether the verdict changed.
- **Ranking**: the picked colleges ordered from most to least affordable, each with one plain sentence.
- **Save, share, print**: the comparison is saved in `localStorage`, a share link restores it from the URL on another device, and "Print for parents" builds a one-page summary.
- **Never dead-ends**: if the API or the network is down, the app falls back to a bundled snapshot of real GradBuddy API responses (clearly labelled "Saved sample"), and a service worker keeps the app itself open offline after the first visit.

## Screenshots

| Desktop | Phone |
| --- | --- |
| ![Setup on desktop](shots/01-setup-desktop.png) | ![Setup on a phone](shots/04-setup-phone.png) |
| ![College list on desktop](shots/02-colleges-desktop.png) | ![College list on a phone](shots/05-colleges-phone.png) |
| ![Comparison on desktop](shots/03-compare-desktop.png) | ![Comparison on a phone](shots/06-compare-phone.png) |

## How it works

- `src/money.ts`: pure money logic. Reads the GradBuddy answer into numbers, applies the verdict rule (a plan **fits** when the suggested payment is 15% or less of gross monthly starting pay; **tight** above that; **no plan** when the API returns a `no-plan` outcome), ranks the colleges and computes what-if changes.
- `src/api.ts`: the GradBuddy client. Timeouts, retries with backoff for network errors, 429 and 5xx, no retry for 400 answers, and the API's own error message, `field` and `closest` values kept for the student.
- `src/snapshot.ts` + `src/data/snapshot/`: real API responses captured by `scripts/make-snapshot.mjs` on 24 December 2026 (Minnesota college list and 8 plan answers for four colleges, Economics, bachelor's degree, family income $48,000, parent contribution $0 and $2,500).
- `src/urlState.ts` and `src/state.ts`: validated app state, `localStorage` persistence and the `?s=` share link (base64url JSON, validated and clamped on read).
- `src/app.ts`, `src/print.ts`, `src/styles.css`: plain TypeScript views, the printable parent summary, and a calm paper-and-ink design with one accent colour.
- `src/sw.template.js`: the offline shell. The build writes `dist/sw.js` with a precache list of every built file.
- Vite + TypeScript, no framework, no backend, no account, no API key, no telemetry.

### GradBuddy API calls used

- `GET /v1/colleges?state=MN`
- `POST /v1/plan` with `{"partner":"cosmo-collegefit","person":{college, major, degree_type, state, family_income, parent_contribution, student_employment_contribution, housing?}}`
- Monthly saving while studying is sent as the yearly `student_employment_contribution` field (monthly × 12).

## Run it

```bash
npm ci
npm run dev        # local dev server
npm run build      # type check + production build into dist/
npm run preview    # serve dist/ at http://localhost:4173/collegefit/
npm test           # unit tests (Vitest)
npm run test:e2e   # Playwright end-to-end tests against the built site
npm run snapshot   # refresh the saved sample from the live API (needs curl)
npm run deploy     # build and publish dist/ to the gh-pages branch (GitHub Pages)
```

The first time, run `npx playwright install chromium` for the end-to-end tests.

## Tests

- Unit tests (`tests/unit`): money logic and verdicts, ranking, deltas, formatters (37 tests across 4 files), the share link and state parsing, and API retry and error handling.
- End-to-end tests (`tests/e2e/app.spec.ts`): 4 Playwright tests against the built site: first run with live GradBuddy plans, share link restore with what-if deltas, API blocked with the saved sample at 360 px wide, and full offline after the first visit with the service worker, persistence and the print summary.

## Notes

- Estimates come from the GradBuddy Plan API. They are not a final offer from any college or lender.
- Everything the student types stays in their browser. The only network calls are to `plan.gradbuddy.io`.
- AI tools helped write this project. See [docs/description.md](docs/description.md) for the full disclosure.
