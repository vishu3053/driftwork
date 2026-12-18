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
    <td align="center"><img src="docs/screenshots/discover-dark.png" width="200" alt="Discover" /><br/><sub>Discover</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/job-dark.png" width="200" alt="Job details + AI tools" /><br/><sub>Job details + AI tools</sub></td>
    <td align="center"><img src="docs/screenshots/copilot-dark.png" width="200" alt="Career Copilot" /><br/><sub>Career Copilot</sub></td>
    <td align="center"><img src="docs/screenshots/tracker-dark.png" width="200" alt="Application tracker" /><br/><sub>Application tracker</sub></td>
    <td align="center"><img src="docs/screenshots/profile-dark.png" width="200" alt="Profile" /><br/><sub>Profile</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/settings-dark.png" width="200" alt="Settings & job sources" /><br/><sub>Settings & job sources</sub></td>
    <td align="center"><img src="docs/screenshots/discover-light.png" width="200" alt="Discover (light)" /><br/><sub>Discover (light)</sub></td>
    <td align="center"><img src="docs/screenshots/job-light.png" width="200" alt="Job details (light)" /><br/><sub>Job details (light)</sub></td>
    <td align="center"><img src="docs/screenshots/tracker-light.png" width="200" alt="Tracker (light)" /><br/><sub>Tracker (light)</sub></td>
  </tr>
</table>

<sub>Captured from the Expo web build with live listings from the six job boards. The profile and tracker hold sample data.</sub>

## What it does

Driftwork helps people find remote jobs that actually fit them, and then helps them land those jobs.

| Feature | What it does |
|---|---|
| **Onboarding, accounts & splash** | Animated launch splash, three-slide onboarding, sign up / log in (or continue as a guest), password reset by emailed code, and Settings with theme switcher, job-source status and account deletion. |
| **Discover** | Live remote job feed from six job boards with search, category chips, job-type and salary filters, pull-to-refresh. Works offline with sample data. |
| **AI Match Agent** | Scores jobs 0–100 against your profile (skills, seniority, location, salary) with reasons and missing skills, then sorts the feed by best match. |
| **Career Copilot** (agent) | Chat with a tool-using AI agent that searches the job board, reads postings, pulls market stats and saves jobs to your tracker. The app shows every step the agent took. |
| **Resume Tailor** | Generates a headline, summary, achievement bullets, ATS keywords and a cover letter for a specific job, without inventing experience. |
| **Interview Coach** | Likely interview questions for a job, why they're asked, answer tips based on your background, questions to ask, and a prep checklist. |
| **Application Tracker** | Pipeline from Saved → Applied → Interview → Offer / Closed, with counts and notes. |
| **Profile** | Skills, experience level, location, salary goal and resume text. Synced to your account when signed in. |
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
    Jobs[Job aggregator: 6 sources, de-duplicated]
    DB[(SQLite: users · profiles · tracker · jobs)]
    Feat[AI workflows: match · tailor · interview]
    Agent[Copilot agent loop + tools]
  end
  Boards[(Remotive · Remote OK · Jobicy · Himalayas · Working Nomads · Arbeitnow)]
  Claude[[Claude API]]
  UI <--> Store
  UI -- REST --> Auth
  UI -- REST --> Jobs
  UI -- REST --> Feat
  UI -- REST --> Agent
  Jobs --> Boards
  Jobs --> DB
  Auth --> DB
  Feat --> Claude
  Agent --> Claude
  Agent -- tool calls --> Jobs
