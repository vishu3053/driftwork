<p align="center">
  <img src="mobile/assets/logo.png" width="96" alt="Driftwork logo" />
</p>

<h1 align="center">Driftwork</h1>
<p align="center"><b>Remote work, steered by AI.</b><br/>
A cross-platform (iOS · Android · Web) remote-jobs app with a team of AI career agents.</p>

---

## Screenshots

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/onboarding.png" width="200" alt="Onboarding" /><br/><sub>Onboarding</sub></td>
    <td align="center"><img src="docs/screenshots/welcome.png" width="200" alt="Welcome" /><br/><sub>Welcome</sub></td>
    <td align="center"><img src="docs/screenshots/signup.png" width="200" alt="Sign up" /><br/><sub>Sign up</sub></td>
    <td align="center"><img src="docs/screenshots/discover-light.png" width="200" alt="Discover" /><br/><sub>Discover</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/job-light.png" width="200" alt="Job details + AI tools" /><br/><sub>Job details + AI tools</sub></td>
    <td align="center"><img src="docs/screenshots/copilot-light.png" width="200" alt="Career Copilot (streaming, sources)" /><br/><sub>Career Copilot (streaming, sources)</sub></td>
    <td align="center"><img src="docs/screenshots/copilot-email-light.png" width="200" alt="Copilot drafts a follow-up" /><br/><sub>Copilot drafts a follow-up</sub></td>
    <td align="center"><img src="docs/screenshots/tracker-light.png" width="200" alt="Tracker + weekly summary" /><br/><sub>Tracker + weekly summary</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/application-light.png" width="200" alt="Reminders, interview, notes" /><br/><sub>Reminders, interview, notes</sub></td>
    <td align="center"><img src="docs/screenshots/company-light.png" width="200" alt="Company page" /><br/><sub>Company page</sub></td>
    <td align="center"><img src="docs/screenshots/profile-light.png" width="200" alt="Profile strength + resume import" /><br/><sub>Profile strength + resume import</sub></td>
    <td align="center"><img src="docs/screenshots/settings-light.png" width="200" alt="Settings, security & alerts" /><br/><sub>Settings, security & alerts</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/discover-dark.png" width="200" alt="Discover (dark)" /><br/><sub>Discover (dark)</sub></td>
    <td align="center"><img src="docs/screenshots/job-dark.png" width="200" alt="Job details (dark)" /><br/><sub>Job details (dark)</sub></td>
    <td align="center"><img src="docs/screenshots/copilot-dark.png" width="200" alt="Copilot (dark)" /><br/><sub>Copilot (dark)</sub></td>
    <td align="center"><img src="docs/screenshots/tracker-dark.png" width="200" alt="Tracker (dark)" /><br/><sub>Tracker (dark)</sub></td>
  </tr>
</table>

<sub>Captured from the Expo web build with live listings from the job boards, company career sites and Hacker News. The profile, tracker and Copilot chats hold sample data.</sub>

## What it does

Driftwork helps people find remote jobs that actually fit them, and then helps them land those jobs.

| Feature | What it does |
|---|---|
| **Accounts & security** | Animated splash, onboarding, sign up / log in or guest mode, **Sign in with Google and Apple**, **email verification**, password reset, **change password and email** in Settings, and an optional **Face ID / fingerprint app lock**. |
| **Discover** | Live remote job feed from job boards, company career sites and Hacker News with search, category chips, job-type and salary filters, **sort by newest, salary or match**, pull-to-refresh. **Hide** a job or mark it **Not interested** (fed back into matching). Saved jobs are **cached for offline use**. |
| **Saved searches & alerts** | Save any search and get a **push notification** when new jobs match it. |
| **Company pages** | Every open role at a company, one tap from any job. |
| **AI Match Agent** | Scores jobs 0–100 against your profile (skills, seniority, location, salary, visa needs) with reasons and missing skills, then sorts the feed by best match. |
| **Career Copilot** (agent) | Chat with a tool-using AI agent. Replies **stream in word by word**; chats are **saved** and you can keep several. It searches jobs, reads postings, pulls market stats, checks your applications, saves jobs, **sets follow-up reminders** and **drafts follow-up emails**. Each reply shows the steps it took and **which listings it drew on**. **Voice input**, and a **daily AI limit** shown in the app. |
| **Resume Tailor** | Generates a headline, summary, achievement bullets, ATS keywords and a cover letter for a specific job, without inventing experience. |
| **Interview Coach** | Likely interview questions for a job, why they're asked, answer tips based on your background, questions to ask, and a prep checklist. |
| **Application Tracker** | Pipeline from Saved → Applied → Interview → Offer / Closed. **Follow-up reminders** (set automatically when you apply), **interview dates added to your calendar**, a **notes timeline** per application, **CSV export** and a **weekly progress summary**. |
| **Profile** | **Upload a resume PDF to fill it in**, skill suggestions as you type, a **profile-strength meter**, and preferences for time zone, salary currency and visa sponsorship. Synced to your account when signed in. |
| Light / dark / system theme, haptics, deep links (`driftwork://`) | |

