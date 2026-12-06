import { useState } from 'react';
import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import { calculateLargestRemainderPercentages } from '../shared/verification';

interface ReadinessDonutProps {
  confirmed: number;
  unclear: number;
  missing: number;
  onSelectCategory?: (category: 'confirmed' | 'unclear' | 'missing') => void;
}

export function ReadinessDonut({
  confirmed,
  unclear,
  missing,
  onSelectCategory,
}: ReadinessDonutProps) {
  const [hovered, setHovered] = useState<'confirmed' | 'unclear' | 'missing' | null>(null);
  const total = confirmed + unclear + missing;
  const [confirmedPct, unclearPct, missingPct] = calculateLargestRemainderPercentages([
    confirmed,
    unclear,
    missing,
  ]);

  const radius = 56;
  const strokeWidth = 18;
  const circumference = 2 * Math.PI * radius;

  const segments = [
    {
      key: 'confirmed' as const,
      label: 'Confirmed',
      count: confirmed,
      pct: confirmedPct,
      stroke: '#16A34A',
      textClass: 'text-emerald-700 dark:text-emerald-400',
      Icon: CheckCircle2,
    },
    {
      key: 'unclear' as const,
      label: 'Unclear',
      count: unclear,
      pct: unclearPct,
      stroke: '#D97706',
      textClass: 'text-amber-700 dark:text-amber-400',
      Icon: AlertTriangle,
    },
    {
      key: 'missing' as const,
      label: 'Missing',
      count: missing,
      pct: missingPct,
      stroke: '#DC2626',
      textClass: 'text-rose-700 dark:text-rose-400',
      Icon: XCircle,
    },
  ];

  let accumulatedFraction = 0;

  const activeSegment = hovered ? segments.find((s) => s.key === hovered) : null;

  return (
    <div className="flex flex-col items-center gap-5">
      <div className="relative flex h-36 w-36 shrink-0 items-center justify-center">
        <svg
          viewBox="0 0 150 150"
          className="h-36 w-36 -rotate-90"
          role="img"
          aria-label={`Requirement breakdown: ${confirmed} confirmed, ${unclear} unclear, ${missing} missing out of ${total} items`}
        >
          <circle
            cx="75"
            cy="75"
            r={radius}
            fill="none"
            strokeWidth={strokeWidth}
            className="stroke-slate-100 dark:stroke-slate-800"
          />
          {total > 0 &&
            segments.map((seg) => {
              if (seg.count === 0) return null;
              const fraction = seg.count / total;
              const dashLength = fraction * circumference;
              const gapLength = circumference - dashLength;
              const dashOffset = -accumulatedFraction * circumference;
              accumulatedFraction += fraction;

              const isHovered = hovered === seg.key;

              return (
                <circle
                  key={seg.key}
                  cx="75"
                  cy="75"
                  r={radius}
                  fill="none"
                  stroke={seg.stroke}
                  strokeWidth={isHovered ? strokeWidth + 3 : strokeWidth}
                  strokeDasharray={`${dashLength} ${gapLength}`}
                  strokeDashoffset={dashOffset}
                  className="cursor-pointer transition-all duration-150"
                  onMouseEnter={() => setHovered(seg.key)}
                  onMouseLeave={() => setHovered(null)}
                  onClick={() => onSelectCategory?.(seg.key)}
                />
              );
            })}
        </svg>

        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="font-mono text-2xl font-bold tabular-nums text-[#0F172A] dark:text-white">
            {activeSegment ? activeSegment.count : total}
          </span>
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {activeSegment ? `${activeSegment.label} (${activeSegment.pct}%)` : 'Total Items'}
          </span>
        </div>
      </div>

      <div className="w-full space-y-2">
        {segments.map((seg) => {
          const Icon = seg.Icon;
          return (
            <button
              key={seg.key}
              type="button"
              onMouseEnter={() => setHovered(seg.key)}
              onMouseLeave={() => setHovered(null)}
              onFocus={() => setHovered(seg.key)}
              onBlur={() => setHovered(null)}
              onClick={() => onSelectCategory?.(seg.key)}
              className={`flex min-h-[44px] w-full items-center justify-between gap-3 rounded-lg border px-3.5 py-2 text-left transition-colors ${
                hovered === seg.key
                  ? 'border-slate-300 bg-slate-50 dark:border-slate-600 dark:bg-slate-800/80'
                  : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800/50'
              }`}
            >
              <span className="flex items-center gap-2 text-sm font-medium text-[#0F172A] dark:text-slate-100">
                <Icon className={`h-4 w-4 shrink-0 ${seg.textClass}`} />
                {seg.label}
              </span>
              <span className="flex shrink-0 items-center gap-2 font-mono text-sm tabular-nums">
                <span className={`font-semibold ${seg.textClass}`}>{seg.count}</span>
                <span className="text-xs text-slate-500 dark:text-slate-400">({seg.pct}%)</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
