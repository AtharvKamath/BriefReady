import { ArrowRight } from 'lucide-react';
import { SAMPLE_REQUESTS, type SampleRequest } from '../shared/examples';

interface ExamplesPageProps {
  onUseExample: (sample: SampleRequest) => void;
}

export function ExamplesPage({ onUseExample }: ExamplesPageProps) {
  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-10 sm:px-6 lg:px-8">
      <div className="max-w-3xl space-y-2">
        <p className="text-xs font-semibold text-[#0F766E] dark:text-[#14B8A6]">
          Sample Project Requests
        </p>
        <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] dark:text-white sm:text-3xl">
          Test BriefReady with Realistic Client Messages
        </h1>
        <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
          Choose any example below to load it directly into the Brief Analyzer. Analysis uses live Gemini when the API is available; otherwise, BriefReady clearly labels its deterministic rule-based fallback. Results are generated dynamically, not hardcoded.
        </p>
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        {SAMPLE_REQUESTS.map((sample) => (
          <article
            key={sample.id}
            className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
          >
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="font-medium text-[#0F766E] dark:text-[#14B8A6]">
                  {sample.domain}
                </span>
                <span aria-hidden="true">·</span>
                <span>{sample.complexity}</span>
              </div>

              <h2 className="mt-2 text-lg font-bold text-[#0F172A] dark:text-white">
                {sample.title}
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                {sample.summary}
              </p>

              <blockquote className="mt-4 rounded-lg bg-[#F8FAFC] p-4 text-sm italic leading-relaxed text-slate-700 dark:bg-[#0B1120] dark:text-slate-300">
                &ldquo;{sample.requestText}&rdquo;
              </blockquote>

              <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                Key vague or risky phrasing:{' '}
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  {sample.vagueCues.join(', ')}
                </span>
              </p>
            </div>

            <div className="mt-5 border-t border-slate-100 pt-4 dark:border-slate-800">
              <button
                type="button"
                onClick={() => onUseExample(sample)}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#0F766E] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0D6660] dark:bg-[#14B8A6] dark:text-[#0F172A] dark:hover:bg-[#2DD4BF]"
              >
                Use This Example
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
