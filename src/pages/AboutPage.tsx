import { CheckCircle2, Compass, ShieldCheck, Trash2 } from 'lucide-react';

interface AboutPageProps {
  hasLocalData?: boolean;
  onClearLocalData?: () => void;
}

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
    items:
      'Node.js 22, Express.js REST API (/api/health, /api/analyze, /api/reanalyze), Zod runtime schema validation, per-IP rate limiting',
  },
  {
    layer: 'AI & Verification',
    items:
      'Google Gemini API via @google/genai SDK (server-side only, primary model gemini-3.1-flash-lite with verified fallbacks) + 4-gate verification & 6-category scope-risk engine',
  },
  {
    layer: 'PDF Export & Local Recovery',
    items:
      'Client-side A4 PDF generation (jsPDF + jspdf-autotable) with Unicode-safe sanitization and versioned, Zod-validated browser localStorage recovery',
  },
  {
    layer: 'Testing & Quality',
    items:
      'Automated Node test suite (node:test) for quote matching, negation/cue rules, risk detection, clarification provenance, PDF export model, and corrupted-storage recovery',
  },
];

const ROUND_3_DELIVERED = [
  {
    num: 'Improvement 1',
    title: 'Interactive Clarification Workspace',
    desc: 'Answer generated client questions directly inside the workspace (including partial answers, Not Decided Yet, and Skip), regenerate via POST /api/reanalyze, track before/after readiness deltas, and keep original request quotes separate from clarification answers.',
  },
  {
    num: 'Improvement 2',
    title: 'Scope-Risk and Contradiction Detection',
    desc: 'Dedicated Risk Assessment module analyzing six risk categories — Contradictory Requirements (with paired quotes), Scope Creep, Budget & Scope, Timeline & Scope, Dependencies, and Privacy & Security — backed exclusively by verified evidence.',
  },
  {
    num: 'Improvement 3',
    title: 'Professional Downloadable A4 PDF Export',
    desc: 'Generate a multi-page A4 Project Brief PDF in the browser with BriefReady branding, executive summary, verified requirements and exclusions, scope-risk table, deliverables, client questions, and your latest manually edited brief clearly separated from AI evidence.',
  },
];

const POST_ROUND_3_ROADMAP = [
  {
    horizon: 'Near-Term',
    title: 'Multilingual & Hinglish Request Support',
    desc: 'Support Hindi, Kannada, and Hinglish client messages common among Indian freelancers and student teams.',
  },
  {
    horizon: 'Near-Term',
    title: 'Shareable Client Reply Link & Templates',
    desc: 'Optional read/reply intake links for clients and domain-specific brief checklists (SaaS, e-commerce, mobile apps).',
  },
  {
    horizon: 'Mid-Term',
    title: 'Optional Accounts, Cloud History & Issue Sync',
    desc: 'Encrypted saved project workspaces across devices and export adapters for GitHub Issues, Jira, Trello, and Notion.',
  },
];