## Architecture

```mermaid
flowchart LR
  subgraph App["mobile/ · React Native + Expo Router"]
    UI[Screens: Onboarding · Auth · Discover · Copilot · Tracker · Profile · Job · Settings]
    Store[(AsyncStorage cache + SecureStore session token)]
  end
  subgraph API["server/ · Node.js + Express"]
    Auth[Auth: scrypt hashes + JWT]
    Jobs[Job aggregator: 10+ sources, de-duplicated, skill-tagged]
    DB[(SQLite: users · profiles · tracker · jobs)]
    Feat[AI workflows: match · tailor · interview]
    Agent[Copilot agent loop + tools]
  end
  Boards[(Job boards · company career sites · Hacker News · Adzuna)]
  LLM[[Gemini API (default) or Claude API]]
  UI <--> Store
  UI -- REST --> Auth
  UI -- REST --> Jobs
  UI -- REST --> Feat
  UI -- REST --> Agent
  Jobs --> Boards
  Jobs --> DB
  Auth --> DB
  Feat --> LLM
  Agent --> LLM
  Agent -- tool calls --> Jobs
```

### Where data is stored

| Data | Where |
|---|---|
| Accounts | `server/data/driftwork.db` (SQLite via Node's built-in `node:sqlite`). Passwords are salted **scrypt** hashes, never plain text. |
| Password reset codes | 6 digits, stored hashed in SQLite, valid 15 minutes and 5 tries, emailed over SMTP (printed in the server console during local development). A reset signs out every other session. |
| Session | A signed JWT (30 days), kept in the device keychain with `expo-secure-store` (web falls back to local storage). |
| Profile and tracker | Cached on the device (AsyncStorage). When signed in, also stored in SQLite and synced, so they follow the account. Jobs saved as a guest are merged into the account on sign-in. Signing out clears them from the device. |
| Copilot chats, hidden jobs, saved searches | Device, and SQLite when signed in (synced). Match scores stay on the device. |
| Reminders and app lock | Local notifications on the device; the Face ID / fingerprint check never leaves the phone. |
| AI usage | One row per user per day in SQLite, for the daily limit. |
| Job listings | Cached in SQLite per source, so restarts don't re-hit the job boards. |

SQLite keeps the project zero-setup. For production, swap `server/src/db.js` for Postgres (Supabase, Neon) and set `JWT_SECRET`.

**Why a backend?** The AI provider's API key must never ship inside a mobile app, where anyone could extract it. The server holds the key, runs the agent loop, caches job data, and validates job IDs, so the client can't inject arbitrary prompt text.

### How the Copilot agent works
`server/src/ai/agent.js` runs a function-calling agent loop. The same loop works on Gemini or Claude: `server/src/ai/llm.js` picks the provider, and each one lives in `server/src/ai/providers/`.

1. It sends the conversation, the user's profile and eight tools: `search_jobs`, `list_categories`, `get_job_details`, `get_market_insights`, `save_job`, `get_my_applications`, `add_reminder` and `draft_follow_up_email`.
2. The model decides which tools to call. Independent calls run in parallel, and all of their results go back in one message.
3. The loop repeats (up to 8 rounds) until the model answers.
4. The response includes the reply, a **step trail** (each tool call with a summary), the jobs it mentioned, the **sources** it drew on, and **actions** (save a job, set a reminder, an email draft), which the app applies. Emails are only drafted; the user sends them.
5. `POST /api/agent/chat/stream` sends the same thing as server-sent events: `step` and `text` events as they happen, then `done`.

The single-shot features (`server/src/ai/features.js`) use **structured outputs** (a strict JSON schema), so results render as native UI (score bars, chips, accordions) instead of raw text.

## Tech stack

- **Mobile:** React Native 0.88, Expo SDK 58, Expo Router (file-based routing), JavaScript, AsyncStorage, expo-linear-gradient, expo-haptics, expo-web-browser
- **UI & motion:** React Native Reanimated 4 (spring layout and entrance animations), Gesture Handler, react-native-svg, and [Reacticx](https://www.reacticx.com) components (spring press, toasts, skeleton shimmer, rolling numbers, progress ring, accordion, shimmer text). They were converted to JavaScript and live in `mobile/src/components/rx`.
- **Design:** "Midnight Lime" theme (ink, lime and lavender, inspired by current Dribbble mobile shots), Plus Jakarta Sans, floating pill tab bar
- **Accounts:** expo-secure-store, expo-splash-screen, expo-font
- **Backend:** Node.js 22.13+, Express, `@anthropic-ai/sdk`, SQLite (`node:sqlite`), jsonwebtoken, express-rate-limit
- **AI:** Google Gemini by default (`gemini-3.5-flash-lite`, free tier, via `@google/genai`), or Anthropic Claude (`claude-haiku-5-5`, via `@anthropic-ai/sdk`) with `AI_PROVIDER=claude`. Both use function calling and JSON-schema structured output. A free offline mode covers the case with no credentials (below).
- **Data:** six free remote-job board APIs, the public career-site APIs of 35 tech companies (Greenhouse, Ashby, Lever), Hacker News "Who is hiring?" and, with a free key, Adzuna, refreshed every 3–12 hours, plus bundled sample data for offline demos

### Job sources

| Source | Endpoint | Notes |
|---|---|---|
| [Remotive](https://remotive.com) | `remotive.com/api/remote-jobs` | Asks for at most ~4 requests a day, so it refreshes every 6 hours |
| [Remote OK](https://remoteok.com) | `remoteok.com/api` | Must link back to Remote OK and name it as the source |
| [Jobicy](https://jobicy.com) | `jobicy.com/api/jobs` | Credit Jobicy and send applicants to the original URL; includes salaries |
| [Himalayas](https://himalayas.app) | `himalayas.app/jobs/api` | Large feed with salaries, seniority and location limits |
| [Working Nomads](https://www.workingnomads.com) | `workingnomads.com/api/exposed_jobs/` | Curated remote jobs |
| [Arbeitnow](https://www.arbeitnow.com) | `arbeitnow.com/api/job-board-api` | Mixed feed; only `remote: true` jobs are kept |
| Company career sites on [Greenhouse](https://www.greenhouse.com), [Ashby](https://www.ashbyhq.com) and [Lever](https://www.lever.co) | `boards-api.greenhouse.io/v1/boards/{company}/jobs`, `api.ashbyhq.com/posting-api/job-board/{company}`, `api.lever.co/v0/postings/{company}` | The public job-board APIs these companies publish their openings through. Jobs come straight from employers such as GitLab, Stripe, Datadog, Coinbase, Mozilla, Anthropic, OpenAI, Notion, Linear, Supabase and Ramp. Only remote roles are kept (Ashby's hybrid roles are left out), at most 25 per company. Add companies with `COMPANY_BOARDS` |
| [Hacker News](https://news.ycombinator.com) "Who is hiring?" | `hn.algolia.com/api/v1` | The newest monthly thread; top-level posts that say REMOTE are parsed into jobs (company, role, location, salary). Posts from people looking for work are skipped |
| [Adzuna](https://www.adzuna.com) *(optional)* | `api.adzuna.com/v1/api/jobs/{country}/search/{page}` | Only runs when `ADZUNA_APP_ID` and `ADZUNA_APP_KEY` are set (free key from [developer.adzuna.com](https://developer.adzuna.com)). Covers the UK, US and India by default; remote listings only. Each Adzuna job shows a "Jobs by Adzuna" link, as its terms ask. Its free key is for personal and academic use: a commercial product needs a licence from Adzuna |

Every job keeps its `source` and original `url`: the app shows "via <source>", the Apply button opens the original page (for company sites, the company's own careers page), and Settings lists each source with a link and its last refresh.

**Skill tags.** Many sources only tag a job with its department, so the server also reads each posting for about 50 technologies (React, TypeScript, Python, Kubernetes, …) and adds them as tags. Searching or matching by your tech stack then works the same across every source.

**What about LinkedIn?** LinkedIn has no public jobs API, and its terms forbid scraping, so Driftwork doesn't read it. Many of the same roles are covered anyway: companies post them on their own career sites (Greenhouse, Ashby, Lever), which Driftwork reads directly.

## Project structure

```
Project/
├── mobile/                 # Expo app (iOS, Android, Web)
│   ├── app.json            # name, icons, scheme, bundle ids
│   ├── assets/             # app icon, splash, logo (assets/brand/*.svg are the sources)
│   └── src/
│       ├── app/            # routes (Expo Router)
│       │   ├── _layout.js
│       │   ├── (tabs)/     # index (Discover), copilot, tracker, profile
│       │   ├── account/    # verify email, change password, change email
│       │   ├── company/    # all open roles at a company
│       │   ├── searches.js, hidden-jobs.js
│       │   └── job/[id].js # job details + AI tools
│       ├── api/client.js   # API calls + offline fallback
│       ├── components/     # JobCard, UI primitives, AppLock, Notifications, VoiceButton, …
│       ├── context/        # AppContext (persisted state)
│       ├── data/           # sample jobs
│       ├── theme.js
│       └── utils/          # notifications, calendar, files, tracker CSV
└── server/                 # Express API + AI agents
    └── src/
        ├── index.js        # routes
        ├── auth.js         # accounts, email codes; social.js: Google / Apple sign-in
        ├── alerts.js       # saved searches + push alerts for new matches
        ├── jobs.js         # job fetching, normalizing, search, market stats
        └── ai/
            ├── llm.js      # picks the provider; offline detection
            ├── providers/  # gemini.js, claude.js
            ├── prompts.js  # profile/job text (minimal personal data for Gemini)
            ├── offline.js  # free fallbacks: keyword matching, job-search Copilot
            ├── features.js # match, tailor, interview (structured outputs)
            ├── resume.js   # resume PDF → profile
            ├── usage.js    # per-user daily AI limit
            └── agent.js    # Career Copilot agent loop + tools
```

## Getting started

**Prerequisites:** Node.js 22.13+ (for the built-in `node:sqlite`), and the Expo Go app on your phone, or an iOS simulator / Android emulator.

### 1. Start the API server
```bash
cd server
npm install
cp .env.example .env      # then add a free Gemini API key (see below)
npm run dev               # → http://localhost:4000
```

**Offline mode (free):** without AI credentials the server still runs everything else. Job matching falls back to keyword scoring (skills, seniority, location and salary). The Copilot runs a ranked keyword search: skills in the question are matched against job titles and tags first, then results are ordered by fit with your profile. Resume tailoring and interview prep give a basic version built only from your profile and the posting. The app labels all of these as offline. Settings shows whether AI is on. `GET /api/health` reports it as `ai.live`.

**AI setup** (only needed to turn AI on):
- **Gemini (default, free tier):** create a key at [Google AI Studio](https://aistudio.google.com/apikey) and set `GEMINI_API_KEY` in `server/.env`. On the free tier Google may use prompts to improve its products and human reviewers may read them, so the server leaves out the user's name and contact details. The free tier also can't be offered to users in the EEA, Switzerland or the UK. With billing enabled, set `GEMINI_PAID_TIER=true`.
- **Claude (paid credits):** set `AI_PROVIDER=claude`, then run `ant auth login` (install with `brew install anthropics/tap/ant`) or set `ANTHROPIC_API_KEY`.
- `AI_MODEL` overrides the model for either provider.

**Daily limit:** each user gets `AI_DAILY_LIMIT` AI requests a day (default 40). After that the app switches to the free offline mode until midnight UTC, and the Copilot screen and Settings show what's left.

**Sign in with Google / Apple (optional):** create OAuth client IDs in Google Cloud Console, put them in `GOOGLE_CLIENT_IDS` (server) and `EXPO_PUBLIC_GOOGLE_*_CLIENT_ID` (`mobile/.env`). For Apple, set `APPLE_CLIENT_IDS` to your bundle identifier. The buttons only appear when configured; the server verifies every ID token against Google's or Apple's public keys.

**Email (optional):** verification and password reset codes are printed in the server console until you set `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS` and `MAIL_FROM` in `server/.env`. Any SMTP provider works, including free ones (Gmail with an app password, Brevo, Resend).

### 2. Start the app
```bash
cd mobile
npm install
cp .env.example .env      # set EXPO_PUBLIC_API_URL
npx expo start            # press i (iOS), a (Android), w (web), or scan the QR with Expo Go
```

> **Development build for native features.** Expo Go runs most of the app, but Face ID, Sign in with Apple, push notifications, the calendar and voice recording need a development build: `npx expo run:ios` / `npx expo run:android`, or `npx eas-cli build --profile development`. Push alerts also need an EAS project ID (`npx eas-cli init`). On the web, alerts show as in-app toasts, interviews download as `.ics` files and voice input uses the browser's speech recognition.

> **Testing on a real phone?** Keep the phone and computer on the same network (Wi-Fi, or the phone's hotspot) and open the app in Expo Go from the QR code. In development the app talks to the API on the same computer that serves the app, so `EXPO_PUBLIC_API_URL=http://localhost:4000` works on the phone too. Set it to a full address only for a server elsewhere.

### API endpoints

| Method | Path | Description |
|---|---|---|
| GET | `/api/health` | Status, model, live vs sample data |
| POST | `/api/auth/signup` | `{ name, email, password }` → `{ token, user }` (rate-limited) |
| POST | `/api/auth/login` | `{ email, password }` → `{ token, user }` (rate-limited) |
| POST | `/api/auth/forgot-password` | `{ email }` → emails a 6-digit reset code (same reply whether or not the account exists) |
| POST | `/api/auth/reset-password` | `{ email, code, password }` → `{ token, user }`; signs out other sessions |
| POST | `/api/auth/social/:provider` | `google` or `apple`: `{ idToken }` → `{ token, user }` |
| GET / DELETE | `/api/me` | Current user / delete the account and its data |
| POST | `/api/me/verify-email`, `/api/me/verify-email/resend` | Verify the email with a 6-digit code |
| PUT | `/api/me/password` | Change (or first set) the password; signs out other sessions |
| POST | `/api/me/email`, `/api/me/email/confirm` | Change email: code sent to the new address |
| GET / PUT / DELETE | `/api/me/feedback[/:jobId]` | Hidden / not-interested jobs |
| GET / POST / PATCH / DELETE | `/api/me/searches[/:id]` | Saved searches with alerts |
| POST / DELETE | `/api/me/push-tokens` | Register a device for push alerts |
| GET / PUT / DELETE | `/api/me/chats[/:id]` | Saved Copilot chats |
| GET | `/api/me/usage` | AI requests used today and the limit |
| GET / PUT | `/api/me/profile` | Synced career profile |
| GET | `/api/me/tracker` | Synced tracker |
| POST | `/api/me/tracker/merge` | Merge a device's tracker into the account (newest wins) |
| PUT / DELETE | `/api/me/tracker/:jobId` | Save or update / remove one job |
| GET | `/api/sources` | Each job source's status, count and last refresh |
| GET | `/api/jobs?q=&category=&jobType=&location=&minSalary=&company=&sort=` | Search jobs (`sort`: `date` or `salary`) |
| GET | `/api/companies/:name` | A company's open roles |
| GET | `/api/skills?q=` | Skill suggestions |
| GET | `/api/jobs/:id` | One job |
| GET | `/api/categories` | Categories |

AI routes below need a signed-in user (`Authorization: Bearer <token>`) and are rate-limited per user, to protect the AI budget.

| Method | Path | Description |
|---|---|---|
| POST | `/api/ai/match` | `{ profile, jobIds[] }` → match scores |
| POST | `/api/ai/tailor` | `{ profile, jobId }` → tailored resume and cover letter |
| POST | `/api/ai/interview` | `{ profile, jobId }` → interview prep |
| POST | `/api/ai/resume` | `{ base64 }` (PDF) → profile fields from a resume PDF (works offline too) |
| POST | `/api/ai/transcribe` | `{ base64, mimeType }` (audio) → `{ text }` (voice input on phones) |
| POST | `/api/agent/chat` | `{ profile, history[] }` → `{ reply, steps, jobs, actions, sources, usage }` |
| POST | `/api/agent/chat/stream` | Same, as server-sent events (`step`, `text`, `done`) |

## Building for the stores

```bash
cd mobile
npx eas-cli@latest build --platform all   # cloud builds for iOS and Android
```
Before publishing, change `ios.bundleIdentifier` and `android.package` in `app.json`, and deploy the server somewhere public (Render, Railway, Fly.io) so the app doesn't depend on your laptop.

## Roadmap ideas

- Score new jobs for alerts with the match agent, not only keywords
- Two-way calendar sync (update or remove an event when the interview moves)
- Evaluation set for the match agent (measure scoring quality as prompts change)

## Credits

Job listings come from the free public APIs of [Remotive](https://remotive.com), [Remote OK](https://remoteok.com), [Jobicy](https://jobicy.com), [Himalayas](https://himalayas.app), [Working Nomads](https://www.workingnomads.com) and [Arbeitnow](https://www.arbeitnow.com), the public job-board APIs of companies hosted on [Greenhouse](https://www.greenhouse.com), [Ashby](https://www.ashbyhq.com) and [Lever](https://www.lever.co), [Hacker News](https://news.ycombinator.com) via the [Algolia HN API](https://hn.algolia.com/api), and optionally [Adzuna](https://www.adzuna.com). Each listing links back to its original posting.
Sample jobs in `server/src/data/seedJobs.json` describe fictional companies.

## License

MIT © 2026