```

### Where data is stored

| Data | Where |
|---|---|
| Accounts | `server/data/driftwork.db` (SQLite via Node's built-in `node:sqlite`). Passwords are salted **scrypt** hashes, never plain text. |
| Password reset codes | 6 digits, stored hashed in SQLite, valid 15 minutes and 5 tries, emailed over SMTP (printed in the server console during local development). A reset signs out every other session. |
| Session | A signed JWT (30 days), kept in the device keychain with `expo-secure-store` (web falls back to local storage). |
| Profile and tracker | Cached on the device (AsyncStorage). When signed in, also stored in SQLite and synced, so they follow the account. Jobs saved as a guest are merged into the account on sign-in. Signing out clears them from the device. |
| Match scores and Copilot chat | Device only. |
| Job listings | Cached in SQLite per source, so restarts don't re-hit the job boards. |

SQLite keeps the project zero-setup. For production, swap `server/src/db.js` for Postgres (Supabase, Neon) and set `JWT_SECRET`.

**Why a backend?** The Claude API key must never ship inside a mobile app, where anyone could extract it. The server holds the key, runs the agent loop, caches job data, and validates job IDs, so the client can't inject arbitrary prompt text.

### How the Copilot agent works
`server/src/ai/agent.js` runs an agent loop on the Claude Messages API:

1. It sends the conversation, the user's profile and five tools: `search_jobs`, `list_categories`, `get_job_details`, `get_market_insights` and `save_job`.
2. Claude decides which tools to call. Independent calls run in parallel, and all of their results go back in one message.
3. The loop repeats (up to 8 rounds) until Claude answers.
4. The response includes the reply, a **step trail** (each tool call with a summary), the jobs it mentioned, and **actions** (for example `save_job`), which the app applies to the tracker (and syncs, when signed in).

The single-shot features (`server/src/ai/features.js`) use **structured outputs** (a strict JSON schema), so results render as native UI (score bars, chips, accordions) instead of raw text.

## Tech stack

- **Mobile:** React Native 0.88, Expo SDK 58, Expo Router (file-based routing), JavaScript, AsyncStorage, expo-linear-gradient, expo-haptics, expo-web-browser
- **UI & motion:** React Native Reanimated 4 (spring layout and entrance animations), Gesture Handler, react-native-svg, and [Reacticx](https://www.reacticx.com) components (spring press, toasts, skeleton shimmer, rolling numbers, progress ring, accordion, shimmer text). They were converted to JavaScript and live in `mobile/src/components/rx`.
- **Design:** "Midnight Lime" theme (ink, lime and lavender, inspired by current Dribbble mobile shots), Plus Jakarta Sans, floating pill tab bar
- **Accounts:** expo-secure-store, expo-splash-screen, expo-font
- **Backend:** Node.js 22.13+, Express, `@anthropic-ai/sdk`, SQLite (`node:sqlite`), jsonwebtoken, express-rate-limit
- **AI:** Claude (`claude-haiku-5-5` by default, the cheapest current model; set `CLAUDE_MODEL=claude-opus-5-5` for the strongest) with tool use and structured outputs, plus a free offline mode (below)
- **Data:** six free, keyless remote-job APIs (below), refreshed every 3–6 hours, plus bundled sample data for offline demos

### Job sources

| Source | Endpoint | Notes |
|---|---|---|
| [Remotive](https://remotive.com) | `remotive.com/api/remote-jobs` | Asks for at most ~4 requests a day, so it refreshes every 6 hours |
| [Remote OK](https://remoteok.com) | `remoteok.com/api` | Must link back to Remote OK and name it as the source |
| [Jobicy](https://jobicy.com) | `jobicy.com/api/jobs` | Credit Jobicy and send applicants to the original URL; includes salaries |
| [Himalayas](https://himalayas.app) | `himalayas.app/jobs/api` | Large feed with salaries, seniority and location limits |
| [Working Nomads](https://www.workingnomads.com) | `workingnomads.com/api/exposed_jobs/` | Curated remote jobs |
| [Arbeitnow](https://www.arbeitnow.com) | `arbeitnow.com/api/job-board-api` | Mixed feed; only `remote: true` jobs are kept |

Every job keeps its `source` and original `url`: the app shows "via <source>", the Apply button opens the board's own page, and Settings lists each source with a link and its last refresh.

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
│       │   └── job/[id].js # job details + AI tools
│       ├── api/client.js   # API calls + offline fallback
│       ├── components/     # JobCard, UI primitives
│       ├── context/        # AppContext (persisted state)
│       ├── data/           # sample jobs
│       ├── theme.js
│       └── utils/
└── server/                 # Express API + AI agents
    └── src/
        ├── index.js        # routes
        ├── jobs.js         # job fetching, normalizing, search, market stats
        └── ai/
            ├── claude.js   # SDK wrapper, errors, prompt helpers
            ├── features.js # match, tailor, interview (structured outputs)
            └── agent.js    # Career Copilot agent loop + tools
```

## Getting started

**Prerequisites:** Node.js 22.13+ (for the built-in `node:sqlite`), and the Expo Go app on your phone, or an iOS simulator / Android emulator.

