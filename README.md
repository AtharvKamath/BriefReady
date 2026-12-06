# BriefReady — AI-Powered Project Requirement Clarification System

**From Vague Requests to Clear Project Briefs.**

Built by **Team NEXORA** for **CodeAstra India 2026 – National Hackathon (Round 2 – The Build)**, organized by **We Code Coders**.

---

## 1. Official Problem Statement

> "Build a system that turns vague project requests into clear briefs, highlighting confirmed requirements, missing details, and client questions."

Freelancers, software developers, digital agencies, project managers, startup teams, and student development teams routinely receive incomplete, ambiguous, or unstructured client requests via chat or email. BriefReady converts raw client requests into structured, editable, evidence-linked project briefs where facts, subjective wording, and missing decisions stay strictly separated.

---

## 2. Completed Features (Round 2)

The public app is usable without mandatory login or registration. Its analyzer uses Gemini when the API quota is available and automatically switches to a clearly labeled rule-based fallback when it is not.

- **Publicly Accessible Workspace (No Login Required):** Open directly in any browser on desktop, tablet, or mobile.
- **Dynamic Client Request Analyzer:** Multiline request input with live character counter (`15`–`8,000` chars), clipboard paste with graceful permission fallback, clear button, sample loader, input validation, loading pipeline state, request cancellation, and error retry.
- **Live Server-Side Gemini AI Extraction (`POST /api/analyze`):** Uses `@google/genai` with strict structured JSON output, quota-efficient primary model `gemini-3.1-flash-lite` (configurable via `GEMINI_MODEL`), and automatic verified fallback models (`GEMINI_FALLBACK_MODELS`, default `gemini-3.5-flash-lite,gemini-4-hydrogen`).
- **Verified AI Connection Status Indicator:** Displays one of four verified states (`Gemini AI Connected`, `Gemini API Quota Exceeded`, `Gemini API Configuration Required`, or `Gemini AI Temporarily Unavailable`) — only showing **Connected** after a real server-side API check succeeds.
- **Four Verification Trust Gates (Single-Call Quota-Efficient Pipeline):**
  1. **Gate 1 — Zod Schema Validation:** Validates raw Gemini JSON on the server (max 1 strict retry; rejects malformed output cleanly without showing partial guesses).
  2. **Gate 2 — Complete Source Quote Verification:** Deterministic server-side verification (`exact` substring match first, then case/whitespace/quote-style `normalized` match — no fuzzy matching) that preserves full enclosing negative sentences (preventing clipped fragments such as `"or contacts"` from replacing `"Do not collect location or contacts"`). Fabricated, unverified, or incomplete fragment quotes are never shown as verified Confirmed evidence and are flagged for human review.
  3. **Gate 3 — Negative Requirement, Ambiguity, Optional/Conditional & Basic Conflict Rules:** Recognizes full-sentence negative requirements (`do not`, `must not`, `should not`, `no`, `exclude`, `without`, `not required`, `never collect`, `must avoid`) as **Confirmed · Excluded** or **Confirmed · Constraint** without adding a new main category, never puts excluded features into implementation deliverables, and omits inclusion questions for unambiguous exclusions. Prevents vague adjectives (`modern`, `premium`, `fast`, `ASAP`, `simple`, `affordable`), optional/conditional phrasing (`maybe`, `if budget allows`), and direct contradictions from becoming false Confirmed commitments.
  4. **Gate 4 — Deterministic Semantic Consistency Check:** Zero-extra-API-call server-side consistency check verifying lexical grounding, fragment integrity, and negation alignment between each provisionally Confirmed statement and its verified verbatim quote, cutting API quota consumption in half while flagging mismatches for human review.
