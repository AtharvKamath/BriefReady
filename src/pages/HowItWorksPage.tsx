import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ShieldCheck,
  UserCheck,
  XCircle,
} from 'lucide-react';
import type { PageRoute } from '../components/Navbar';

interface HowItWorksPageProps {
  onNavigate: (page: PageRoute) => void;
}

const WORKFLOW_STEPS = [
  {
    num: '01',
    title: 'Client Request',
    desc: 'You paste a raw chat message, email, or brief. Input validation checks length limits and flags instruction-like text.',
  },
  {
    num: '02',
    title: 'AI Extraction',
    desc: 'When Gemini is available, Express sends the untrusted request with a strict structured JSON schema; otherwise, the server uses a clearly labeled rule-based fallback.',
  },
  {
    num: '03',
    title: 'Structured Validation',
    desc: 'Gate 1 validates the raw AI output against strict Zod schemas. Malformed responses trigger at most one retry, never partial guesses.',
  },
  {
    num: '04',
    title: 'Evidence Verification',
    desc: 'Gate 2 verifies every cited quote directly against the original text using exact or normalized substring matching.',
  },
  {
    num: '05',
    title: 'Requirement Classification',
    desc: 'Gate 3 enforces ambiguity, negation, and optional/conditional rules, followed by Gate 4 semantic consistency review.',
  },
  {
    num: '06',
    title: 'Client Questions & Deliverables',
    desc: 'Generates prioritized High/Medium/Low client questions and separates Confirmed deliverables from Proposed ones.',
  },
  {
    num: '07',
    title: 'Editable Project Brief',
    desc: 'You inspect evidence highlights, adjust classifications or text, and copy the clean Markdown brief to send to your client.',
  },
];

const FOUR_TRUST_GATES = [
  {
    gate: 'Gate 1 — Structured Output Validation (Zod)',
    what: 'Every Gemini JSON response is validated on the server with Zod before anything reaches the browser.',
    safeguard: 'If malformed, the server performs at most one stricter retry; if still invalid, an honest error is returned with no partial guesses.',
  },
  {
    gate: 'Gate 2 — Exact & Normalized Source Quote Verification',
    what: 'Deterministic server code checks whether every cited evidence quote genuinely exists in the original request (exact match first, then case/whitespace/quote-style normalized match — never fuzzy guessing).',
    safeguard: 'Fabricated or paraphrased quotes are never shown as verified evidence; any Confirmed item failing Gate 2 is automatically downgraded to Unclear.',
  },
  {
    gate: 'Gate 3 — Ambiguity, Negation & Conditional Cue Rules',
    what: 'Deterministic pattern checks inspect phrasing for subjective terms ("modern", "fast", "ASAP", "affordable"), optional/conditional words ("maybe", "if budget allows"), and explicit negations ("do not need online payment").',
    safeguard: 'Optional/conditional ideas can never become Confirmed commitments. Explicit negations are preserved as Confirmed Exclusions rather than inverted into positive requirements.',
  },
  {
    gate: 'Gate 4 — Semantic Consistency Review',
    what: 'Deterministic server-side checks compare each requirement against its verified source quote for lexical grounding and negation alignment. Gate 4 makes no additional Gemini calls.',
    safeguard: 'Items with weak lexical grounding or mismatched negation are downgraded to Unclear; cases that need judgment are flagged for manual review.',
  },
];

