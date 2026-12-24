# CollegeFit: Which colleges can you actually afford?

**Cosmo Hacks 2026. Middle/High School division. Working solo. Built by Udipta Patgiri.**

Live app: https://udworld5-svg.github.io/collegefit/
Code: https://github.com/udworld5-svg/collegefit

## The problem

A high school student has a list of colleges in mind and no idea what each one will actually cost their family. Sticker prices are scary and misleading, financial aid letters arrive late, and loan numbers are hard to turn into a monthly payment a teenager can feel. The real question is simple, but almost nobody answers it in plain words: **which of these colleges can I afford, and what would I have to change to afford the one I want?**

## What it does

CollegeFit is a free, phone-first web app that answers that one question using the live GradBuddy Plan API.

1. The student answers four things: home state, family income per year, intended major, and degree type (bachelor's or master's).
2. The app loads that state's colleges from GradBuddy and shows a searchable list with a public/private filter.
3. The student picks 2 to 4 colleges. For each one the app calls the GradBuddy plan endpoint and shows a card with:
   - total borrowed,
   - total repaid with interest,
   - the suggested monthly payment (or the lowest payment that would work when no plan fits),
   - starting salary for that college and major,
   - money left each month from starting pay,
   - a plain verdict: **Fits**, **Tight** or **No plan**,
   - the API's own explanation lines, the API's "fixes" when a plan does not fit, and a link to the full plan on GradBuddy.
4. A **What if** panel changes family income, parent contribution, monthly saving while studying, or housing. Every plan re-runs and each card shows the change from the previous numbers (for example "-$10,000 vs before") and whether the verdict moved (for example "Tight to Fits"), so cause and effect is visible.
5. A **ranking** orders the picked colleges from most to least affordable, each with one sentence a 16-year-old understands.
6. The comparison is saved on the device in `localStorage`, a **share link** restores it from the URL on another device, and **Print for parents** builds a readable one-page summary.
7. If the network or the API is down, the app falls back to a bundled **saved sample** of real GradBuddy responses (clearly labelled), and a service worker keeps the app itself open offline after the first visit.

## How it works

- **Verdict rule.** GradBuddy answers with an outcome kind (`plan` or `no-plan`). If there is no plan, the verdict is **No plan**. If a plan exists, CollegeFit compares the suggested monthly payment with gross monthly starting pay: 15% or less is **Fits**, more than 15% is **Tight**. For a no-plan answer the app shows the borrowed amount, the lowest payment that would work, the total repaid at that payment, the API's explanation and the API's fixes.
- **Ranking.** Fits comes before Tight, which comes before No plan. Inside one verdict, the college whose payment takes the smallest share of starting pay ranks higher, with total repaid as the tie-breaker.
- **API calls.** `GET /v1/colleges?state=MN`, `GET /v1/colleges/<unit_id>/majors?degree_type=bachelors` (used while building the major list), and `POST /v1/plan` with partner `cosmo-collegefit`. The "monthly saving while studying" input is sent as the yearly `student_employment_contribution` field (monthly × 12).
- **Error handling.** Every call has a timeout and retries with backoff on network errors, 429 and 5xx. A 400 is not retried: the API's own message, `field` and `closest` values are shown so the student can fix the answer (for example, pick a valid major).
- **Saved sample.** `scripts/make-snapshot.mjs` captured real API answers on 24 December 2026: the Minnesota college list and 8 plan answers (University of Minnesota Twin Cities, Augsburg University, Bemidji State University, Minnesota State University-Mankato; Economics, bachelor's degree, family income $48,000, parent contribution $0 and $2,500). When the live API fails, the app tries an exact sample first. If the What-if answers differ, the card still shows the closest saved answer and says clearly that the sample did not move.
- **Offline.** A small service worker precaches the built app shell, so after one visit the app opens and works with no network at all. It never intercepts GradBuddy calls.
- **Privacy.** No account, no backend, no analytics. Answers stay in the browser; a share link only contains the numbers the student chooses to share.

## Technologies used

- Vite 6 and plain TypeScript (no framework), hand-written HTML templates and CSS.
- GradBuddy Plan API (live; no key; CORS open).
- Browser APIs: `fetch`, `AbortController`, `localStorage`, Cache Storage and Service Worker, `navigator.clipboard`, `window.print`.
- Vitest for unit tests, Playwright for end-to-end tests on the built site.
- GitHub Pages for hosting: `npm run deploy` builds the app and pushes `dist/` to the `gh-pages` branch.
- A small Node script using `curl` to capture the saved sample.
- ffmpeg and a text-to-speech voice for the demo video (build tooling only, not part of the app).

## AI disclosure

AI tools helped build this project. A coding agent (Freebuff, an AI coding assistant) wrote the first version of the code, the tests and the first draft of this description from my idea and instructions, and generated the demo video voiceover from my script. I reviewed the code, the app behaviour and the demo, made the final decisions about what the app should say and how it should look, and tested the flow before submitting. The money rules (Fits, Tight, No plan and the ranking) are my design choices on top of the GradBuddy answers.

## What was built during Cosmo Hacks

Everything in this repository was built inside the Cosmo Hacks build window (which opened 19 December 2026), starting on 24 December 2026. It is a new, standalone project and does not reuse code from any other project. The app is hosted on GitHub Pages from the `gh-pages` branch.

- The full CollegeFit app: setup, live college list, multi-college comparison, verdicts, ranking, What-if panel with change chips, share link, device saving, printable summary, and offline safety.
- A saved sample captured from the live GradBuddy API.
- 37 unit tests and 4 Playwright end-to-end tests (including one with the API blocked and one fully offline).
- Screenshots in `shots/` and a 2 minute 52 second demo video with a spoken voiceover and on-screen captions (included with the Devpost submission).

## How to run it

```bash
npm ci
npm run dev        # local dev server
npm run build      # type check + production build into dist/
npm run preview    # serve dist/ at http://localhost:4173/collegefit/
npm test           # unit tests
npx playwright install chromium
npm run test:e2e   # end-to-end tests against the built site
npm run snapshot   # refresh the saved sample from the live API (needs curl)
```

Deployment: `npm run deploy` runs the build and pushes `dist/` to the `gh-pages` branch, which GitHub Pages serves at https://udworld5-svg.github.io/collegefit/.

## Credits

- Plan data, college data and repayment engine: [GradBuddy Plan API](https://plan.gradbuddy.io), used with partner id `cosmo-collegefit`.
- Built for Cosmo Hacks 2026.
