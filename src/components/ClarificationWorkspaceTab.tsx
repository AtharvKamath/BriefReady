import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  HelpCircle,
  History,
  Loader2,
  Minus,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  SkipForward,
  Sparkles,
} from 'lucide-react';
import type {
  AnalysisComparisonSummary,
  BriefAnalysis,
  ClarificationAnswer,
  ClarificationAnswerStatus,
  ClarificationRoundSnapshot,
} from '../shared/types';
import {
  computeClarificationProgress,
  inferQuestionInputMeta,
} from '../shared/clarification';
import { MAX_CLARIFICATION_ANSWER_LENGTH } from '../shared/schema';

interface ClarificationWorkspaceTabProps {
  analysis: BriefAnalysis;
  originalAnalysis: BriefAnalysis | null;
  viewingSnapshot: 'latest' | 'original';
  onChangeViewingSnapshot: (view: 'latest' | 'original') => void;
  answersMap: Record<string, ClarificationAnswer>;
  clarificationHistory: ClarificationRoundSnapshot[];
  comparison: AnalysisComparisonSummary | null;
  focusedQuestionId?: string | null;
  isRegenerating: boolean;
  regenerationError: string | null;
  hasManualBriefEdits: boolean;
  onUpdateAnswer: (
    questionId: string,
    questionText: string,
    relatedTopic: string,
    status: ClarificationAnswerStatus,
    answerText: string,
    relatedRiskId?: string,
    meta?: {
      questionStableId?: string;
      decisionKey?: string;
      relatedRiskIds?: string[];
      relatedRiskStableIds?: string[];
    }
  ) => void;
  onRegenerate: () => void;
  onResetProject: () => void;
}

