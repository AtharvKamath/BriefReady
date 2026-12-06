import { ShieldCheck, Sparkles } from 'lucide-react';

const TEAM_MEMBERS = [
  {
    name: 'Atharv Kamath',
    initials: 'AK',
    position: 'Team Leader',
    role: 'Full-Stack Development and Deployment',
  },
  {
    name: 'Pratham Naik',
    initials: 'PN',
    position: 'Team Member',
    role: 'Backend Development and AI Integration',
  },
  {
    name: 'Rakshitha S',
    initials: 'RS',
    position: 'Team Member',
    role: 'Frontend Development and UI/UX Design',
  },
  {
    name: 'Manasi Rajesh Punage',
    initials: 'MP',
    position: 'Team Member',
    role: 'Research, Quality Assurance and Documentation',
  },
];

const TECH_STACK = [
  {
    layer: 'Frontend',
    items: 'React 19, Vite, Tailwind CSS v4, TypeScript (TSX), Lucide React icons',
  },
  {
    layer: 'Backend',
    items: 'Node.js, Express.js REST API, Zod runtime schema validation, per-IP rate limiting',
  },
  {
    layer: 'AI & Verification',
    items:
      'Google Gemini API via official @google/genai SDK (server-side only, structured JSON output, configurable model) + 4-gate verification pipeline',
  },
  {
    layer: 'Testing & Quality',
    items: 'Automated unit tests via Node built-in node:test runner for quote matching, cue rules, and readiness scoring',
  },
];

const ROUND_3_PLANNED = [
  {
    num: 'Improvement 1',
    title: 'Interactive Clarification Workspace',
    desc: 'Allow users to type client replies directly alongside each generated question and regenerate an updated brief while preserving original requirements and newly confirmed decisions.',
  },
  {
    num: 'Improvement 2',
    title: 'Scope-Risk and Contradiction Detection',
    desc: 'A dedicated scope-risk and contradiction analysis module that surfaces paired conflicting source quotes, unrealistic scope combinations, severity risk scores, and targeted resolution workflows (beyond Round 2 basic ambiguity classification).',
  },
  {
    num: 'Improvement 3',
    title: 'Professional PDF Export',
    desc: 'Generate a cleanly formatted downloadable project brief PDF containing reviewed requirements, verified evidence quotes, deliverables, pending decisions, and client questions.',
  },
];