export function HowItWorksPage({ onNavigate }: HowItWorksPageProps) {
  return (
    <div className="mx-auto max-w-7xl space-y-14 px-4 py-10 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="max-w-3xl space-y-2">
        <p className="text-xs font-semibold text-[#0F766E] dark:text-[#14B8A6]">
          Architecture &amp; Verification Methodology
        </p>
        <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] dark:text-white sm:text-3xl">
          How BriefReady Works
        </h1>
        <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
          BriefReady combines structured AI extraction with deterministic server-side verification
          so vague words and unverified claims are caught before they turn into costly project
          assumptions.
        </p>
      </div>

      {/* 7-Step Visual Workflow */}
      <section className="space-y-4">
        <h2 className="text-lg font-bold text-[#0F172A] dark:text-white">
          End-to-End Clarification Pipeline
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {WORKFLOW_STEPS.map((step) => (
            <div
              key={step.num}
              className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
            >
              <span className="font-mono text-xs font-semibold text-[#0F766E] dark:text-[#14B8A6]">
                Step {step.num}
              </span>
              <h3 className="mt-2 text-sm font-semibold text-[#0F172A] dark:text-white">
                {step.title}
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {step.desc}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Three Classification States */}
      <section className="space-y-4">
        <h2 className="text-lg font-bold text-[#0F172A] dark:text-white">
          Strict Three-Way Requirement Split
        </h2>
        <div className="grid gap-5 md:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2 text-sm font-semibold text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="h-4 w-4" />
              Confirmed Requirements
            </div>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              Explicitly stated capabilities or explicit exclusions (&ldquo;we do not need online
              payment&rdquo;) backed by a server-verified quote from the original request.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2 text-sm font-semibold text-amber-700 dark:text-amber-400">
              <AlertTriangle className="h-4 w-4" />
              Unclear Requirements
            </div>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              Mentioned in the message, but subjective (&ldquo;modern&rdquo;, &ldquo;fast&rdquo;,
              &ldquo;premium&rdquo;), optional (&ldquo;maybe&rdquo;), conditional (&ldquo;if budget
              allows&rdquo;), or lacking measurable criteria.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2 text-sm font-semibold text-rose-700 dark:text-rose-400">
              <XCircle className="h-4 w-4" />
              Missing Information
            </div>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              Critical project decisions omitted altogether — such as budget, target date, hosting,
              payment methods, or acceptance criteria. Never invented with fabricated quotes.
            </p>
          </div>
        </div>
      </section>

      {/* Four Trust Gates */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-[#0F766E] dark:text-[#14B8A6]" />
          <h2 className="text-lg font-bold text-[#0F172A] dark:text-white">
            The Four Verification Trust Gates
          </h2>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {FOUR_TRUST_GATES.map((item) => (
            <div
              key={item.gate}
              className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
            >
              <h3 className="text-sm font-bold text-[#0F172A] dark:text-white">{item.gate}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {item.what}
              </p>
              <p className="mt-3 rounded-lg bg-[#F8FAFC] p-3 text-xs leading-relaxed text-slate-600 dark:bg-[#0B1120] dark:text-slate-400">
                <strong className="text-[#0F172A] dark:text-slate-200">Safeguard:</strong>{' '}
                {item.safeguard}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Readiness Score & Human Review */}
      <section className="grid gap-6 md:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-base font-bold text-[#0F172A] dark:text-white">
            Transparent Brief Readiness Score
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            Computed deterministically in code — never guessed by the AI — from the actual counts
            of Confirmed, Unclear, and Missing items:
          </p>
          <p className="mt-3 rounded-lg bg-[#F8FAFC] p-3 font-mono text-xs text-[#0F766E] dark:bg-[#0B1120] dark:text-[#14B8A6]">
            Readiness Score = ((Confirmed + 0.5 × Unclear) / (Confirmed + Unclear + Missing)) × 100
          </p>
          <ul className="mt-3 space-y-1 text-xs text-slate-600 dark:text-slate-400">
            <li>
              <strong className="font-mono text-rose-700 dark:text-rose-400">0–39%:</strong> Major
              clarification needed
            </li>
            <li>
              <strong className="font-mono text-amber-700 dark:text-amber-400">40–69%:</strong> More
              clarification required
            </li>
            <li>
              <strong className="font-mono text-[#0F766E] dark:text-[#14B8A6]">70–89%:</strong>{' '}
              Mostly defined
            </li>
            <li>
              <strong className="font-mono text-emerald-700 dark:text-emerald-400">
                90–100%:
              </strong>{' '}
              High readiness based on identified items
            </li>
          </ul>
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
            If you reclassify items during review, the score recalculates immediately and marks the
            brief as User-Reviewed.
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2">
            <UserCheck className="h-4 w-4 text-[#0F766E] dark:text-[#14B8A6]" />
            <h2 className="text-base font-bold text-[#0F172A] dark:text-white">
              Human Review &amp; Honest AI Limits
            </h2>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            Even with four verification gates, AI models can misread tone, overlook implicit domain
            needs, or vary slightly across runs. Exact string matching proves a phrase exists in the
            request, not that the project is technically feasible.
          </p>
          <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            That is why BriefReady displays a permanent{' '}
            <strong className="font-semibold text-[#0F172A] dark:text-white">
              &ldquo;AI draft: verify with the client&rdquo;
            </strong>{' '}
            banner, keeps every section editable, and never sends messages automatically.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('analyzer')}
            className="mt-5 inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#0F766E] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0D6660] dark:bg-[#14B8A6] dark:text-[#0F172A]"
          >
            Try the Brief Analyzer
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </section>
    </div>
  );
}
