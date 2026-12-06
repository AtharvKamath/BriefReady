import { Trash2 } from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import type { PageRoute } from './Navbar';

interface FooterProps {
  onNavigate: (page: PageRoute) => void;
  hasLocalData: boolean;
  onClearLocalData: () => void;
}

export function Footer({ onNavigate, hasLocalData, onClearLocalData }: FooterProps) {
  return (
    <footer className="border-t border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F172A]">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-start">
          <div className="max-w-md space-y-2.5">
            <div className="flex items-center gap-2.5">
              <BrandLogo className="h-7 w-7" />
              <span className="font-[var(--font-display)] text-base font-bold text-[#0F172A] dark:text-white">
                Brief<span className="text-[#0F766E] dark:text-[#14B8A6]">Ready</span>
              </span>
            </div>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              AI-Powered Project Requirement Clarification System built by Team NEXORA for
              CodeAstra India 2026 (Round 2 – The Build), organized by We Code Coders.
            </p>
            <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Privacy note: Submitted project requests are sent to the server-side Google Gemini API
              for analysis and are not intentionally stored in a database by BriefReady. Avoid
              pasting passwords, API keys, personal identifiers, or confidential secrets.
            </p>
          </div>

          <div className="flex flex-col gap-4 sm:items-end">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-slate-600 dark:text-slate-300">
              <button
                type="button"
                onClick={() => onNavigate('home')}
                className="hover:text-[#0F766E] dark:hover:text-[#14B8A6]"
              >
                Home
              </button>
              <button
                type="button"
                onClick={() => onNavigate('analyzer')}
                className="hover:text-[#0F766E] dark:hover:text-[#14B8A6]"
              >
                Brief Analyzer
              </button>
              <button
                type="button"
                onClick={() => onNavigate('examples')}
                className="hover:text-[#0F766E] dark:hover:text-[#14B8A6]"
              >
                Examples
              </button>
              <button
                type="button"
                onClick={() => onNavigate('how-it-works')}
                className="hover:text-[#0F766E] dark:hover:text-[#14B8A6]"
              >
                How It Works
              </button>
              <button
                type="button"
                onClick={() => onNavigate('about')}
                className="hover:text-[#0F766E] dark:hover:text-[#14B8A6]"
              >
                About
              </button>
            </div>

            {hasLocalData && (
              <button
                type="button"
                onClick={onClearLocalData}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 dark:border-slate-700 dark:text-slate-300 dark:hover:border-rose-800 dark:hover:bg-rose-950/40 dark:hover:text-rose-300"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear local draft &amp; preferences
              </button>
            )}
          </div>
        </div>

        <div className="mt-8 flex flex-col justify-between gap-2 border-t border-slate-200 pt-5 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400 sm:flex-row">
          <p>Team NEXORA · BriefReady (Round 2 Prototype)</p>
          <p>All AI outputs are drafts and require human verification with the client.</p>
        </div>
      </div>
    </footer>
  );
}
