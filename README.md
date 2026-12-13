# BriefReady — AI-Powered Project Requirement Clarification System

**From Vague Requests to Clear Project Briefs.**

Built by **Team NEXORA** (Mangalore Institute of Technology & Engineering — MITE) for **CodeAstra India 2026 — National Hackathon (Round 3 — The Final Build)**, organized by **We Code Coders**. Team NEXORA qualified among the **Top 50 finalists** out of more than 1,000 registered teams.

- **Live Production Website (Render, US Region):** https://briefready-nexora-us.onrender.com/
- **GitHub Repository:** https://github.com/AtharvKamath/BriefReady

---

## 1. Official Problem Statement

> "Build a system that turns vague project requests into clear briefs, highlighting confirmed requirements, missing details, and client questions."

Freelancers, software developers, digital agencies, project managers, startup teams, and student development teams routinely receive incomplete, contradictory, or unstructured client requests via chat or email. BriefReady converts raw client requests into structured, editable, evidence-linked project briefs where facts, vagueness, missing decisions, and scope risks stay strictly separated.

---

## 2. Completed Features (Round 2 Core + Round 3 Final Build)

All features below are implemented and working end-to-end without mandatory login or registration:

### Round 3 Major Improvements (All 3 Delivered)
1. **Interactive Client Clarification Workspace (`POST /api/reanalyze`):**
   - Answer generated client clarification questions directly inside the workspace with quick-select options (Yes/No or structured choices) plus free-text replies, as well as **Not decided yet** and **Skip question** controls.
   - Live progress counters (`Answered`, `Not decided`, `Skipped`, `Remaining`) where skipped, undecided, and vague free-text replies (e.g., *"Maybe later, not sure yet."*) never inflate answered counts, never become false confirmed commitments, and never falsely mark contradiction risks as `Resolved`.
   - **Mixed Positive + Unresolved Answer Separation & Compound Requirement Preservation:** Separates positive confirmations from unresolved decisions and pending onboarding dependencies within the same answer across all domains (e.g., accepted payment methods such as UPI/COD vs. unselected payment gateway, unselected e-commerce platform, unapproved merchant account, hosting vs. unpurchased domain, or design direction vs. missing reference sites). Partial answers to compound requirements preserve remaining unresolved sub-domains, update current risk explanations while preserving `originalExplanation` and original supporting evidence verbatim, and deduplicate overlapping deliverables and pending decisions.
   - **Authoritative Canonical Requirement Preservation & Stable Cross-Cycle Identifiers:** Treats AI regeneration output as proposed updates reconciled deterministically against the authoritative prior requirement set (`previousRequirements`), preventing unanswered missing or unclear requirements (such as budget, timeline, target audience, or hosting/platform) from silently disappearing during partial clarification updates. Every entity uses immutable internal identifiers (`stableId` on requirements, risks, questions, and deliverables; `answerId` on clarification answers; `cycleId` on clarification rounds), while display question identifiers (`Q1, Q2, Q3...`) are globally monotonic and never reused across cycles (`nextQuestionNumber`), eliminating historical `Q1` collision and cross-domain contamination.
   - Multi-round clarification retention (`priorAnswers` + canonical `previousRequirements` + `previousQuestions`) preserves previously confirmed decisions across Round 1 → Round 2+ regenerations while keeping the original client request verbatim and recording every quote's exact provenance: **`From Original Client Request`** vs. **`From Clarification Answer (Q#)`**, plus preserved **`historicalEvidence`** whenever a contradiction is resolved.
   - Dedicated **Clarification Answer Evidence** callout inside the Original Request panel lets users click any clarification-derived quote without triggering false "not matched in original request" errors.
   - **Clarification Answer Traceability** and **Before & After Clarification Comparison** display exact mathematical readiness score deltas (`updated - original`, positive, zero, or negative — never inflated), newly confirmed items, resolved ambiguities, resolved risks, and how each submitted answer changed requirements and deliverables. Whenever requirement clarification reaches 100% while open implementation dependencies remain (e.g., future scheduled client content delivery), BriefReady keeps the unchanged readiness formula and explicitly distinguishes requirement clarification completeness from implementation readiness in the UI, Markdown, and PDF export.
   - **Original vs. Latest Snapshot Switcher**, **Clarification History Drawer**, safe confirmation warning before overwriting manually edited briefs, and automatic preservation of original brief and answers if a regeneration request fails.