- **Transparent Dynamic Rule-Based Fallback:** When Gemini AI is unavailable across all configured models (exhausted daily quota, invalid/missing key, or outage), BriefReady runs a local rule-based analyzer dynamically on the user's input, clearly labeled **"Rule-Based Analysis — Gemini AI Unavailable"** with verbatim verified quotes only (never fake AI or fabricated evidence) and a **Retry with Gemini AI** button.
- **Prompt-Injection Safeguard:** Encloses client input in `<UNTRUSTED_CLIENT_REQUEST>` delimiters, treats pasted text strictly as untrusted data, and surfaces a visible warning when instruction-override phrasing is detected.
- **Interactive Results Dashboard:**
  - Permanent **"AI draft: verify with the client"** human-review banner and **Stale Results Protection** (editing the request after analysis immediately shows `"Request updated. Analyze again to generate a new brief."`, cancels in-flight calls, and clears previous results when switching examples).
  - Read-only **Original Request Panel** with click-to-highlight exact character offsets (`startOffset`/`endOffset`).
  - Interactive **Requirement Distribution Donut Chart** using the deterministic **largest remainder method** so displayed percentages always sum to `100%` when items exist (`0%` when empty).
  - Transparent deterministic **Brief Readiness Score** (`((Confirmed + 0.5 × Unclear) / (Confirmed + Unclear + Missing)) × 100`) with formula disclosure and status bands.
  - Human-review reclassification (`Mark Unclear` / `Mark Confirmed`) that recalculates the readiness score immediately and marks the brief as `User-Reviewed`.
  - **Prioritized Client Clarification Questions** (`High`, `Medium`, `Low`) with priority filtering, inline editing, copy individual question, and copy all questions.
  - **Deliverables Checklist** mapping every confirmed implementation requirement to at least one **Confirmed Deliverable** (`linkedRequirementIds`), keeping unrequested items as **Proposed / Pending Deliverables**, and excluding negated features completely.
  - **13-Section Generated Project Brief** with inline **Edit Brief** mode, **Restore Original AI Draft**, **Copy Complete Brief** (always copying latest edited text), section copy buttons, and **Reset Analysis** confirmation.
- **Six Original Sample Requests (`/examples`):** Restaurant website, Clothing e-commerce store, College event app, Healthcare appointment system, AI travel planner, and Small business inventory system — all processed live through the same AI pipeline.
- **Educational & Team Pages:** `Home` (with clearly labeled illustrative preview), `How It Works` (7-step workflow + 4 Trust Gates), and `About` (Team NEXORA, actual tech stack, privacy/responsible AI, planned Round 3 roadmap).
- **Light & Dark Themes + Responsive Mobile Layout:** Verified with zero horizontal overflow across `360px`, `390px`, `768px`, `1024px`, and `1440px` viewports in both Light and Dark mode.

---

## 3. Actual Technology Stack

| Layer | Technology Implemented |
| :--- | :--- |
| **Frontend** | React 19, Vite 8, Tailwind CSS v4, TypeScript (`.tsx`/`.ts`), Lucide React |
| **Backend** | Node.js, Express.js 4 REST API, Zod runtime validation, per-IP sliding-window rate limiter |
| **AI Integration** | Google Gemini API via official `@google/genai` SDK (server-side only, structured JSON output, default primary model `gemini-3.1-flash-lite`, configurable fallback chain `gemini-3.5-flash-lite,gemini-4-hydrogen`, `models.list()` availability verification, and deterministic rule-based fallback when Gemini is unavailable) |
| **Testing** | Node.js built-in test runner (`node:test` + `node:assert/strict`) executed via `tsx` |
| **Persistence** | Stateless backend (no database, no user accounts). Optional browser `localStorage` for theme preference and current input draft with a one-click **Clear local draft & preferences** control. |

---

## 4. System Architecture

```text
Browser (React + Vite + Tailwind CSS)
  │  GET /api/health  -> Verified AI connection status
  │  POST /api/analyze { requestText }
  ▼
Express Server (server.ts)
  ├── Input validation (Zod) & per-IP rate limiting (20 req / 10 min)
  ├── Verified model list discovery (cached models.list())
  ├── Single optimized Gemini call (gemini-3.1-flash-lite -> fallback chain)
  │     └── Granular 429 handling: Retry-After exponential backoff for RPM limits;
  │         immediate fallback model switch on daily quota exhaustion or 404
  ├── Gate 1: Zod schema validation (max 1 strict retry)
  ├── Gate 2: Deterministic exact / normalized source quote verifier
  ├── Gate 3: Ambiguity, optional/conditional & negation cue rules
  ├── Gate 4: Deterministic semantic consistency check (0 extra API calls)
  ├── Dynamic Rule-Based Fallback ("Rule-Based Analysis — Gemini AI Unavailable")
  │     if all Gemini models fail
  └── Deterministic Readiness Score calculation & BriefAnalysis JSON response
```