export function AboutPage({ hasLocalData = false, onClearLocalData }: AboutPageProps) {
  return (
    <div className="mx-auto max-w-7xl space-y-12 px-4 py-10 sm:px-6 lg:px-8">
      {/* Overview */}
      <section className="max-w-3xl space-y-3">
        <p className="text-xs font-semibold text-[#0F766E] dark:text-[#14B8A6]">
          About BriefReady · CodeAstra India 2026 (Round 3 — The Final Build · Top 50 Finalist)
        </p>
        <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] dark:text-white sm:text-3xl">
          Built by Team NEXORA to Stop Scope Misunderstandings Early
        </h1>
        <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          BriefReady is an AI-powered project requirement clarification system created by Team
          NEXORA from Mangalore Institute of Technology &amp; Engineering (MITE) for CodeAstra
          India 2026 — National Hackathon, organized by We Code Coders. Team NEXORA qualified among
          the Top 50 finalists out of more than 1,000 registered teams. Participation does not imply
          endorsement by the organizers.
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
          vagueness, missing decisions, and scope risks stay clearly separated.
        </p>
      </section>

      {/* Team NEXORA */}
      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-bold text-[#0F172A] dark:text-white">
            Team NEXORA · Mangalore Institute of Technology &amp; Engineering (MITE)
          </h2>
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

      {/* Delivered Round 3 Features */}
      <section className="rounded-xl border border-emerald-200 bg-white p-6 dark:border-emerald-900/50 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <h2 className="text-base font-bold text-[#0F172A] dark:text-white">
              Delivered Round 3 Improvements
            </h2>
          </div>
          <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
            Implemented in Round 3 Final Build
          </span>
        </div>

        <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          All three improvements committed in our Round 1 proposal and Round 2 submission are now
          implemented end-to-end in the live Brief Analyzer workflow.
        </p>

        <div className="mt-5 grid gap-4 md:grid-cols-3">
          {ROUND_3_DELIVERED.map((item) => (
            <div key={item.num} className="rounded-lg bg-[#F8FAFC] p-4 dark:bg-[#0B1120]">
              <p className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                {item.num} · Implemented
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

      {/* Actual Tech Stack & Responsible AI / Local Recovery Privacy */}
      <section className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-base font-bold text-[#0F172A] dark:text-white">
            Actual Technology Stack (Round 3 Final Build)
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
            Deployed as a unified Express + Vite production bundle on Render (US region) with no
            required accounts or server database.
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#0F766E] dark:text-[#14B8A6]" />
            <h2 className="text-base font-bold text-[#0F172A] dark:text-white">
              Responsible AI, Privacy &amp; Local Browser Recovery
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
              is never exposed to browser JavaScript, logs, or exported PDFs.
            </li>
            <li>
              <strong className="font-semibold text-[#0F172A] dark:text-white">
                Stateless server processing:
              </strong>{' '}
              BriefReady does not require accounts or store submitted requests in a server database.
              Requests are processed by Google Gemini per API terms, so never enter passwords, API
              keys, personal identifiers, or confidential business secrets.
            </li>
            <li>
              <strong className="font-semibold text-[#0F172A] dark:text-white">
                Local browser recovery (unencrypted):
              </strong>{' '}
              To protect against accidental page refreshes, your active project draft, analysis
              results, clarification answers, edited brief, and theme preference are saved locally
              in this browser&apos;s <code className="font-mono text-xs">localStorage</code> only
              (unencrypted, never synced to a remote server). Corrupted storage entries are detected
              and safely reset automatically.
            </li>
          </ul>

          {onClearLocalData && (
            <div className="mt-5 border-t border-slate-100 pt-4 dark:border-slate-800">
              <button
                type="button"
                onClick={onClearLocalData}
                disabled={!hasLocalData}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 disabled:cursor-not-allowed disabled:opacity-45 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-rose-800 dark:hover:bg-rose-950/40 dark:hover:text-rose-300"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear Saved Project Data
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Post-Round-3 Future Roadmap (Clearly labeled not implemented) */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Compass className="h-4 w-4 text-[#0F766E] dark:text-[#14B8A6]" />
            <h2 className="text-base font-bold text-[#0F172A] dark:text-white">
              Post-Round-3 Future Roadmap (Planned — Not Implemented)
            </h2>
          </div>
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Future Scope After Hackathon
          </span>
        </div>

        <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          The items below are realistic future directions after CodeAstra India 2026 and are
          explicitly outside the current Round 3 build.
        </p>

        <div className="mt-5 grid gap-4 md:grid-cols-3">
          {POST_ROUND_3_ROADMAP.map((item) => (
            <div key={item.title} className="rounded-lg bg-[#F8FAFC] p-4 dark:bg-[#0B1120]">
              <p className="font-mono text-xs font-semibold text-slate-500 dark:text-slate-400">
                {item.horizon} · Planned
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