2. **Dedicated Scope-Risk & Contradiction Detection Module (`Risk Assessment` Tab):**
   - Evaluates six distinct risk categories:
     1. **Contradictory Requirements** (requires paired, server-verified conflicting evidence quotes — e.g. `"The website must include a blog"` vs. `"The website must not include a blog"`, with bidirectional synchronization between Contradiction Risks and requirement status)
     2. **Scope Creep Risks**
     3. **Budget & Scope Risks** (qualified mismatch flagging without inventing arbitrary cost estimates)
     4. **Timeline & Scope Risks** (qualified mismatch flagging without inventing arbitrary timelines; never confuses scheduled content-delivery dates with project launch timelines)
     5. **Dependency Risks** (unspecified third-party providers, unselected e-commerce platforms, unapproved merchant/email onboarding, or deferred client assets; strictly enforces domain-validated risk-to-answer traceability and keeps unresolved gateway/platform risks open when only payment methods such as UPI/COD are named)
     6. **Privacy & Security Risks** (strictly guarded so explicit privacy exclusions such as `"Do not collect location or contacts"` or `"Do not store Aadhaar numbers"` are never false-flagged as privacy violations)
   - Every risk requires verified supporting evidence (fabricated AI quotes are discarded), displays linked `relatedRequirementIds`, updates its current explanation upon resolution or partial resolution without implying implementation is already built, and preserves `originalExplanation` and original supporting evidence verbatim. Well-specified risk-free requests display the honest empty state: *"No significant risks identified in the provided information."*
   - Canonical question deduplication merges duplicate contradiction and platform/gateway questions across AI and risk outputs into a single clear question while keeping distinct canonical decisions (e.g., budget, timeline, payment provider, e-commerce platform, email provider, content delivery) strictly separate and re-asking still-unresolved domains when mixed answers leave them unselected.
   - Tracks risk status (`Open`, `Open · Schedule Confirmed`, `Open · Account Pending`, `Open · Partially Resolved`, `Needs Clarification`, `Resolved` — transitioning to `Resolved` only when supported by a decisive, domain-matched submitted clarification answer), includes one-click **"Answer in Clarification Workspace"** jump links, and stays strictly separate from the Brief Readiness Score formula.
   - When Gemini AI is unavailable, clearly discloses limited rule-based risk assessment mode.
3. **Professional Downloadable A4 Portrait PDF Export (`Download Project Brief PDF`):**
   - Client-side multi-page A4 PDF generation using `jsPDF` + `jspdf-autotable` with vector BriefReady logo header, dynamic first-row height pagination guards (`rowPageBreak: 'avoid'`, `showHead: 'everyPage'`) to prevent orphaned section headings or table headers, unbroken `Known Constraints:` / `Pending Decisions:` subheadings, clean wrapped typography, sanitized Unicode punctuation/currency (`₹` → `INR ` to prevent garbled WinAnsi glyphs), and `Page X of Y` footers.
   - Includes Executive Summary, Original Client Request, Clarification Summary, Brief Readiness Summary (plus explicit implementation dependency distinction note when applicable), Confirmed Requirements & Explicit Exclusions with verified evidence provenance and preserved `historicalEvidence`, Unclear Requirements, Missing Information, Scope-Risk & Contradiction Assessment table with updated current explanations and preserved original risk context, Confirmed vs. Proposed Deliverables, Client Clarification Questions (preserving exact non-reused `Q#` identifiers), Constraints, Pending Decisions, and a concise **Reviewer-Edited Brief Additions & Modifications (User-Edited Appendix)** whenever the reviewer makes incremental manual edits in the Final Brief editor (avoiding redundant multi-page brief duplication while falling back to full edited text if extensively rewritten).
   - Exported filename format: `BriefReady_<ProjectName>_Project_Brief.pdf`.

