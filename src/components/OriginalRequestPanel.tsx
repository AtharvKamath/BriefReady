import { useEffect, useRef } from 'react';
import { FileText, X } from 'lucide-react';

export interface ActiveHighlight {
  itemId: string;
  label: string;
  startOffset: number;
  endOffset: number;
  tone: 'confirmed' | 'unclear';
}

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

  useEffect(() => {
    if (activeHighlight && markRef.current) {
      markRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [activeHighlight]);

  const hasValidHighlight =
    activeHighlight !== null &&
    activeHighlight.startOffset >= 0 &&
    activeHighlight.endOffset > activeHighlight.startOffset &&
    activeHighlight.endOffset <= originalRequest.length;

  const beforeText = hasValidHighlight
    ? originalRequest.slice(0, activeHighlight.startOffset)
    : originalRequest;
  const highlightedText = hasValidHighlight
    ? originalRequest.slice(activeHighlight.startOffset, activeHighlight.endOffset)
    : '';
  const afterText = hasValidHighlight ? originalRequest.slice(activeHighlight.endOffset) : '';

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

      {hasValidHighlight && (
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

      <div className="mt-3 max-h-[380px] overflow-y-auto whitespace-pre-wrap break-words rounded-lg bg-[#F8FAFC] p-4 text-sm leading-relaxed text-slate-800 dark:bg-[#0B1120] dark:text-slate-200">
        {hasValidHighlight ? (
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
        original message.
      </p>
    </aside>
  );
}