### 1. Start the API server
```bash
cd server
npm install
cp .env.example .env      # then add your Claude credentials (see below)
npm run dev               # → http://localhost:4000
```

**Offline mode (free):** without Claude credentials the server still runs everything else. Job matching falls back to keyword scoring (skills, seniority, location and salary), the Copilot does a plain job search, and the app labels these results as offline. Resume tailoring and interview prep need AI. Settings shows whether AI is on. `GET /api/health` reports it as `ai.live`.

**Claude credentials** (only needed to turn AI on):
- Easiest: install Anthropic's CLI (`brew install anthropics/tap/ant`) and run `ant auth login`. This is a browser sign-in to a Claude Console account, and no key is needed.
- Or: create an API key in the [Claude Console](https://platform.claude.com) and set `ANTHROPIC_API_KEY` in `server/.env`.

**Email (optional):** password reset codes are printed in the server console until you set `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS` and `MAIL_FROM` in `server/.env`. Any SMTP provider works, including free ones (Gmail with an app password, Brevo, Resend).

### 2. Start the app
```bash
cd mobile
npm install
cp .env.example .env      # set EXPO_PUBLIC_API_URL
npx expo start            # press i (iOS), a (Android), w (web), or scan the QR with Expo Go
```

> **Testing on a real phone?** `localhost` on the phone is the phone itself. Set `EXPO_PUBLIC_API_URL=http://<your-computer's-LAN-IP>:4000` (on macOS: `ipconfig getifaddr en0`) and keep the phone on the same Wi-Fi.

### API endpoints

| Method | Path | Description |
|---|---|---|
| GET | `/api/health` | Status, model, live vs sample data |
| POST | `/api/auth/signup` | `{ name, email, password }` → `{ token, user }` (rate-limited) |
| POST | `/api/auth/login` | `{ email, password }` → `{ token, user }` (rate-limited) |
| POST | `/api/auth/forgot-password` | `{ email }` → emails a 6-digit reset code (same reply whether or not the account exists) |
| POST | `/api/auth/reset-password` | `{ email, code, password }` → `{ token, user }`; signs out other sessions |
| GET / DELETE | `/api/me` | Current user / delete the account and its data |
| GET / PUT | `/api/me/profile` | Synced career profile |
| GET | `/api/me/tracker` | Synced tracker |
| POST | `/api/me/tracker/merge` | Merge a device's tracker into the account (newest wins) |
| PUT / DELETE | `/api/me/tracker/:jobId` | Save or update / remove one job |
| GET | `/api/sources` | Each job source's status, count and last refresh |
| GET | `/api/jobs?q=&category=&jobType=&location=&minSalary=` | Search jobs |
| GET | `/api/jobs/:id` | One job |
| GET | `/api/categories` | Categories |

AI routes below need a signed-in user (`Authorization: Bearer <token>`) and are rate-limited per user, to protect the Claude budget.

| Method | Path | Description |
|---|---|---|
| POST | `/api/ai/match` | `{ profile, jobIds[] }` → match scores |
| POST | `/api/ai/tailor` | `{ profile, jobId }` → tailored resume and cover letter |
| POST | `/api/ai/interview` | `{ profile, jobId }` → interview prep |
| POST | `/api/agent/chat` | `{ profile, history[] }` → `{ reply, steps, jobs, actions }` |

## Building for the stores

```bash
cd mobile
npx eas-cli@latest build --platform all   # cloud builds for iOS and Android
```
Before publishing, change `ios.bundleIdentifier` and `android.package` in `app.json`, and deploy the server somewhere public (Render, Railway, Fly.io) so the app doesn't depend on your laptop.

## Roadmap ideas

- Stream Copilot replies token by token (SSE)
- Push notifications for new high-match jobs (a scheduled background agent)
- Sign in with Apple / Google
- Resume PDF upload and parsing
- Evaluation set for the match agent (measure scoring quality as prompts change)

## Credits

Job listings come from the free public APIs of [Remotive](https://remotive.com), [Remote OK](https://remoteok.com), [Jobicy](https://jobicy.com), [Himalayas](https://himalayas.app), [Working Nomads](https://www.workingnomads.com) and [Arbeitnow](https://www.arbeitnow.com). Each listing links back to its original posting.
Sample jobs in `server/src/data/seedJobs.json` describe fictional companies.

## License

MIT © 2026