### Round 2 Core Features & Round 3 Reliability Enhancements
- **Publicly Accessible Workspace (No Accounts or Server Database):** Open directly in any browser on desktop, tablet, or mobile.
- **Dynamic Client Request Analyzer:** Multiline request input (`20`–`5,000` chars), clipboard paste with graceful fallback, sample loader (6 realistic domain examples), input validation, cancellation, duplicate-submission prevention, and retry controls.
- **Live Server-Side Gemini AI Integration:** Uses `@google/genai` with primary model `gemini-3.1-flash-lite` (`GEMINI_API` prioritized over `GEMINI_API_KEY`) and verified fallback models (`gemini-3.5-flash-lite`, `gemini-4-hydrogen`), plus a verified 4-state AI connection status badge.
- **Four Verification Trust Gates:**
  1. **Gate 1 — Zod Schema Validation** (strict server-side schema validation; max 1 strict retry).
  2. **Gate 2 — Source & Clarification Quote Verification** (exact and normalized substring matching across original request and clarification answers; preserves complete enclosing negative sentences).
  3. **Gate 3 — Negative Requirements, Clause-Scoped Contradictions, Ambiguity & Conditional Cue Rules** (recognizes full-sentence negations as `Confirmed · Excluded` or `Confirmed · Constraint`, keeps excluded items out of deliverables, prevents vague/optional/conditional phrasing from becoming false commitments, and scopes negation checks to clauses so compound sentences are never falsely flagged).
  4. **Gate 4 — Deterministic Semantic Consistency Check** (zero-extra-API-call lexical grounding and negation alignment check).
- **Evidence Highlight Carryover Fix:** Obsolete evidence highlights are automatically cleared whenever the request, analysis run, snapshot view, or stale state changes, with offset bounds guards.
- **Versioned Local Browser Project Recovery (`STORAGE_SCHEMA_VERSION = 3`):** Automatically saves and restores draft text, original and latest analysis, clarification answers/history, latest edited brief, and theme preference across browser refreshes using Zod-validated `localStorage`. Corrupted or outdated storage entries are detected and safely reset without crashing, and users can wipe all local data at any time via **Clear Saved Project Data**.
- **Light & Dark Themes + Mobile-First Responsive Layout:** Verified with `0px` horizontal overflow across `360px`, `390px`, `768px`, `1024px`, and `1440px` viewports in both Light and Dark modes.

---

## 3. Actual Technology Stack

| Layer | Technology Implemented |
| :--- | :--- |
| **Frontend** | React 19, Vite 8, Tailwind CSS v4, TypeScript (`.tsx`/`.ts`), Lucide React |
| **Backend** | Node.js 22, Express.js 4 REST API (`/api/health`, `/api/analyze`, `/api/reanalyze`), Zod runtime validation, per-IP sliding-window rate limiter (`40` req / `10` min) |
| **AI & Verification** | Google Gemini API via `@google/genai` SDK (server-side only, structured JSON output, default primary model `gemini-3.1-flash-lite`, configurable fallback chain) + 4-gate verification & 6-category scope-risk engine + dynamic rule-based fallback |
| **PDF Export** | `jsPDF` + `jspdf-autotable` (client-side A4 Portrait multi-page export with WinAnsi Unicode sanitization) |
| **Persistence & Recovery** | Stateless backend (no server database or accounts). Versioned, Zod-validated browser `localStorage` (`briefready_project_state_v3`) for local refresh recovery with one-click **Clear Saved Project Data** |
| **Testing** | Node.js built-in test runner (`node:test` + `node:assert/strict`) via `tsx` + Playwright Chromium E2E & PDF stream verification |

---

## 4. System Architecture

```text
Browser (React 19 + Vite 8 + Tailwind CSS v4 + jsPDF)
  │  GET  /api/health      -> Verified AI connection status (v3.0.0-round3)
  │  POST /api/analyze     -> { requestText }
  │  POST /api/reanalyze   -> { originalRequest, clarificationRound, previousSummary, previousRequirements, priorAnswers, answers }
  │  Local Recovery        -> Versioned Zod-validated localStorage (unencrypted, device-only)
  │  PDF Export            -> Client-side A4 PDF with verified evidence, risks & latest edits
  ▼
Express Server (server.ts — Node 22 native TS compatible)
  ├── Input validation (Zod), 192KB JSON cap & per-IP rate limiting (40 req / 10 min)
  ├── Verified model discovery & single-call Gemini extraction (gemini-3.1-flash-lite -> fallback chain)
  ├── Untrusted data delimiters (<UNTRUSTED_CLIENT_REQUEST> + <UNTRUSTED_CLARIFICATION_ANSWERS>)
  ├── Gate 1: Zod schema validation (max 1 strict retry)
  ├── Gate 2: Exact / normalized quote verifier with strict provenance tracking
  ├── Gate 3: Clause-scoped negation, ambiguity, optional/conditional & contradiction rules
  ├── Gate 4: Deterministic semantic consistency check (0 extra API calls)
  ├── Deterministic Clarification Incorporation & Anti-Contamination (answerId + domain validation)
  ├── Authoritative Canonical Requirement Preservation (prevents unanswered requirement loss)
  ├── Scope-Risk & Contradiction Engine (6 categories, 7-check domain-isolated risk resolution)
  ├── End-to-End Cross-Reference Validator (immutable stableIds, non-reused monotonic Q-IDs, deliverable link repair)
  ├── Dynamic Rule-Based Fallback ("Rule-Based Analysis — Gemini AI Unavailable") when AI fails
  └── Deterministic Readiness Score & BriefAnalysis JSON response
```

