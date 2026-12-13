import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Code2,
  FileSearch,
  GraduationCap,
  HelpCircle,
  Layers,
  Rocket,
  ShieldCheck,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { HOME_ILLUSTRATIVE_DEMO } from '../shared/examples';
import type { PageRoute } from '../components/Navbar';

interface HomePageProps {
  onNavigate: (page: PageRoute) => void;
  onTryExample: () => void;
}

const TARGET_USERS = [
  {
    title: 'Freelancers',
    desc: 'Clarify informal chat or email requests before quoting fixed prices or starting unpaid rework.',
    Icon: UserCheck,
  },
  {
    title: 'Software Developers',
    desc: 'Separate confirmed functionality from subjective adjectives like "fast", "modern", or "simple".',
    Icon: Code2,
  },
  {
    title: 'Digital Agencies',
    desc: 'Standardize intake briefs across account managers and delivery engineers with traceable quotes.',
    Icon: Layers,
  },
  {
    title: 'Project Managers',
    desc: 'Convert unstructured stakeholder notes into prioritized clarification checklists and pending decisions.',
    Icon: ClipboardCheck,
  },
  {
    title: 'Startup Teams',
    desc: 'Expose hidden scope assumptions and missing constraints before locking an MVP sprint.',
    Icon: Rocket,
  },
  {
    title: 'Student Development Teams',
    desc: 'Spot overlooked project requirements like hosting, authentication, content, and acceptance criteria early.',
    Icon: GraduationCap,
  },
];

