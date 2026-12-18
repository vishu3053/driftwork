<p align="center">
  <img src="mobile/assets/logo.png" width="96" alt="Driftwork logo" />
</p>

<h1 align="center">Driftwork</h1>
<p align="center"><b>Remote work, steered by AI.</b><br/>
A cross-platform (iOS · Android · Web) remote-jobs app with a team of AI career agents.</p>

---

## What it does

Driftwork helps people find remote jobs that actually fit them, and then helps them land those jobs.

| Feature | What it does |
|---|---|
| **Discover** | Live remote job feed with search, category chips, job-type and salary filters, pull-to-refresh. Works offline with sample data. |
| **AI Match Agent** | Scores jobs 0–100 against your profile (skills, seniority, location, salary) with reasons and missing skills, then sorts the feed by best match. |
| **Career Copilot** (agent) | Chat with a tool-using AI agent that searches the job board, reads postings, pulls market stats and saves jobs to your tracker. The app shows every step the agent took. |
| **Resume Tailor** | Generates a headline, summary, achievement bullets, ATS keywords and a cover letter for a specific job, without inventing experience. |
| **Interview Coach** | Likely interview questions for a job, why they're asked, answer tips based on your background, questions to ask, and a prep checklist. |
| **Application Tracker** | Pipeline from Saved → Applied → Interview → Offer / Closed, with counts and notes. |
| **Profile** | Skills, experience level, location, salary goal and resume text, stored only on the device. |
| Light / dark mode, haptics, deep links (`driftwork://`) | |

## Architecture

```mermaid
flowchart LR
  subgraph App["mobile/ · React Native + Expo Router"]
    UI[Screens: Discover · Copilot · Tracker · Profile · Job]
    Store[(AsyncStorage: profile, tracker, matches, chat)]
  end
  subgraph API["server/ · Node.js + Express"]
    Jobs[Job service: fetch, normalize, cache]
    Feat[AI workflows: match · tailor · interview]
    Agent[Copilot agent loop + tools]
  end
  Remotive[(Remotive public API)]
  Claude[[Claude API]]
  UI <--> Store
  UI -- REST --> Jobs
  UI -- REST --> Feat
  UI -- REST --> Agent
  Jobs --> Remotive
  Feat --> Claude
  Agent --> Claude
  Agent -- tool calls --> Jobs
```

**Why a backend?** The Claude API key must never ship inside a mobile app, where anyone could extract it. The server holds the key, runs the agent loop, caches job data, and validates job IDs, so the client can't inject arbitrary prompt text.

### How the Copilot agent works
`server/src/ai/agent.js` runs an agent loop on the Claude Messages API:

1. It sends the conversation, the user's profile and five tools: `search_jobs`, `list_categories`, `get_job_details`, `get_market_insights` and `save_job`.
2. Claude decides which tools to call. Independent calls run in parallel, and all of their results go back in one message.
3. The loop repeats (up to 8 rounds) until Claude answers.
4. The response includes the reply, a **step trail** (each tool call with a summary), the jobs it mentioned, and **actions** (for example `save_job`), which the app applies locally because the user's data lives on the device.

The single-shot features (`server/src/ai/features.js`) use **structured outputs** (a strict JSON schema), so results render as native UI (score bars, chips, accordions) instead of raw text.

## Tech stack

- **Mobile:** React Native 0.88, Expo SDK 58, Expo Router (file-based routing), JavaScript, AsyncStorage, expo-linear-gradient, expo-haptics, expo-web-browser
- **UI & motion:** React Native Reanimated 4 (spring layout and entrance animations), Gesture Handler, react-native-svg, and [Reacticx](https://www.reacticx.com) components (spring press, toasts, skeleton shimmer, rolling numbers, progress ring, accordion, shimmer text). They were converted to JavaScript and live in `mobile/src/components/rx`.
- **Backend:** Node.js 22+, Express, `@anthropic-ai/sdk`
- **AI:** Claude (`claude-opus-5-5` by default) with tool use, structured outputs and server-side refusal fallbacks
- **Data:** [Remotive](https://remotive.com) public remote-jobs API (cached for 6 hours, attributed and linked back as its terms require), plus bundled sample data for offline demos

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

**Prerequisites:** Node.js 22+, and the Expo Go app on your phone, or an iOS simulator / Android emulator.

### 1. Start the API server
```bash
cd server
npm install
cp .env.example .env      # then add your Claude credentials (see below)
npm run dev               # → http://localhost:4000
```

**Claude credentials** (only the AI features need them; jobs work without):
- Easiest: install Anthropic's CLI (`brew install anthropics/tap/ant`) and run `ant auth login`. This is a browser sign-in to a Claude Console account, and no key is needed.
- Or: create an API key in the [Claude Console](https://platform.claude.com) and set `ANTHROPIC_API_KEY` in `server/.env`.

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
| GET | `/api/jobs?q=&category=&jobType=&location=&minSalary=` | Search jobs |
| GET | `/api/jobs/:id` | One job |
| GET | `/api/categories` | Categories |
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
- More job sources (merge and de-duplicate across boards)
- Push notifications for new high-match jobs (a scheduled background agent)
- Accounts and cloud sync (Supabase or Firebase)
- Resume PDF upload and parsing
- Evaluation set for the match agent (measure scoring quality as prompts change)

## Credits

Job listings come from the [Remotive](https://remotive.com) public API. Each listing links back to its original Remotive posting.
Sample jobs in `server/src/data/seedJobs.json` describe fictional companies.

## License

MIT © 2026