---

## 5. API Documentation

### `GET /api/health`
Returns server health and cached verified AI connection status (`?refresh=1` forces live re-verification) without exposing secrets (`version: "3.0.0-round3"`).

### `POST /api/analyze`
Accepts `{ "requestText": "..." }` (`20` to `5,000` characters).
- **`200 OK`**: Validated `BriefAnalysis` object including `risks`, `riskAssessmentMode`, `trustGateSummary`, and `analysisMode` (`"gemini-live"` or `"rule-based-fallback"`).
- **`400 Bad Request`**: Input validation error (`VALIDATION_ERROR`).
- **`429 Too Many Requests`**: Local per-IP rate limit exceeded (`RATE_LIMITED`).
- **`504 Gateway Timeout`**: Server failsafe timeout (`AI_TIMEOUT`).

### `POST /api/reanalyze`
Accepts `{ "originalRequest": "...", "clarificationRound": 1, "previousSummary": { ... }, "previousRequirements": [ ... ], "priorAnswers": [ ... ], "answers": [ ... ] }` (requires at least one answered clarification question; supports up to `60` mixed `answered`, `not_decided`, and `skipped` entries across multiple rounds).
- **`200 OK`**: Updated `BriefAnalysis` preserving `originalRequest` verbatim, retaining prior-round confirmed decisions, tagging clarification-derived items with `evidenceSource: "clarification_answer"`, `evidenceQuestionId`, and preserved `historicalEvidence`, attaching `clarificationTrace` and `stableId`s, synchronizing Contradiction Risk statuses bidirectionally, and keeping vague or deferred answers unconfirmed.
- **`400 Bad Request`**: Validation error (`INVALID_INPUT` / `VALIDATION_ERROR`).
- **`429 Too Many Requests` / `504 Gateway Timeout`**: Rate limit or server failsafe timeout; frontend preserves original analysis and all typed answers.

---

## 6. Local Setup, Testing & Render Deployment

### Prerequisites
- Node.js 22+ and npm 10+ (synchronized with `package-lock.json`)
- A Google Gemini API key

### Installation & Running Locally
```bash
npm ci
cp .env.example .env
# Set GEMINI_API (primary) or GEMINI_API_KEY (fallback) in .env
npm run dev
```

### Verification Commands
```bash
npm ci        # Deterministic install synchronized with package-lock.json
npm run lint  # Strict TypeScript check (tsc --noEmit)
npm run build # Production Vite build into dist/
npm test      # Runs all 129 unit & regression tests across 10 suites
NODE_ENV=production npm start # Native Node 22 production start (node server.ts)
```

### Render Deployment (US Region)
- **Build Command:** `npm ci && npm run build`
- **Start Command:** `npm start` (`node server.ts` on Node 22+; all server-imported modules use explicit `.ts` relative specifiers)
- **Environment Variables:** `NODE_ENV=production`, `GEMINI_API` (or `GEMINI_API_KEY`), optional `GEMINI_MODEL=gemini-3.1-flash-lite`, optional `GEMINI_FALLBACK_MODELS=gemini-3.5-flash-lite,gemini-4-hydrogen`.

---

## 7. Team NEXORA — Assigned Responsibilities

**Institution:** Mangalore Institute of Technology & Engineering (MITE)

| Member | Position | Assigned Responsibilities |
| :--- | :--- | :--- |
| **Atharv Kamath** | Team Leader | Full-Stack Development and Deployment |
| **Pratham Naik** | Member | Backend Development and AI Integration |
| **Rakshitha S** | Member | Frontend Development and UI/UX Design |
| **Manasi Rajesh Punage** | Member | Research, Quality Assurance and Documentation |

*Listed roles reflect assigned team responsibilities.*

---

## 8. Privacy, Responsible AI & Local Browser Storage