export function HomePage({ onNavigate, onTryExample }: HomePageProps) {
  return (
    <div className="space-y-20 pb-20">
      {/* Hero Section */}
      <section className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F172A]">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
          <div className="grid gap-12 lg:grid-cols-12 lg:items-start">
            <div className="space-y-6 lg:col-span-6">
              <p className="text-xs font-semibold text-[#0F766E] dark:text-[#14B8A6]">
                BriefReady · AI-Powered Project Requirement Clarification System
              </p>

              <h1 className="text-3xl font-extrabold tracking-tight text-[#0F172A] dark:text-white sm:text-4xl lg:text-[2.75rem] lg:leading-[1.12]">
                Turn Vague Requests into Clear Project Briefs.
              </h1>

              <p className="max-w-xl text-base leading-relaxed text-slate-600 dark:text-slate-300">
                Transform incomplete client requests into structured, evidence-linked project
                briefs. Identify confirmed requirements, uncover missing information and ask the
                right questions before development begins.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => onNavigate('analyzer')}
                  className="inline-flex min-h-[46px] items-center gap-2 rounded-lg bg-[#0F766E] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#0D6660] dark:bg-[#14B8A6] dark:text-[#0F172A] dark:hover:bg-[#2DD4BF]"
                >
                  Analyze a Request
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={onTryExample}
                  className="inline-flex min-h-[46px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-[#0F172A] transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                >
                  Try an Example
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-2 text-xs text-slate-500 dark:text-slate-400">
                <span>No sign-up required</span>
                <span aria-hidden="true">·</span>
                <span>Server-verified quotes &amp; risk detection</span>
                <span aria-hidden="true">·</span>
                <span>Interactive clarification &amp; A4 PDF export</span>
              </div>
            </div>

            {/* Compact Illustrative Demonstration */}
            <div className="lg:col-span-6">
              <div className="rounded-xl border border-slate-200 bg-[#F8FAFC] p-5 dark:border-slate-800 dark:bg-[#0B1120]">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
                  <span className="text-xs font-semibold text-[#0F172A] dark:text-white">
                    Sample Clarification Output
                  </span>
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    {HOME_ILLUSTRATIVE_DEMO.label}
                  </span>
                </div>

                <p className="mt-3 text-xs italic leading-relaxed text-slate-600 dark:text-slate-300">
                  {HOME_ILLUSTRATIVE_DEMO.requestExcerpt}
                </p>

                <div className="mt-4 space-y-2.5">
                  {/* Confirmed */}
                  <div className="rounded-lg border border-emerald-200/80 bg-white p-3 dark:border-emerald-900/50 dark:bg-slate-900">
                    <div className="flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Confirmed Requirements
                      </span>
                      <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        3 shown
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs text-slate-700 dark:text-slate-300">
                      <strong className="font-medium text-[#0F172A] dark:text-white">
                        {HOME_ILLUSTRATIVE_DEMO.confirmed[2].title}
                      </strong>{' '}
                      — Evidence: &ldquo;{HOME_ILLUSTRATIVE_DEMO.confirmed[2].quote}&rdquo;
                    </p>
                  </div>

                  {/* Unclear */}
                  <div className="rounded-lg border border-amber-200/80 bg-white p-3 dark:border-amber-900/50 dark:bg-slate-900">
                    <div className="flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-400">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        Unclear Requirements
                      </span>
                      <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        3 shown
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs text-slate-700 dark:text-slate-300">
                      <strong className="font-medium text-[#0F172A] dark:text-white">
                        {HOME_ILLUSTRATIVE_DEMO.unclear[0].title}
                      </strong>{' '}
                      — &ldquo;{HOME_ILLUSTRATIVE_DEMO.unclear[0].quote}&rdquo; (
                      {HOME_ILLUSTRATIVE_DEMO.unclear[0].note})
                    </p>
                  </div>

                  {/* Missing */}
                  <div className="rounded-lg border border-rose-200/80 bg-white p-3 dark:border-rose-900/50 dark:bg-slate-900">
                    <div className="flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-rose-700 dark:text-rose-400">
                        <XCircle className="h-3.5 w-3.5" />
                        Missing Information
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        Not specified
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs text-slate-700 dark:text-slate-300">
                      {HOME_ILLUSTRATIVE_DEMO.missing.map((m) => m.title).join(' · ')}
                    </p>
                  </div>

                  {/* Client Questions */}
                  <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F766E] dark:text-[#14B8A6]">
                      <HelpCircle className="h-3.5 w-3.5" />
                      Prioritized Client Questions
                    </span>
                    <ul className="mt-1.5 space-y-1 text-xs text-slate-700 dark:text-slate-300">
                      {HOME_ILLUSTRATIVE_DEMO.questions.map((q, idx) => (
                        <li key={idx}>
                          <span className="font-semibold text-rose-700 dark:text-rose-400">
                            [{q.priority}]
                          </span>{' '}
                          {q.text}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Three-Step Workflow */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <h2 className="text-2xl font-bold tracking-tight text-[#0F172A] dark:text-white sm:text-3xl">
            How BriefReady Works in Three Steps
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            Start directly from a raw client email, chat message, or meeting note — no templates or
            account setup required.
          </p>
        </div>

        <div className="mt-8 grid gap-6 md:grid-cols-3">
          {[
            {
              step: '01',
              title: 'Paste your client request',
              desc: 'Drop in any raw message for websites, mobile apps, e-commerce stores, business tools, or college projects.',
              Icon: FileSearch,
            },
            {
              step: '02',
              title: 'Verify requirements and detect scope risks',
              desc: 'Server-side Gemini analysis separates Confirmed, Unclear, and Missing items, validates quotes through four trust gates, and flags contradictions or scope risks.',
              Icon: ShieldCheck,
            },
            {
              step: '03',
              title: 'Clarify interactively and export your PDF brief',
              desc: 'Record client replies in the Clarification Workspace to regenerate an updated brief, edit wording in place, and copy Markdown or download a structured A4 PDF.',
              Icon: ClipboardCheck,
            },
          ].map(({ step, title, desc, Icon }) => (
            <div
              key={step}
              className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-sm font-semibold text-[#0F766E] dark:text-[#14B8A6]">
                  {step}
                </span>
                <Icon className="h-5 w-5 text-slate-400 dark:text-slate-500" />
              </div>
              <h3 className="mt-4 text-base font-semibold text-[#0F172A] dark:text-white">
                {title}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                {desc}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Target Users */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div className="max-w-2xl">
            <h2 className="text-2xl font-bold tracking-tight text-[#0F172A] dark:text-white sm:text-3xl">
              Built for Teams Who Receive Messy Project Requests
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              Designed for anyone translating informal client ideas into clear, buildable
              agreements.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('how-it-works')}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0F766E] hover:underline dark:text-[#14B8A6]"
          >
            Inspect the four trust gates
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {TARGET_USERS.map(({ title, desc, Icon }) => (
            <div
              key={title}
              className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center gap-2.5">
                <Icon className="h-4 w-4 text-[#0F766E] dark:text-[#14B8A6]" />
                <h3 className="text-sm font-semibold text-[#0F172A] dark:text-white">{title}</h3>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                {desc}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Honest Benefits Section (Zero invented stats) */}
      <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="rounded-xl border border-slate-200 bg-white p-8 dark:border-slate-800 dark:bg-slate-900">
          <div className="grid gap-8 lg:grid-cols-12 lg:items-center">
            <div className="space-y-3 lg:col-span-5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#0F766E] dark:text-[#14B8A6]">
                <Users className="h-4 w-4" />
                Why Evidence-Linked Clarification Matters
              </div>
              <h2 className="text-2xl font-bold tracking-tight text-[#0F172A] dark:text-white">
                Catch Scope Gaps Before Writing the First Line of Code
              </h2>
              <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                Instead of relying on memory or silent assumptions, BriefReady keeps the client’s
                exact wording visible beside every requirement so misunderstandings surface early.
              </p>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:col-span-7">
              {[
                {
                  title: 'Traceable evidence quotes',
                  body: 'Every Confirmed item is checked against the original text on the server. Unverified quotes are flagged and never marked Confirmed.',
                },
                {
                  title: 'Interactive clarification & before/after tracking',
                  body: 'Answer client questions directly in the workspace, regenerate requirements with source provenance, and compare readiness progress round by round.',
                },
                {
                  title: 'Scope-risk & contradiction detection',
                  body: 'Flags conflicting statements with paired quotes, unrealistic budget/timeline combinations, dependency gaps, and privacy risks without inventing evidence.',
                },
                {
                  title: 'Editable brief & A4 PDF export',
                  body: 'Review and edit the final brief in place, copy clean Markdown, or download a multi-page A4 PDF that preserves your latest manual edits.',
                },
              ].map((benefit) => (
                <div
                  key={benefit.title}
                  className="rounded-lg bg-[#F8FAFC] p-4 dark:bg-[#0B1120]"
                >
                  <h3 className="text-sm font-semibold text-[#0F172A] dark:text-white">
                    {benefit.title}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {benefit.body}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-6 dark:border-slate-800">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Ready to test BriefReady on a real or sample project request?
            </p>
            <button
              type="button"
              onClick={() => onNavigate('analyzer')}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#0F766E] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#0D6660] dark:bg-[#14B8A6] dark:text-[#0F172A]"
            >
              Open Brief Analyzer
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