export function AboutPage() {
  return (
    <div className="mx-auto max-w-7xl space-y-12 px-4 py-10 sm:px-6 lg:px-8">
      {/* Overview */}
      <section className="max-w-3xl space-y-3">
        <p className="text-xs font-semibold text-[#0F766E] dark:text-[#14B8A6]">
          About BriefReady · CodeAstra India 2026 (Round 2 – The Build)
        </p>
        <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] dark:text-white sm:text-3xl">
          Built by Team NEXORA to Stop Scope Misunderstandings Early
        </h1>
        <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          BriefReady is an AI-powered project requirement clarification system created by Team
          NEXORA for CodeAstra India 2026 — National Hackathon, organized by We Code Coders.
          Participation in CodeAstra India 2026 does not imply endorsement by the organizers.
        </p>
      </section>

      {/* Official Problem Statement */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-sm font-semibold text-[#0F766E] dark:text-[#14B8A6]">
          Official Problem Statement
        </h2>
        <p className="mt-2 text-lg font-semibold leading-snug text-[#0F172A] dark:text-white">
          &ldquo;Build a system that turns vague project requests into clear briefs, highlighting
          confirmed requirements, missing details, and client questions.&rdquo;
        </p>
        <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
          Freelancers, software developers, digital agencies, project managers, startup teams, and
          student development teams frequently receive incomplete or ambiguous client requests.
          BriefReady turns raw messages into structured, evidence-linked draft briefs where facts,
          vagueness, and missing decisions stay clearly separated.
        </p>
      </section>

      {/* Team NEXORA */}
      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-bold text-[#0F172A] dark:text-white">Team NEXORA</h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Listed below are each team member&apos;s assigned responsibilities for BriefReady.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {TEAM_MEMBERS.map((member) => (
            <div
              key={member.name}
              className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
            >
              <div
                aria-hidden="true"
                className="flex h-11 w-11 items-center justify-center rounded-lg bg-[#0F172A] font-[var(--font-display)] text-sm font-bold text-white dark:bg-[#14B8A6] dark:text-[#0F172A]"
              >
                {member.initials}
              </div>
              <h3 className="mt-4 text-base font-bold text-[#0F172A] dark:text-white">
                {member.name}
              </h3>
              <p className="text-xs font-medium text-[#0F766E] dark:text-[#14B8A6]">
                {member.position}
              </p>
              <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Assigned role: {member.role}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Actual Tech Stack & Responsible AI */}
      <section className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-base font-bold text-[#0F172A] dark:text-white">
            Actual Technology Stack (Round 2)
          </h2>
          <dl className="mt-4 divide-y divide-slate-100 text-sm dark:divide-slate-800">
            {TECH_STACK.map((row) => (
              <div key={row.layer} className="py-3 first:pt-0 last:pb-0">
                <dt className="text-xs font-semibold text-[#0F766E] dark:text-[#14B8A6]">
                  {row.layer}
                </dt>
                <dd className="mt-1 text-sm text-slate-700 dark:text-slate-300">{row.items}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
            Note on Round 1 adaptation: TypeScript/TSX is used in place of plain JS/JSX to match
            the Google AI Studio full-stack Vite + Express runtime and enforce strict compile-time
            checks while preserving the exact React + Express + Zod + Gemini architecture. No
            database or login is required in Round 2.
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#0F766E] dark:text-[#14B8A6]" />
            <h2 className="text-base font-bold text-[#0F172A] dark:text-white">
              Responsible AI, Privacy &amp; Human Review
            </h2>
          </div>
          <ul className="mt-4 space-y-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            <li>
              <strong className="font-semibold text-[#0F172A] dark:text-white">
                Drafts, not final truth:
              </strong>{' '}
              AI can misread nuance or miss implicit requirements. The client and human reviewer
              remain the sole authority on confirmed scope.
            </li>
            <li>
              <strong className="font-semibold text-[#0F172A] dark:text-white">
                Server-side key isolation:
              </strong>{' '}
              The Gemini API key stays strictly on the backend server via environment variables and
              is never exposed to browser JavaScript.
            </li>
            <li>
              <strong className="font-semibold text-[#0F172A] dark:text-white">
                Stateless server handling:
              </strong>{' '}
              BriefReady does not require user accounts or store submitted requests in a server
              database. When Gemini is available, requests are sent to Google Gemini; otherwise,
              BriefReady uses its deterministic rule-based fallback. Avoid pasting confidential
              secrets or personal identifiers.
            </li>
            <li>
              <strong className="font-semibold text-[#0F172A] dark:text-white">
                Transparent browser storage:
              </strong>{' '}
              Only your theme preference and current input draft text persist in browser
              localStorage (and can be cleared anytime from the footer). Generated analysis results
              and edited brief text stay in memory for the current session and reset on page refresh.
            </li>
          </ul>
        </div>
      </section>

      {/* Planned Round 3 Improvements (Explicitly marked not implemented yet) */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#0F766E] dark:text-[#14B8A6]" />
            <h2 className="text-base font-bold text-[#0F172A] dark:text-white">
              Committed Round 3 Improvements (Planned — Not Yet Implemented)
            </h2>
          </div>
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Reserved for Round 3
          </span>
        </div>

        <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          In accordance with CodeAstra India 2026 Round 2 instructions, these three major
          improvements are committed for Round 3 and are intentionally not implemented in this
          Round 2 build.
        </p>

        <div className="mt-5 grid gap-4 md:grid-cols-3">
          {ROUND_3_PLANNED.map((item) => (
            <div
              key={item.num}
              className="rounded-lg bg-[#F8FAFC] p-4 dark:bg-[#0B1120]"
            >
              <p className="font-mono text-xs font-semibold text-[#0F766E] dark:text-[#14B8A6]">
                {item.num} · Planned
              </p>
              <h3 className="mt-1.5 text-sm font-semibold text-[#0F172A] dark:text-white">
                {item.title}
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {item.desc}
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