- **No Server Database or Accounts:** BriefReady does not require sign-up or store client requests in a backend database.
- **Server-Side API Keys Only:** `GEMINI_API` and `GEMINI_API_KEY` remain strictly server-side and are never included in frontend bundles, browser logs, API error payloads, or exported PDFs.
- **Local Browser Recovery Notice:** To prevent lost work on accidental page refreshes, your active draft, analysis snapshots, clarification answers, edited brief, and theme preference are saved locally in this browser's `localStorage` (**unencrypted**, device-local only, never synced to a remote server). Users can wipe all local data in one click via **Clear Saved Project Data** in the Footer or About page.
- **Human Review Required:** Every output carries a permanent **"AI draft: verify with the client"** reminder. Avoid entering passwords, API keys, personal identifiers, or confidential business secrets.

---

## 9. Actual Internal Verification Results (Automated Suite & Live Browser Checks)

*Note: Results below reflect internal automated tests and internal Playwright browser verification executed during development. Final release readiness remains subject to independent QA verification.*

### Automated Unit & Regression Test Suite (`npm test`)
- **129 / 129 passed (0 failed, 0 skipped)** across ten test suites:
  - `src/shared/verification.test.ts` (16 tests): Input bounds, Four Trust Gates, exact/normalized quote verification, negation/exclusion handling, prompt-injection detection, readiness formula, and Markdown formatting.
  - `src/shared/round3.test.ts` (28 tests): Mixed positive/negative clause splitting, Bakery Visual Design positive preservation + missing reference handling, semantic question deduplication, Blog contradiction resolution (Include & Exclude), Dependency Risk categorization, and PDF binary inspection.
  - `src/shared/riskTraceability.test.ts` (15 tests): Deterministic 7-check domain-isolated risk resolution, payment gateway vs. email provider vs. client-content separation, scheduled future delivery distinction (`decision_resolved_dependency_pending`), and payment methods vs. payment integration strategy distinction.
  - `src/shared/clarificationIntegrity.test.ts` (7 tests): Authoritative canonical requirement preservation, globally unique non-reused cross-cycle `Q#` identifiers, cross-domain anti-contamination, sequential vs. combined clarification convergence, schedule-confirmed risk explanation consistency, readiness vs. open implementation dependency distinction, and `StoredProjectStateSchema` persistence.
  - `src/shared/mixedClarification.test.ts` (15 tests): Mixed positive + unresolved clarification handling across payments, e-commerce platforms, merchant/email onboarding, hosting/domain, visual design references, manual UPI QR-code + gateway exclusion, compound partial resolution, Event Booking 3-cycle regression, pending-decision consistency, deliverable deduplication, incremental PDF Reviewer-Edited Appendix, and blog contradiction resolution.
  - `src/shared/traceabilityConsistency.test.ts` (8 tests): Provenance-driven clarification-to-requirement traceability, zero cross-contamination between event-content delivery answers and unrelated QR-code ticket requirements, risk-only scheduled content delivery without fabricated requirements/deliverables, stable associations across requirement reordering/renumbering, PDF & Markdown semantic parity, hosting pending-decision consistency with readiness, compound missing deduplication, and explicit distinction between counted missing requirements vs. implementation-only decisions and external dependencies.
  - `src/shared/releaseCleanup.test.ts` (12 tests): Cross-classification semantic deduplication (Confirmed > Unclear > Missing), plural e-commerce platform question consolidation, guaranteed actionable clarification questions for applicable missing requirements (including hosting), overlapping payment & email deliverable merging, historical trace preservation, clean `Reviewer Notes` PDF appendix labeling, and production polish regressions (`POL-01`–`POL-04`).
  - `src/shared/contradictionAndDedup.test.ts` (8 tests): Semantic subject-aligned contradiction detection (isolating conflicting features like `blog` without falsely flagging unrelated requirements such as `company website`, `product catalogue`, or `contact page`), bidirectional contradiction resolution across Exclude / Include / Undecided outcomes, and deterministic cross-classification deduplication.
  - `src/shared/finalReleaseAudit.test.ts` (8 tests): End-to-end final release audit regressions (`FINAL-01`–`FINAL-08`): compound `Budget and Timeline` risk question consolidation without duplicating atomic budget/timeline questions, partial budget-only narrowing and compound missing-gap splitting, confirmed-title sanitization (preventing problem-framed titles like `"Undefined Budget and Timeline"` under Confirmed), dual-contradiction partial resolution (`customer login` vs. `create accounts` resolved independently of unresolved `online payment` conflict), authoritative previous-requirement compound splitting, sequential manual-edit PDF freshness, and controlled Gemini failure fallback verification.
  - `server/geminiService.test.ts` (12 tests): Controlled mocked failure and fallback verification (Timeout `AbortError`, HTTP 429, HTTP 503, malformed JSON).

