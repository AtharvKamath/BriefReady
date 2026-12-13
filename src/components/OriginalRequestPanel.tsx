import { useEffect, useRef } from 'react';
import { FileText, MessageSquareText, X } from 'lucide-react';

export type ActiveHighlight =
  | {
      source: 'original_request';
      itemId: string;
      label: string;
      startOffset: number;
      endOffset: number;
      tone: 'confirmed' | 'unclear';
    }
  | {
      source: 'clarification_answer';
      itemId: string;
      label: string;
      questionId?: string;
      questionText?: string;
      answerText: string;
      quote: string;
      tone: 'confirmed' | 'unclear';
    };

interface OriginalRequestPanelProps {
  originalRequest: string;
  activeHighlight: ActiveHighlight | null;
  onClearHighlight: () => void;
}

export function OriginalRequestPanel({
  originalRequest,
  activeHighlight,
  onClearHighlight,
}: OriginalRequestPanelProps) {
  const markRef = useRef<HTMLElement | null>(null);
  const clarificationRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (activeHighlight?.source === 'original_request' && markRef.current) {
      markRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } else if (activeHighlight?.source === 'clarification_answer' && clarificationRef.current) {
      clarificationRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [activeHighlight]);

  const hasValidOriginalHighlight =
    activeHighlight !== null &&
    activeHighlight.source === 'original_request' &&
    activeHighlight.startOffset >= 0 &&
    activeHighlight.endOffset > activeHighlight.startOffset &&
    activeHighlight.endOffset <= originalRequest.length;

  const hasClarificationHighlight =
    activeHighlight !== null &&
    activeHighlight.source === 'clarification_answer' &&
    activeHighlight.quote.trim().length > 0;

  const beforeText = hasValidOriginalHighlight
    ? originalRequest.slice(0, activeHighlight.startOffset)
    : originalRequest;
  const highlightedText = hasValidOriginalHighlight
    ? originalRequest.slice(activeHighlight.startOffset, activeHighlight.endOffset)
    : '';
  const afterText = hasValidOriginalHighlight
    ? originalRequest.slice(activeHighlight.endOffset)
    : '';

  return (
    <aside
      aria-label="Original client request"
      className="min-w-0 max-w-full overflow-hidden rounded-xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-800 dark:bg-slate-900 lg:sticky lg:top-20"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
        <div className="flex min-w-0 items-center gap-2">
          <FileText className="h-4 w-4 shrink-0 text-[#0F766E] dark:text-[#14B8A6]" />
          <h3 className="truncate text-sm font-semibold text-[#0F172A] dark:text-white">
            Original Request (Read-Only)
          </h3>
        </div>
        <span className="shrink-0 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
          {originalRequest.length.toLocaleString()} chars
        </span>
      </div>

      {hasValidOriginalHighlight && (
        <div className="mt-3 flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700 dark:bg-slate-800 dark:text-slate-200">
          <span className="min-w-0 flex-1 truncate">
            Highlighting <strong>{activeHighlight.itemId}</strong> ({activeHighlight.label})
          </span>
          <button
            type="button"
            onClick={onClearHighlight}
            aria-label="Clear highlighted quote"
            className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-slate-500 hover:bg-slate-200 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
            Clear
          </button>
        </div>
      )}

      {hasClarificationHighlight && (
        <div
          ref={clarificationRef}
          role="region"
          aria-label="Active clarification answer evidence"
          className="mt-3 rounded-lg border border-teal-200 bg-teal-50/70 p-3 text-xs dark:border-teal-800 dark:bg-teal-950/40"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex min-w-0 items-center gap-1.5 font-semibold text-[#0F766E] dark:text-[#14B8A6]">
              <MessageSquareText className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">
                Clarification Answer Evidence · {activeHighlight.itemId}
                {activeHighlight.questionId ? ` (${activeHighlight.questionId})` : ''}
              </span>
            </span>
            <button
              type="button"
              onClick={onClearHighlight}
              aria-label="Clear clarification answer highlight"
              className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-teal-800 hover:bg-teal-100 dark:text-teal-200 dark:hover:bg-teal-900/60"
            >
              <X className="h-3.5 w-3.5" />
              Clear
            </button>
          </div>
          {activeHighlight.questionText && (
            <p className="mt-1.5 text-[11px] text-slate-600 dark:text-slate-300">
              <strong className="font-semibold">Question:</strong> {activeHighlight.questionText}
            </p>
          )}
          <div className="mt-1.5 rounded bg-white/90 px-2.5 py-2 text-xs leading-relaxed text-slate-800 dark:bg-slate-900/90 dark:text-slate-100">
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Client reply:{' '}
            </span>
            <mark
              className={`rounded px-1 py-0.5 font-medium ${
                activeHighlight.tone === 'confirmed'
                  ? 'bg-teal-200 text-teal-950 dark:bg-teal-800/80 dark:text-teal-50'
                  : 'bg-amber-200 text-amber-950 dark:bg-amber-800/80 dark:text-amber-50'
              }`}
            >
              {activeHighlight.answerText || activeHighlight.quote}
            </mark>
          </div>
          <p className="mt-1.5 text-[11px] text-teal-800/90 dark:text-teal-300/90">
            This quote comes from the client&apos;s clarification response rather than the original
            request text below.
          </p>
        </div>
      )}

      <div className="mt-3 max-h-[380px] overflow-y-auto whitespace-pre-wrap break-words rounded-lg bg-[#F8FAFC] p-4 text-sm leading-relaxed text-slate-800 dark:bg-[#0B1120] dark:text-slate-200">
        {hasValidOriginalHighlight ? (
          <>
            <span>{beforeText}</span>
            <mark
              ref={markRef}
              className={`rounded px-1 py-0.5 font-medium ${
                activeHighlight.tone === 'confirmed'
                  ? 'bg-emerald-200 text-emerald-950 dark:bg-emerald-800/80 dark:text-emerald-50'
                  : 'bg-amber-200 text-amber-950 dark:bg-amber-800/80 dark:text-amber-50'
              }`}
            >
              {highlightedText}
            </mark>
            <span>{afterText}</span>
          </>
        ) : (
          originalRequest
        )}
      </div>

      <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
        Click any verified evidence quote on the right to highlight its exact position in the
        original message or inspect its linked clarification answer.
      </p>
    </aside>
  );
}