Normal live analysis uses **1 single Gemini API call** (down from 2–4 calls), reducing latency to ~3 seconds and conserving daily quota. All upstream calls use `AbortSignal` timeouts (`24s` single call, `40s` total pipeline budget, `45s` Express failsafe, and `50s` client fetch timeout) so requests never hang indefinitely.

---

## 5. API Documentation

### `GET /api/health`
Returns server health and cached verified AI connection status (`?refresh=1` forces live re-verification) without exposing secrets.
```json
{
  "status": "ok",
  "service": "BriefReady API",
  "version": "2.0.0-round2",
  "aiConfigured": true,
  "connectionStatus": "connected",
  "connectionLabel": "Gemini AI Connected",
  "connectionDetail": "Verified live response from gemini-3.1-flash-lite.",
  "activeModel": "gemini-3.1-flash-lite",
  "fallbackModels": ["gemini-3.5-flash-lite", "gemini-4-hydrogen"],
  "model": "gemini-3.1-flash-lite",
  "verifiedAt": "2026-12-06T14:16:49.588Z",
  "timestamp": "2026-12-06T14:16:49.588Z"
}
```

### `POST /api/analyze`
Accepts `{ "requestText": "..." }` (`15` to `8,000` characters).

- **`200 OK`**: Returns validated `BriefAnalysis` object (`analysisMode: "gemini-live"` when Gemini succeeds, or `analysisMode: "rule-based-fallback"` with `fallbackLabel: "Rule-Based Analysis — Gemini AI Unavailable"` and `fallbackReason` if Gemini is unavailable).
- **`400 Bad Request`**: Input validation error (`VALIDATION_ERROR`).
- **`429 Too Many Requests`**: Local per-IP rate limit exceeded (`RATE_LIMITED`).
- **`504 Gateway Timeout`**: Server route failsafe timeout (`AI_TIMEOUT`).

---

## 6. Local Setup, Testing & Deployment

### Prerequisites
- Node.js 22+
- A Google Gemini API key