### Internal Live End-to-End, PDF & Production Verification (`gemini-3.1-flash-lite` + Playwright Chromium)
- **Live Scenarios A–J Verified Locally (`http://localhost:3000`):** Verified Bakery known-defect + mixed-payment workflow (repeated twice), Event-Booking 3-cycle sequential workflow (Razorpay → Resend → 20 December 2026), Contradictory Blog all 3 outcomes (Exclude repeated twice, Include in V1, Undecided), Budget vs. Low-Cost Hosting isolation, Unrealistic Budget (`INR 5,000`) & 3-day Timeline risk flagging, Explicit Exclusions & Privacy Constraints (Aadhaar, location, mobile app), Prompt Injection resistance, Dual Contradictions partial resolution (login/accounts vs. online payments), Vague/Minimal request honesty, and Controlled AI Unavailability fallback.
- **Four Real Browser-Downloaded A4 PDFs Visually Inspected Page-by-Page:** Verified Bakery (including repeated download after second manual reviewer edit), Blog Exclusion, Event Booking 3-Cycle, and 5-page Multi-Campus Placement Portal PDFs with zero orphan headings (including Section 13), clean single `- ` bullets, exact deterministic readiness math, accurate cross-references, crisp `INR` formatting, and zero temporary artifacts in `public/`.
- **UI, Responsiveness, Accessibility & Security Check:** Verified `0px` horizontal overflow and WCAG AA contrast across `1440×900`, `768×1024`, `390×844`, and `360×800` viewports in both Light and Dark modes across all 5 routes, keyboard focus support, `npm ci`, `npm run lint` (`0` errors), `npm run build` (`dist/` clean with zero leaked secrets), `npm audit --omit=dev` (`0` vulnerabilities), and `129/129` passing tests.

---

## 10. Known Limitations

- AI extraction can still vary slightly across runs or miss implicit domain nuance; every brief remains a draft requiring human and client verification.
- Authoritative requirement preservation guarantees previously identified unanswered items are not silently lost during clarification cycles, but initial extraction quality still depends on the detail present in the client's original prompt.
- Gate 4 semantic review uses deterministic lexical/negation consistency rules (zero extra API calls to conserve quota) rather than a second LLM call.
- When all identified requirements are clarified (100% requirement readiness), external client deliveries scheduled for future dates remain open implementation dependencies until actually supplied; BriefReady flags this distinction explicitly rather than altering the deterministic readiness formula.
- Browser `localStorage` recovery is device-local and unencrypted; clearing browser site data removes saved drafts.
- Per-IP rate limiting is in-memory and resets on server restart.
- `jsPDF` built-in WinAnsi fonts convert non-Latin currency/punctuation symbols (such as `₹` → `INR `) to clean ASCII/Latin-1 equivalents for reliable cross-viewer rendering.

---

## 11. Post-Round-3 Future Roadmap (Planned — Not Implemented)

The following capabilities are realistic future directions after CodeAstra India 2026 and are intentionally **not** part of this Round 3 build:

- **Multilingual & Hinglish Support:** Analyze Hindi, Kannada, and Hinglish client messages common among Indian freelancers and student teams.
- **Shareable Client Clarification Link:** Generate a temporary read/reply link so clients can fill answers directly into a structured clarification form.
- **Domain Brief Templates:** Optional industry-specific checklists for SaaS, e-commerce, mobile apps, and college capstone projects.
- **Optional Accounts, Encrypted Cloud History & Issue Tracker Export:** Save multi-project histories across devices and push confirmed deliverables to GitHub Issues, Jira, Trello, or Notion.

---

## 12. AI-Assisted Development Disclosure

AI coding assistance (Google AI Studio) was used during Rounds 2 and 3 to accelerate full-stack TypeScript implementation, Zod schemas, deterministic verification and scope-risk engines, client-side PDF generation, automated tests, and documentation. All code, API endpoints, PDF exports, and browser workflows were compiled, unit-tested, and verified end-to-end against live `gemini-3.1-flash-lite` responses.