export function ClarificationWorkspaceTab({
  analysis,
  originalAnalysis,
  viewingSnapshot,
  onChangeViewingSnapshot,
  answersMap,
  clarificationHistory,
  comparison,
  focusedQuestionId,
  isRegenerating,
  regenerationError,
  hasManualBriefEdits,
  onUpdateAnswer,
  onRegenerate,
  onResetProject,
}: ClarificationWorkspaceTabProps) {
  const [confirmOverwriteOpen, setConfirmOverwriteOpen] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const questionRefs = useRef<Record<string, HTMLLIElement | null>>({});
  const workspaceTopRef = useRef<HTMLDivElement | null>(null);
  const prevHistoryCountRef = useRef<number>(clarificationHistory.length);

  const progress = useMemo(
    () => computeClarificationProgress(analysis.clientQuestions, answersMap),
    [analysis.clientQuestions, answersMap]
  );

  useEffect(() => {
    if (clarificationHistory.length > prevHistoryCountRef.current) {
      workspaceTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    prevHistoryCountRef.current = clarificationHistory.length;
  }, [clarificationHistory.length]);

  useEffect(() => {
    if (focusedQuestionId && questionRefs.current[focusedQuestionId]) {
      questionRefs.current[focusedQuestionId]?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }
  }, [focusedQuestionId]);

  const handleRegenerateClick = () => {
    if (progress.answered === 0) return;
    if (hasManualBriefEdits) {
      setConfirmOverwriteOpen(true);
      return;
    }
    onRegenerate();
  };

  const priorityBadgeClass = (priority: 'High' | 'Medium' | 'Low') => {
    if (priority === 'High') {
      return 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900/60';
    }
    if (priority === 'Medium') {
      return 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900/60';
    }
    return 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
  };

  const renderDeltaBadge = (delta: number) => {
    if (delta > 0) {
      return (
        <span className="inline-flex items-center gap-0.5 font-mono text-xs font-semibold text-emerald-800 dark:text-emerald-300">
          <ArrowUpRight className="h-3.5 w-3.5" />+{delta}%
        </span>
      );
    }
    if (delta < 0) {
      return (
        <span className="inline-flex items-center gap-0.5 font-mono text-xs font-semibold text-rose-800 dark:text-rose-300">
          <ArrowDownRight className="h-3.5 w-3.5" />
          {delta}%
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-0.5 font-mono text-xs font-semibold text-slate-600 dark:text-slate-300">
        <Minus className="h-3.5 w-3.5" />
        0%
      </span>
    );
  };

  return (
    <div ref={workspaceTopRef} className="space-y-5">
      {/* Header & Snapshot Switcher */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h3 className="text-base font-semibold text-[#0F172A] dark:text-white">
              Interactive Client Clarification Workspace
            </h3>
            <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              Record client replies directly beside each question — you do not need to answer every
              question. Mark undecided items as &ldquo;Not decided yet&rdquo; or &ldquo;Skip&rdquo;
              (skipped/undecided items are never treated as confirmed requirements).
            </p>
          </div>

          {originalAnalysis && clarificationHistory.length > 0 && (
            <div className="flex shrink-0 flex-wrap items-center gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => onChangeViewingSnapshot('original')}
                className={`min-h-[34px] rounded-md border px-2.5 py-1 font-medium transition-colors ${
                  viewingSnapshot === 'original'
                    ? 'border-[#0F766E] bg-[#0F766E] text-white dark:border-[#14B8A6] dark:bg-[#14B8A6] dark:text-[#0F172A]'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                Original Analysis
              </button>
              <button
                type="button"
                onClick={() => onChangeViewingSnapshot('latest')}
                className={`min-h-[34px] rounded-md border px-2.5 py-1 font-medium transition-colors ${
                  viewingSnapshot === 'latest'
                    ? 'border-[#0F766E] bg-[#0F766E] text-white dark:border-[#14B8A6] dark:bg-[#14B8A6] dark:text-[#0F172A]'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                Latest (Round {analysis.clarificationRound ?? clarificationHistory.length})
              </button>
            </div>
          )}
        </div>

        {/* Progress Counters & Bar */}
        <div className="grid grid-cols-2 gap-2.5 border-t border-slate-100 pt-4 dark:border-slate-800 sm:grid-cols-5">
          <div className="rounded-lg bg-[#F8FAFC] p-2.5 dark:bg-[#0B1120]">
            <p className="text-[11px] font-medium text-slate-700 dark:text-slate-300">Total Questions</p>
            <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-[#0F172A] dark:text-white">
              {progress.total}
            </p>
          </div>
          <div className="rounded-lg bg-emerald-50/70 p-2.5 dark:bg-emerald-950/20">
            <p className="text-[11px] font-medium text-emerald-800 dark:text-emerald-300">Answered</p>
            <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-emerald-900 dark:text-emerald-200">
              {progress.answered}
            </p>
          </div>
          <div className="rounded-lg bg-amber-50/70 p-2.5 dark:bg-amber-950/20">
            <p className="text-[11px] font-medium text-amber-800 dark:text-amber-300">Not Decided</p>
            <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-amber-900 dark:text-amber-200">
              {progress.notDecided}
            </p>
          </div>
          <div className="rounded-lg bg-slate-100/80 p-2.5 dark:bg-slate-800/70">
            <p className="text-[11px] font-medium text-slate-700 dark:text-slate-300">Skipped</p>
            <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-slate-800 dark:text-slate-200">
              {progress.skipped}
            </p>
          </div>
          <div className="col-span-2 rounded-lg bg-[#F8FAFC] p-2.5 dark:bg-[#0B1120] sm:col-span-1">
            <p className="text-[11px] font-medium text-slate-700 dark:text-slate-300">Remaining</p>
            <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-teal-800 dark:text-[#2DD4BF]">
              {progress.remaining}
            </p>
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              Clarification Completion
            </span>
            <span className="font-mono font-semibold tabular-nums text-teal-800 dark:text-[#2DD4BF]">
              {progress.completionPercent}% answered
            </span>
          </div>
          <div
            role="progressbar"
            aria-valuenow={progress.completionPercent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Clarification workspace completion"
            className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
          >
            <div
              className="h-full rounded-full bg-[#0F766E] transition-all duration-300 dark:bg-[#14B8A6]"
              style={{ width: `${progress.completionPercent}%` }}
            />
          </div>
        </div>
      </div>

      {/* Before-and-After Comparison Panel (shown after regeneration) */}
      {comparison && (
        <div
          aria-label="Before and after clarification comparison"
          className="space-y-4 rounded-xl border border-teal-200 bg-teal-50/40 p-5 dark:border-teal-900/60 dark:bg-teal-950/20"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#0F766E] dark:text-[#14B8A6]" />
              <h4 className="text-sm font-bold text-[#0F172A] dark:text-white">
                Before &amp; After Clarification Comparison
              </h4>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <span className="font-mono text-slate-600 dark:text-slate-300">
                Readiness: {comparison.originalReadinessScore}% →{' '}
                <strong className="text-[#0F766E] dark:text-[#14B8A6]">
                  {comparison.updatedReadinessScore}%
                </strong>
              </span>
              {renderDeltaBadge(comparison.readinessDelta)}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-4">
            <div className="rounded-lg border border-slate-200/80 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-[11px] font-medium text-emerald-800 dark:text-emerald-300">Confirmed</p>
              <p className="mt-0.5 font-mono text-sm font-bold text-[#0F172A] dark:text-white">
                {comparison.originalCounts.confirmed} → {comparison.updatedCounts.confirmed}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200/80 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-[11px] font-medium text-amber-800 dark:text-amber-300">Unclear</p>
              <p className="mt-0.5 font-mono text-sm font-bold text-[#0F172A] dark:text-white">
                {comparison.originalCounts.unclear} → {comparison.updatedCounts.unclear}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200/80 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-[11px] font-medium text-rose-800 dark:text-rose-300">Missing</p>
              <p className="mt-0.5 font-mono text-sm font-bold text-[#0F172A] dark:text-white">
                {comparison.originalCounts.missing} → {comparison.updatedCounts.missing}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200/80 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-[11px] font-medium text-slate-700 dark:text-slate-300">Open Risks</p>
              <p className="mt-0.5 font-mono text-sm font-bold text-[#0F172A] dark:text-white">
                {comparison.originalCounts.openRisks} → {comparison.updatedCounts.openRisks}
              </p>
            </div>
          </div>

          <div className="grid gap-3 text-xs md:grid-cols-2">
            {comparison.newlyConfirmed.length > 0 && (
              <div className="rounded-lg bg-white p-3 dark:bg-slate-900">
                <p className="font-semibold text-emerald-700 dark:text-emerald-400">
                  Newly Confirmed ({comparison.newlyConfirmed.length})
                </p>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-slate-700 dark:text-slate-300">
                  {comparison.newlyConfirmed.slice(0, 6).map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>
            )}
            {comparison.resolvedAmbiguities.length > 0 && (
              <div className="rounded-lg bg-white p-3 dark:bg-slate-900">
                <p className="font-semibold text-[#0F766E] dark:text-[#14B8A6]">
                  Resolved Ambiguities ({comparison.resolvedAmbiguities.length})
                </p>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-slate-700 dark:text-slate-300">
                  {comparison.resolvedAmbiguities.slice(0, 6).map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>
            )}
            {comparison.resolvedContradictions && comparison.resolvedContradictions.length > 0 && (
              <div className="rounded-lg bg-white p-3 dark:bg-slate-900">
                <p className="font-semibold text-emerald-700 dark:text-emerald-400">
                  Resolved Contradictions ({comparison.resolvedContradictions.length})
                </p>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-slate-700 dark:text-slate-300">
                  {comparison.resolvedContradictions.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>
            )}
            {comparison.resolvedRisks.length > 0 && (
              <div className="rounded-lg bg-white p-3 dark:bg-slate-900">
                <p className="font-semibold text-emerald-700 dark:text-emerald-400">
                  Resolved Risks ({comparison.resolvedRisks.length})
                </p>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-slate-700 dark:text-slate-300">
                  {comparison.resolvedRisks.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>
            )}
            {comparison.newlyIntroduced && comparison.newlyIntroduced.length > 0 && (
              <div className="rounded-lg bg-white p-3 dark:bg-slate-900">
                <p className="font-semibold text-[#0F766E] dark:text-[#14B8A6]">
                  Newly Introduced from Clarifications ({comparison.newlyIntroduced.length})
                </p>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-slate-700 dark:text-slate-300">
                  {comparison.newlyIntroduced.slice(0, 6).map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>
            )}
            {comparison.movedToUnclear && comparison.movedToUnclear.length > 0 && (
              <div className="rounded-lg bg-white p-3 dark:bg-slate-900">
                <p className="font-semibold text-amber-700 dark:text-amber-400">
                  Moved to Unclear ({comparison.movedToUnclear.length})
                </p>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-slate-700 dark:text-slate-300">
                  {comparison.movedToUnclear.slice(0, 6).map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>
            )}
            {comparison.changedConstraints && comparison.changedConstraints.length > 0 && (
              <div className="rounded-lg bg-white p-3 dark:bg-slate-900">
                <p className="font-semibold text-slate-700 dark:text-slate-200">
                  Changed Constraints &amp; Exclusions ({comparison.changedConstraints.length})
                </p>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-slate-700 dark:text-slate-300">
                  {comparison.changedConstraints.slice(0, 6).map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>
            )}
            {comparison.newlyIdentifiedRisks && comparison.newlyIdentifiedRisks.length > 0 && (
              <div className="rounded-lg bg-white p-3 dark:bg-slate-900">
                <p className="font-semibold text-rose-700 dark:text-rose-400">
                  Newly Identified Risks ({comparison.newlyIdentifiedRisks.length})
                </p>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-slate-700 dark:text-slate-300">
                  {comparison.newlyIdentifiedRisks.slice(0, 6).map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>
            )}
            {comparison.remainingMissing.length > 0 && (
              <div className="rounded-lg bg-white p-3 dark:bg-slate-900">
                <p className="font-semibold text-rose-700 dark:text-rose-400">
                  Remaining Missing Details ({comparison.remainingMissing.length})
                </p>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-slate-700 dark:text-slate-300">
                  {comparison.remainingMissing.slice(0, 6).map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>
            )}
            {comparison.changedOrConflicting.length > 0 && (
              <div className="rounded-lg bg-white p-3 dark:bg-slate-900 md:col-span-2">
                <p className="font-semibold text-amber-700 dark:text-amber-400">
                  Changed or Conflicting Items ({comparison.changedOrConflicting.length})
                </p>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-slate-700 dark:text-slate-300">
                  {comparison.changedOrConflicting.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {analysis.clarificationTrace && analysis.clarificationTrace.length > 0 && (
            <div className="rounded-lg border border-teal-200/70 bg-white p-3 text-xs dark:border-teal-900/50 dark:bg-slate-900">
              <p className="font-semibold text-[#0F172A] dark:text-white">
                Clarification Answer Traceability ({analysis.clarificationTrace.length})
              </p>
              <ul className="mt-2 space-y-1.5 text-slate-700 dark:text-slate-300">
                {analysis.clarificationTrace.map((tr) => (
                  <li key={tr.answerId ?? `${tr.questionId}-${tr.relatedTopic}`} className="flex flex-wrap items-baseline gap-1.5">
                    <span className="font-mono font-semibold text-[#0F766E] dark:text-[#14B8A6]">
                      {tr.questionId}
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                        tr.outcome === 'confirmed'
                          ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                          : tr.outcome === 'exclusion'
                            ? 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'
                            : tr.outcome === 'still_unclear'
                              ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                              : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {tr.outcome === 'confirmed'
                        ? 'Confirmed'
                        : tr.outcome === 'exclusion'
                          ? 'Excluded'
                          : tr.outcome === 'still_unclear'
                            ? 'Still Unclear'
                            : 'Deferred'}
                    </span>
                    <span className="font-medium text-[#0F172A] dark:text-slate-100">
                      {tr.relatedTopic}:
                    </span>
                    <span>
                      {tr.answerText ? `"${tr.answerText}"` : tr.note}
                    </span>
                    {(() => {
                      const targets = [
                        ...(tr.linkedRequirementIds ?? []),
                        ...(tr.linkedRiskIds ?? []),
                      ];
                      if (targets.length === 0) return null;
                      return (
                        <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                          → {targets.join(', ')}
                        </span>
                      );
                    })()}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Clarification History Toggle */}
      {clarificationHistory.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setShowHistory((p) => !p)}
              aria-expanded={showHistory}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F172A] hover:text-[#0F766E] dark:text-white dark:hover:text-[#14B8A6]"
            >
              <History className="h-3.5 w-3.5" />
              Clarification History ({clarificationHistory.length}{' '}
              {clarificationHistory.length === 1 ? 'round' : 'rounds'} submitted)
            </button>
            <button
              type="button"
              onClick={() => setConfirmResetOpen(true)}
              className="inline-flex items-center gap-1 text-xs font-medium text-rose-700 hover:underline dark:text-rose-400"
            >
              <RotateCcw className="h-3 w-3" />
              Reset Project
            </button>
          </div>

          {showHistory && (
            <div className="mt-3 space-y-3 border-t border-slate-100 pt-3 dark:border-slate-800">
              {clarificationHistory.map((round) => (
                <div
                  key={round.roundNumber}
                  className="rounded-lg bg-[#F8FAFC] p-3 text-xs dark:bg-[#0B1120]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[#0F172A] dark:text-white">
                      Round {round.roundNumber}
                    </span>
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      Readiness after: {round.readinessScoreAfter}% · {round.confirmedCountAfter}C /{' '}
                      {round.unclearCountAfter}U / {round.missingCountAfter}M
                    </span>
                  </div>
                  <ul className="mt-2 space-y-1 text-slate-700 dark:text-slate-300">
                    {round.answers
                      .filter((a) => a.status === 'answered' && a.answerText.trim())
                      .map((a) => (
                        <li key={a.answerId ?? `${round.roundNumber}-${a.questionId}`}>
                          <strong className="font-mono text-[#0F766E] dark:text-[#14B8A6]">
                            {a.questionId}:
                          </strong>{' '}
                          {a.answerText}
                        </li>
                      ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Regeneration Error Notice (Preserves Answers) */}
      {regenerationError && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-100 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
            <div>
              <p className="font-semibold">Brief regeneration could not be completed</p>
              <p className="mt-0.5 text-rose-800 dark:text-rose-200">
                {regenerationError} Your original analysis and all entered clarification answers
                have been preserved.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleRegenerateClick}
            disabled={isRegenerating}
            className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg bg-rose-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-600 dark:disabled:bg-slate-800 dark:disabled:text-slate-300"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry Update
          </button>
        </div>
      )}

      {/* Inline Warning Before Overwriting Manual Brief Edits */}
      {confirmOverwriteOpen && (
        <div
          role="alertdialog"
          aria-labelledby="overwrite-brief-heading"
          className="flex flex-col gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100 sm:flex-row sm:items-center sm:justify-between"
        >
          <div>
            <p id="overwrite-brief-heading" className="text-sm font-semibold">
              Regenerate brief and replace your manual brief edits?
            </p>
            <p className="mt-0.5 text-amber-800 dark:text-amber-200">
              You have manual edits in the Final Brief tab. Regenerating with your clarification
              answers will replace the manually edited brief text with the updated brief.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmOverwriteOpen(false)}
              className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmOverwriteOpen(false);
                onRegenerate();
              }}
              className="min-h-[36px] rounded-lg bg-[#0F766E] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#0D6660] dark:bg-[#14B8A6] dark:text-[#0F172A]"
            >
              Confirm &amp; Regenerate
            </button>
          </div>
        </div>
      )}

      {/* Inline Reset Confirmation */}
      {confirmResetOpen && (
        <div
          role="alertdialog"
          aria-labelledby="reset-workspace-heading"
          className="flex flex-col gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-950 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-100 sm:flex-row sm:items-center sm:justify-between"
        >
          <div>
            <p id="reset-workspace-heading" className="text-sm font-semibold">
              Reset project, clarification answers, and saved history?
            </p>
            <p className="mt-0.5 text-rose-800 dark:text-rose-200">
              This clears the current analysis, clarification answers, and local project state.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmResetOpen(false)}
              className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmResetOpen(false);
                onResetProject();
              }}
              className="min-h-[36px] rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
            >
              Confirm Reset
            </button>
          </div>
        </div>
      )}

      {/* Question Cards List */}
      {analysis.clientQuestions.length === 0 ? (
        <div className="rounded-xl border border-dashed border-emerald-200 bg-white p-8 text-center dark:border-emerald-900/50 dark:bg-slate-900">
          <CheckCircle2 className="mx-auto h-7 w-7 text-emerald-600 dark:text-emerald-400" />
          <p className="mt-2 text-sm font-semibold text-[#0F172A] dark:text-white">
            All generated clarification questions have been resolved.
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Proceed to the Final Brief tab to review, edit, copy, or download the Project Brief PDF.
          </p>
        </div>
      ) : (
        <ol className="space-y-4">
          {analysis.clientQuestions.map((q) => {
            const entry =
              answersMap[q.id] ??
              (q.stableId
                ? Object.values(answersMap).find((a) => a.questionStableId === q.stableId)
                : undefined);
            const status: ClarificationAnswerStatus = entry?.status ?? 'unanswered';
            const answerText = entry?.answerText ?? '';
            const inputMeta = inferQuestionInputMeta(q);
            const isHighlighted = focusedQuestionId === q.id;
            const isReadOnlySnapshot = viewingSnapshot === 'original';
            const qMeta = {
              questionStableId: q.stableId,
              decisionKey: q.decisionKey,
              relatedRiskIds: q.relatedRiskIds,
              relatedRiskStableIds: q.relatedRiskStableIds,
            };

            return (
              <li
                key={q.stableId ?? q.id}
                ref={(el) => {
                  questionRefs.current[q.id] = el;
                }}
                className={`rounded-xl border bg-white p-5 transition-colors dark:bg-slate-900 ${
                  isHighlighted
                    ? 'border-[#0F766E] ring-2 ring-[#0F766E]/20 dark:border-[#14B8A6] dark:ring-[#14B8A6]/20'
                    : status === 'answered'
                      ? 'border-emerald-200 dark:border-emerald-900/60'
                      : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-[#0F766E] dark:text-[#14B8A6]">
                      {q.id}
                    </span>
                    <span
                      className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] font-semibold ${priorityBadgeClass(q.priority)}`}
                    >
                      {q.priority} Priority
                    </span>
                    {q.sourceType === 'risk' && (
                      <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
                        <ShieldAlert className="h-3 w-3" />
                        Risk Resolution
                      </span>
                    )}
                    <span className="text-slate-600 dark:text-slate-300">{q.relatedTopic}</span>
                  </div>

                  {/* Answer Status Indicator */}
                  <span
                    className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                      status === 'answered'
                        ? 'text-emerald-800 dark:text-emerald-300'
                        : status === 'not_decided'
                          ? 'text-amber-800 dark:text-amber-300'
                          : status === 'skipped'
                            ? 'text-slate-700 dark:text-slate-300'
                            : 'text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {status === 'answered' ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Answered
                      </>
                    ) : status === 'not_decided' ? (
                      <>
                        <Clock className="h-3.5 w-3.5" />
                        Not decided yet
                      </>
                    ) : status === 'skipped' ? (
                      <>
                        <SkipForward className="h-3.5 w-3.5" />
                        Skipped
                      </>
                    ) : (
                      <>
                        <HelpCircle className="h-3.5 w-3.5" />
                        Unanswered
                      </>
                    )}
                  </span>
                </div>

                <p className="mt-2.5 text-sm font-semibold leading-snug text-[#0F172A] dark:text-white">
                  {q.question}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  <strong className="font-medium text-slate-800 dark:text-slate-200">
                    Why it matters:
                  </strong>{' '}
                  {q.whyItMatters}
                </p>

                {/* Quick Choice / Yes-No Suggestions where relevant */}
                {!isReadOnlySnapshot && inputMeta.suggestedChoices.length > 0 && (
                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      Quick select:
                    </span>
                    {inputMeta.suggestedChoices.map((choice) => {
                      const activeChoice =
                        status === 'answered' &&
                        answerText.trim().toLowerCase() === choice.toLowerCase();
                      return (
                        <button
                          key={choice}
                          type="button"
                          disabled={isRegenerating}
                          onClick={() =>
                            onUpdateAnswer(
                              q.id,
                              q.question,
                              q.relatedTopic,
                              'answered',
                              choice,
                              q.relatedRiskId,
                              qMeta
                            )
                          }
                          className={`min-h-[32px] rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                            activeChoice
                              ? 'border-[#0F766E] bg-[#0F766E] text-white dark:border-[#14B8A6] dark:bg-[#14B8A6] dark:text-[#0F172A]'
                              : 'border-slate-200 bg-[#F8FAFC] text-slate-700 hover:border-[#0F766E]/50 hover:bg-teal-50/50 dark:border-slate-700 dark:bg-[#0B1120] dark:text-slate-200'
                          }`}
                        >
                          {choice}
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Free-text Answer Input */}
                <div className="mt-3">
                  <label htmlFor={`clarification-input-${q.id}`} className="sr-only">
                    Client answer for question {q.id}: {q.question}
                  </label>
                  <textarea
                    id={`clarification-input-${q.id}`}
                    rows={2}
                    disabled={isRegenerating || isReadOnlySnapshot}
                    maxLength={MAX_CLARIFICATION_ANSWER_LENGTH}
                    value={answerText}
                    onChange={(e) => {
                      const val = e.target.value;
                      onUpdateAnswer(
                        q.id,
                        q.question,
                        q.relatedTopic,
                        val.trim().length > 0 ? 'answered' : 'unanswered',
                        val,
                        q.relatedRiskId,
                        qMeta
                      );
                    }}
                    placeholder={
                      isReadOnlySnapshot
                        ? 'Switch to Latest Analysis to answer questions.'
                        : 'Type the client’s answer here (short or detailed response)...'
                    }
                    className="w-full rounded-lg border border-slate-300 bg-[#F8FAFC] p-3 text-sm text-[#0F172A] placeholder:text-slate-500 focus:border-[#0F766E] focus:outline-none disabled:opacity-60 dark:border-slate-700 dark:bg-[#0B1120] dark:text-slate-100 dark:placeholder:text-slate-400 dark:focus:border-[#14B8A6]"
                  />
                </div>

                {/* Action Controls: Not Decided Yet / Skip */}
                {!isReadOnlySnapshot && (
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={isRegenerating}
                        onClick={() =>
                          onUpdateAnswer(
                            q.id,
                            q.question,
                            q.relatedTopic,
                            status === 'not_decided' ? 'unanswered' : 'not_decided',
                            '',
                            q.relatedRiskId,
                            qMeta
                          )
                        }
                        className={`inline-flex min-h-[34px] items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                          status === 'not_decided'
                            ? 'border-amber-400 bg-amber-50 text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        <Clock className="h-3 w-3" />
                        Not decided yet
                      </button>

                      <button
                        type="button"
                        disabled={isRegenerating}
                        onClick={() =>
                          onUpdateAnswer(
                            q.id,
                            q.question,
                            q.relatedTopic,
                            status === 'skipped' ? 'unanswered' : 'skipped',
                            '',
                            q.relatedRiskId,
                            qMeta
                          )
                        }
                        className={`inline-flex min-h-[34px] items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                          status === 'skipped'
                            ? 'border-slate-400 bg-slate-100 text-slate-900 dark:border-slate-600 dark:bg-slate-700 dark:text-white'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        <SkipForward className="h-3 w-3" />
                        Skip question
                      </button>
                    </div>

                    {answerText.length > 0 && (
                      <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                        {answerText.length}/{MAX_CLARIFICATION_ANSWER_LENGTH}
                      </span>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}

      {/* Sticky Bottom Review & Regeneration Bar */}
      {viewingSnapshot === 'latest' && analysis.clientQuestions.length > 0 && (
        <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-xs text-slate-600 dark:text-slate-300">
            <p className="font-semibold text-[#0F172A] dark:text-white">
              Ready to update requirements?
            </p>
            <p className="mt-0.5">
              {progress.answered} answered · {progress.notDecided} not decided · {progress.skipped}{' '}
              skipped. Original request stays preserved; new confirmations are tagged as
              clarification answers.
            </p>
          </div>

          <button
            type="button"
            disabled={isRegenerating || progress.answered === 0}
            onClick={handleRegenerateClick}
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-lg bg-[#0F766E] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0D6660] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-600 dark:bg-[#14B8A6] dark:text-[#0F172A] dark:hover:bg-[#2DD4BF] dark:disabled:bg-slate-800 dark:disabled:text-slate-300"
          >
            {isRegenerating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Updating Brief &amp; Risks...
              </>
            ) : (
              <>
                <RefreshCw className="h-4 w-4" />
                Update Requirements &amp; Regenerate Brief
              </>
            )}
          </button>
        </div>
      )}

      {viewingSnapshot === 'original' && (
        <div className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-100">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
            <span>You are viewing the original pre-clarification snapshot (read-only).</span>
          </div>
          <button
            type="button"
            onClick={() => onChangeViewingSnapshot('latest')}
            className="font-semibold text-[#0F766E] underline dark:text-[#14B8A6]"
          >
            Return to Latest Analysis
          </button>
        </div>
      )}
    </div>
  );
}