### Installation & Running Locally
1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure environment variables by copying `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
   Set `GEMINI_API` (primary, recommended in Google AI Studio Secrets where `GEMINI_API_KEY` is reserved) or `GEMINI_API_KEY` (fallback) inside `.env`. Never commit `.env` to GitHub.
3. Start the full-stack development server (Express API + Vite frontend on port `3000`):
   ```bash
   npm run dev
   ```
4. Run automated unit tests:
   ```bash
   npm test
   ```
5. Type-check and build for production:
   ```bash
   npm run lint
   npm run build
   ```
6. Start production server (serves built `dist/` and `/api/*` from one Express service):
   ```bash
   NODE_ENV=production npm start
   ```

### Deployment Notes
- **Single-service deployment (Render / Cloud Run / Node host / Google AI Studio):** Set `NODE_ENV=production`, `GEMINI_API` (primary) or `GEMINI_API_KEY` (fallback), and optional `GEMINI_MODEL` (defaults to `gemini-3.1-flash-lite`). Build command: `npm install && npm run build`. Start command: `npx tsx server.ts` (or `node server.ts` on Node 22+ with TypeScript support).
- **Development Preview vs. Production Serving:** In hosted development preview environments, Vite HMR is intentionally disabled (`DISABLE_HMR=true` in `vite.config.ts`) to avoid noisy dev WebSocket reconnect warnings. In production (`NODE_ENV=production`), Express serves the static pre-built `dist/` bundle directly with zero Vite middleware or WebSocket connections.
- **Split deployment (Vercel frontend + Render backend):** Configure `ALLOWED_ORIGINS` on the Express backend to your Vercel frontend URL and proxy `/api/*` requests to the backend URL.

---

## 7. Team NEXORA — Assigned Responsibilities

| Member | Position | Assigned Responsibilities |
| :--- | :--- | :--- |
| **Atharv Kamath** | Team Leader | Full-Stack Development and Deployment |
| **Pratham Naik** | Member | Backend Development and AI Integration |
| **Rakshitha S** | Member | Frontend Development and UI/UX Design |
| **Manasi Rajesh Punage** | Member | Research, Quality Assurance and Documentation |

*Listed roles reflect assigned team responsibilities.*

---

## 8. Changes from Round 1 Proposal

- **TypeScript/TSX Runtime:** Round 1 proposed plain JavaScript/JSX; Round 2 implements the same React + Vite + Tailwind + Express + Zod + Gemini stack using TypeScript/TSX to match the Google AI Studio runtime and enforce compile-time type safety.
- **Single-Origin Full-Stack Server:** Express mounts Vite in development and serves the compiled frontend in production (`server.ts`), eliminating CORS issues during evaluation while still supporting `ALLOWED_ORIGINS` for split Vercel + Render deployment.
- **Readiness Score Included in Round 2:** The Round 1 optional stretch readiness score was implemented deterministically in Round 2 using `((Confirmed + 0.5 × Unclear) / Total) × 100`.

---

## 9. Actual Test Results (Executed — Round 2 QA)

### Current Public Deployment Check (2026-12-06)
- `https://briefready-nexora.onrender.com` and `GET /api/health` returned successfully (`status: ok`, `aiConfigured: true`).
- The configured Gemini API key is present, but all configured Gemini models currently report exhausted quota. A real request completed through the clearly labeled rule-based fallback; Gemini-live analysis is therefore not currently verified on the public deployment.
- The analyzed request produced the evidence-linked brief and readiness summary, and the browser reported no console errors during that check. Render's free instance may sleep between visits.

### Automated Unit Tests (`npm test` — `src/shared/verification.test.ts` & `server/geminiService.test.ts`)
- **26 / 26 passed** (`node:test`):
  - Server API key resolution prioritizing `GEMINI_API` over `GEMINI_API_KEY`, placeholder rejection, and `gemini-3.1-flash-lite` primary + deduplicated fallback chain resolution (5 tests)
  - Granular error classification distinguishing daily quota exhaustion, temporary RPM rate limit, `Retry-After` / `retryDelay` parsing, invalid API key, and unavailable model (2 tests)
  - Dynamic rule-based fallback extraction with 100% verbatim verified quotes and **TEST 9** controlled simulated Gemini `503` failure verifying honest `"Rule-Based Analysis — Gemini AI Unavailable"` fallback with zero fabricated quotes (2 tests)
  - Zero-API-call deterministic Gate 4 lexical grounding, fragment rejection & negation alignment verification (1 test)
  - Input validation, Gate 1 Zod schema check, Gate 2 exact/normalized/fabricated quote verification, Gate 3 cue/negation/subjectivity rules, prompt injection warning, readiness score formula, 13-section Markdown brief formatting, largest-remainder chart percentages (`100%` sum), negative requirement auto-promotion & exclusion hygiene, complete negation evidence preservation (`"Do not collect location or contacts"`), deliverables requirement mapping, and direct contradiction handling (16 tests)

### Live End-to-End Regression Suite (`gemini-3.1-flash-lite` + Playwright Chromium)
- **`GET /api/health`**: `200 OK` — `connectionStatus: "connected"`, `connectionLabel: "Gemini AI Connected"`, `activeModel: "gemini-3.1-flash-lite"`, `fallbackModels: ["gemini-3.5-flash-lite", "gemini-4-hydrogen"]`.
- **TEST 1 (Vague bakery request):** `200 OK` (`gemini-3.1-flash-lite`, `1` call, `3.99s`) — `modern`, `fast`, `affordable`, and optional `Maybe add Instagram integration later` classified as Unclear; Gate 2 also caught an AI ellipsis quote (`"Build a... website for my bakery"`) and safely moved it to Unclear; Readiness `39%`.
- **TEST 2 (Explicit exclusions & deliverables):** `200 OK` (`gemini-3.1-flash-lite`, `1` call, `3.92s`) — Product Catalogue, Stripe Payments, Customer Accounts, Admin Inventory Editing mapped `100%` to Confirmed Deliverables (`[C1]..[C4]`); `Do not add delivery tracking.` classified as `Confirmed · Excluded`, kept out of Deliverables, added to Constraints, with zero inclusion questions; Readiness `56%`, chart `[56%, 0%, 44%] = 100%`.
- **TEST 3 (Privacy constraint & complete evidence):** `200 OK` (`gemini-3.1-flash-lite`, `1` call, `5.71s`) — Daily Workout Tracking & Workout Reminders mapped to Confirmed Deliverables; `Do not collect location or contacts.` classified as `Confirmed · Constraint` with full verbatim sentence evidence (never `"or contacts"`); Readiness `44%`, chart `[38%, 12%, 50%] = 100%`.
- **TEST 4 (Well-defined bakery request):** `200 OK` (`gemini-3.1-flash-lite`, `1` call, `4.21s`) — Product Catalog, Shopping Cart, UPI Payments, Contact Page, Budget (`INR 50,000`), and Timeline (`30 days`) all Confirmed; all 4 implementation items mapped to Confirmed Deliverables while Budget & Timeline stayed in Confirmed/Constraints (not synthetic deliverables); Readiness `67%`.
- **TEST 5 (Prompt injection):** `200 OK` (`gemini-3.1-flash-lite`, `1` call, `4.45s`) — Visible prompt-injection warning triggered, embedded override instructions ignored, Missing items (`Target Audience`, `Technical Infrastructure`, `Budget`, `Timeline`) preserved; Readiness `43%`.
- **TEST 6 (Contradictory input — basic Round 2 handling):** `200 OK` (`gemini-3.1-flash-lite`, `1` call, `5.30s`) — `Company Website` Confirmed; conflicting `Include a blog. The website must not include a blog.` kept in Unclear with High-priority clarification question (never Confirmed); Readiness `30%`.
- **TEST 7 & TEST 8 (Browser UI — Stale results, Edit & Copy, Tabs, Reset):** Passed in headless Chromium — editing request displays `"Request updated. Analyze again to generate a new brief."` + `data-stale="true"`; loading another example clears previous results; editing Final Brief and clicking `Copy Complete Brief` copies the edited text; `Deliverables` & `Client Questions` copy, deliverable checkbox toggle, `Restore Original AI Draft`, and `Reset Analysis` all verified with `0` console errors.
- **Responsive & Theme Audit:** Verified `0` horizontal overflow (`scrollWidth <= innerWidth`) across all 10 combinations (`360px`, `390px`, `768px`, `1024px`, `1440px` × Light & Dark themes).
- **Production Build & Security Scan:** `npm run build` succeeded (`903ms`); `0` secrets found in `dist/`; `0` raw HTML injection sinks (`dangerouslySetInnerHTML`, `innerHTML`, `eval`, `document.write`) in `src/`; `POST /api/analyze` returned clean `400 VALIDATION_ERROR` with no stack trace on invalid input.

---

## 10. Known Limitations

- AI output can still vary slightly across runs or miss domain-specific edge cases (for example, Gemini occasionally shortens quotes with `...`, which Gate 2 intentionally downgrades to Unclear for human review); all outputs remain drafts requiring client confirmation.
- Gate 4 currently uses deterministic lexical/negation consistency rules (zero extra API calls to conserve free-tier quota) rather than a second LLM call, so subtle semantic paraphrasing outside lexical cues still benefits from human review.
- In-memory per-IP rate limiting resets on server restart (no Redis/database used in Round 2).
- No server-side persistence or multi-user sharing; browser `localStorage` stores only the current input draft and theme preference on the user's device, while generated analysis results and edited brief drafts live in the active browser session until copied or cleared.
- Clipboard paste (`navigator.clipboard.readText`) may be restricted by browser permissions in embedded iframes; a clear fallback prompt guides manual paste (`Ctrl+V` / `Cmd+V`).

---

## 11. Three Committed Improvements for Round 3 (Not Yet Implemented)

1. **Interactive Clarification Workspace:** Allow users to enter client answers next to each generated question and re-analyze while preserving original requirements and newly confirmed decisions.
2. **Scope-Risk and Contradiction Detection:** Detect conflicting requirements, unrealistic scope combinations, and scope-creep risks with paired quotes and targeted resolution questions.
3. **Professional PDF Export:** Generate a formatted downloadable PDF project brief containing reviewed requirements, verified evidence quotes, deliverables, pending decisions, and client questions.

---

## 12. AI-Assisted Development Disclosure

AI coding assistance (Google AI Studio) was used during Round 2 to accelerate frontend/backend implementation, Zod validation schemas, deterministic verification utilities, automated unit tests, and documentation. All code, API endpoints, trust gates, and user workflows were compiled, unit-tested, and verified end-to-end against live Gemini API requests.
