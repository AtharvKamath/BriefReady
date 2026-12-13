import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  Info,
  MessageSquareText,
  Quote,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type {
  AnalysisComparisonSummary,
  BriefAnalysis,
  ClarificationAnswer,
  ClarificationAnswerStatus,
  ClarificationRoundSnapshot,
  DeliverableStatus,
} from '../shared/types';
import { buildReadinessDependencyDistinctionNote } from '../shared/verification';
import { ReadinessDonut } from './ReadinessDonut';
import { OriginalRequestPanel, type ActiveHighlight } from './OriginalRequestPanel';
import { QuestionsTab } from './QuestionsTab';
import { DeliverablesTab } from './DeliverablesTab';
import { FinalBriefSection } from './FinalBriefSection';
import { RiskAssessmentTab } from './RiskAssessmentTab';
import { ClarificationWorkspaceTab } from './ClarificationWorkspaceTab';

export type ResultTabId =
  | 'overview'
  | 'confirmed'
  | 'unclear'
  | 'missing'
  | 'risks'
  | 'clarification'
  | 'questions'
  | 'deliverables'
  | 'brief';

interface ResultsDashboardProps {
  analysis: BriefAnalysis;
  originalAnalysis: BriefAnalysis | null;
  viewingSnapshot: 'latest' | 'original';
  onChangeViewingSnapshot: (view: 'latest' | 'original') => void;
  clarificationAnswers: Record<string, ClarificationAnswer>;
  clarificationHistory: ClarificationRoundSnapshot[];
  comparison: AnalysisComparisonSummary | null;
  isLoading?: boolean;
  isRegenerating: boolean;
  regenerationError: string | null;
  hasManualBriefEdits: boolean;
  onUpdateClarificationAnswer: (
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
  onRegenerateWithAnswers: () => void;
  isStale?: boolean;
  customBriefText: string | null;
  onUpdateBriefText: (text: string | null) => void;
  onRestoreOriginalDraft: () => void;
  onResetAnalysis: () => void;
  onMoveConfirmedToUnclear: (id: string) => void;
  onPromoteUnclearToConfirmed: (id: string) => void;
  onEditQuestion: (id: string, newText: string) => void;
  onToggleDeliverable: (id: string) => void;
  onEditDeliverable: (id: string, name: string, description: string) => void;
  onDeleteDeliverable: (id: string) => void;
  onAddDeliverable: (name: string, description: string, status: DeliverableStatus) => void;
  onRetryWithGemini?: () => void;
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function ResultsDashboard({
  analysis,
  originalAnalysis,
  viewingSnapshot,
  onChangeViewingSnapshot,
  clarificationAnswers,
  clarificationHistory,
  comparison,
  isLoading = false,
  isRegenerating,
  regenerationError,
  hasManualBriefEdits,
  onUpdateClarificationAnswer,
  onRegenerateWithAnswers,
  isStale = false,
  customBriefText,
  onUpdateBriefText,
  onRestoreOriginalDraft,
  onResetAnalysis,
  onMoveConfirmedToUnclear,
  onPromoteUnclearToConfirmed,
  onEditQuestion,
  onToggleDeliverable,
  onEditDeliverable,
  onDeleteDeliverable,
  onAddDeliverable,
  onRetryWithGemini,
  onToast,
}: ResultsDashboardProps) {
  const [activeTab, setActiveTab] = useState<ResultTabId>('overview');
  const [activeHighlight, setActiveHighlight] = useState<ActiveHighlight | null>(null);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [showFormula, setShowFormula] = useState(false);
  const [focusedQuestionId, setFocusedQuestionId] = useState<string | null>(null);

  // Round 3 Fix for Evidence Highlight Carryover:
  // Always clear obsolete evidence highlight whenever the request text, analysis run,
  // snapshot view, stale state, or loading/regeneration state changes.
  useEffect(() => {
    setActiveHighlight(null);
  }, [
    analysis.analyzedAt,
    analysis.originalRequest,
    isStale,
    viewingSnapshot,
    isLoading,
    isRegenerating,
  ]);

  // Safety guard: validate activeHighlight offsets for original_request, or quote for clarification_answer
  const safeActiveHighlight =
    activeHighlight === null
      ? null
      : activeHighlight.source === 'clarification_answer'
        ? activeHighlight.quote.trim().length > 0
          ? activeHighlight
          : null
        : activeHighlight.startOffset >= 0 &&
            activeHighlight.endOffset > activeHighlight.startOffset &&
            activeHighlight.endOffset <= analysis.originalRequest.length
          ? activeHighlight
          : null;

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleQuoteClick = (
    itemId: string,
    label: string,
    startOffset: number | null,
    endOffset: number | null,
    tone: 'confirmed' | 'unclear'
  ) => {
    if (
      startOffset === null ||
      endOffset === null ||
      startOffset < 0 ||
      endOffset > analysis.originalRequest.length ||
      endOffset <= startOffset
    ) {
      onToast('info', 'This quote could not be matched verbatim in the original request.');
      return;
    }
    setActiveHighlight({
      source: 'original_request',
      itemId,
      label,
      startOffset,
      endOffset,
      tone,
    });
  };

  const handleClarificationQuoteClick = (
    itemId: string,
    label: string,
    quote: string,
    questionId: string | undefined,
    tone: 'confirmed' | 'unclear',
    answerId?: string,
    questionStableId?: string
  ) => {
    const allKnownAnswers: ClarificationAnswer[] = [
      ...(analysis.appliedClarificationAnswers ?? []),
      ...clarificationHistory.flatMap((round) => round.answers),
      ...Object.values(clarificationAnswers),
    ];
    const normQuote = quote.trim().toLowerCase();
    const matchedAnswer =
      (answerId
        ? allKnownAnswers.find((a) => a.answerId === answerId && a.answerText.trim().length > 0)
        : undefined) ??
      (questionStableId
        ? allKnownAnswers.find(
            (a) => a.questionStableId === questionStableId && a.answerText.trim().length > 0
          )
        : undefined) ??
      allKnownAnswers.find(
        (a) => a.status === 'answered' && a.answerText.trim().toLowerCase() === normQuote
      ) ??
      (questionId
        ? allKnownAnswers.find((a) => a.questionId === questionId && a.answerText.trim().length > 0)
        : undefined);

    setActiveHighlight({
      source: 'clarification_answer',
      itemId,
      label,
      questionId: matchedAnswer?.questionId ?? questionId,
      questionText: matchedAnswer?.questionText,
      answerText: matchedAnswer?.answerText || quote,
      quote,
      tone,
    });
  };

  const handleJumpToClarification = (
    riskId: string,
    questionText: string,
    riskStableId?: string
  ) => {
    const match =
      (riskStableId
        ? analysis.clientQuestions.find((q) => q.relatedRiskStableIds?.includes(riskStableId))
        : undefined) ??
      analysis.clientQuestions.find(
        (q) => q.relatedRiskIds?.includes(riskId) || q.relatedRiskId === riskId
      ) ??
      analysis.clientQuestions.find(
        (q) => q.question.trim().toLowerCase() === questionText.trim().toLowerCase()
      );
    setFocusedQuestionId(match?.id ?? null);
    setActiveTab('clarification');
  };

  const { readinessScore, trustGateSummary } = analysis;
  const risks = analysis.risks ?? [];
  const openRisksCount = risks.filter((r) => r.status !== 'Resolved').length;
  const readinessDependencyDistinctionNote = buildReadinessDependencyDistinctionNote(analysis);

  const scoreBarColor =
    readinessScore.statusBand === 'critical'
      ? 'bg-rose-600'
      : readinessScore.statusBand === 'moderate'
        ? 'bg-amber-500'
        : readinessScore.statusBand === 'good'
          ? 'bg-[#0F766E] dark:bg-[#14B8A6]'
          : 'bg-emerald-600';

  const tabs: Array<{ id: ResultTabId; label: string; count?: number }> = [
    { id: 'overview', label: 'Overview' },
    { id: 'confirmed', label: 'Confirmed', count: analysis.confirmedRequirements.length },
    { id: 'unclear', label: 'Unclear', count: analysis.unclearRequirements.length },
    { id: 'missing', label: 'Missing', count: analysis.missingInformation.length },
    { id: 'risks', label: 'Risk Assessment', count: risks.length },
    { id: 'clarification', label: 'Clarification Workspace', count: analysis.clientQuestions.length },
    { id: 'questions', label: 'Questions List', count: analysis.clientQuestions.length },
    { id: 'deliverables', label: 'Deliverables', count: analysis.deliverables.length },
    { id: 'brief', label: 'Final Brief' },
  ];

  const isRuleBasedFallback = analysis.analysisMode === 'rule-based-fallback';

  return (
    <section
      aria-label="Requirement analysis results"
      data-stale={isStale ? 'true' : 'false'}
      className={`space-y-6 transition-opacity ${isStale ? 'opacity-70' : 'opacity-100'}`}
    >
      {/* Explicit Rule-Based Fallback Notice (only when Gemini AI was unavailable) */}
      {isRuleBasedFallback && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-xl border border-rose-200 bg-rose-50/90 px-4 py-3.5 text-sm text-rose-950 dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-100 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
            <div>
              <p className="font-semibold">
                {analysis.fallbackLabel ?? 'Rule-Based Analysis — Gemini AI Unavailable'}
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-rose-800 dark:text-rose-200">
                {analysis.fallbackReason ??
                  'Live Gemini AI could not be reached. These results were extracted deterministically from your text with verified verbatim quotes only.'}
              </p>
            </div>
          </div>
          {onRetryWithGemini && (
            <button
              type="button"
              onClick={onRetryWithGemini}
              className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg bg-rose-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-rose-800"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry with Gemini AI
            </button>
          )}
        </div>
      )}

      {/* Permanent Human Review Banner */}
      <div
        role="note"
        className="flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-sm text-amber-950 dark:border-amber-900/70 dark:bg-amber-950/30 dark:text-amber-100 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="flex items-start gap-2.5 sm:items-center">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400 sm:mt-0" />
          <p>
            <strong className="font-semibold">
              {isRuleBasedFallback
                ? 'Rule-based draft: verify with the client.'
                : 'AI draft: verify with the client.'}
            </strong>{' '}
            Nothing is sent or saved to a server automatically. You remain the decision-maker.
          </p>
        </div>
        <span className="shrink-0 text-xs font-semibold text-amber-900 dark:text-amber-300">
          {analysis.reviewStatus === 'user-reviewed'
            ? 'Status: User-Reviewed'
            : isRuleBasedFallback
              ? 'Status: Rule-Based Draft'
              : 'Status: AI Draft'}
        </span>
      </div>

      {/* Validation & Trust Gate Warnings (e.g., prompt injection or downgraded quotes) */}
      {analysis.validationWarnings.length > 0 && (
        <div className="space-y-2">
          {analysis.validationWarnings.map((warn) => (
            <div
              key={warn.id}
              role="status"
              className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-xs leading-relaxed ${
                warn.severity === 'warning'
                  ? 'border-rose-200 bg-rose-50/70 text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-200'
                  : 'border-slate-200 bg-white text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
              }`}
            >
              <Info className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{warn.message}</span>
            </div>
          ))}
        </div>
      )}

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-700 dark:text-slate-300">Total Items</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#0F172A] dark:text-white">
            {readinessScore.totalCount}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setActiveTab('confirmed')}
          className="rounded-xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-emerald-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-emerald-800"
        >
          <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-800 dark:text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Confirmed
          </p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#0F172A] dark:text-white">
            {readinessScore.confirmedCount}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('unclear')}
          className="rounded-xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-amber-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-amber-800"
        >
          <p className="flex items-center gap-1.5 text-xs font-medium text-amber-800 dark:text-amber-300">
            <AlertTriangle className="h-3.5 w-3.5" />
            Unclear
          </p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#0F172A] dark:text-white">
            {readinessScore.unclearCount}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('missing')}
          className="rounded-xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-rose-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-rose-800"
        >
          <p className="flex items-center gap-1.5 text-xs font-medium text-rose-800 dark:text-rose-300">
            <XCircle className="h-3.5 w-3.5" />
            Missing
          </p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#0F172A] dark:text-white">
            {readinessScore.missingCount}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('risks')}
          className="rounded-xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-amber-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-amber-800"
        >
          <p className="flex items-center gap-1.5 text-xs font-medium text-amber-800 dark:text-amber-300">
            <ShieldAlert className="h-3.5 w-3.5" />
            Scope Risks
          </p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#0F172A] dark:text-white">
            {openRisksCount}
          </p>
        </button>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-1">
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300">Readiness</p>
            <button
              type="button"
              onClick={() => setShowFormula((p) => !p)}
              aria-expanded={showFormula}
              aria-label="Toggle readiness score formula explanation"
              title="How readiness score is calculated"
              className="rounded text-slate-600 hover:text-teal-800 dark:text-slate-300 dark:hover:text-[#2DD4BF]"
            >
              <Info className="h-3.5 w-3.5" />
            </button>
          </div>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-teal-800 dark:text-[#2DD4BF]">
            {readinessScore.score}%
          </p>
        </div>
      </div>

      {/* Expandable Readiness Score Formula Disclosure */}
      {showFormula && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
          <p className="font-semibold text-[#0F172A] dark:text-white">
            Deterministic Brief Readiness Score Formula
          </p>
          <p className="mt-1 font-mono text-teal-800 dark:text-[#2DD4BF]">
            Readiness Score = {readinessScore.formulaText}
          </p>
          <p className="mt-1 font-mono tabular-nums">
            Current calculation: (({readinessScore.confirmedCount} + 0.5 ×{' '}
            {readinessScore.unclearCount}) / {readinessScore.totalCount}) × 100 ={' '}
            {readinessScore.score}% ({readinessScore.statusLabel})
          </p>
          <p className="mt-1.5 text-slate-600 dark:text-slate-300">{readinessScore.disclaimer}</p>
          {readinessDependencyDistinctionNote && (
            <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
              {readinessDependencyDistinctionNote}
            </p>
          )}
        </div>
      )}

      {/* Main 2-Column Desktop Workspace (Left: Original Request, Right: Tabbed Results) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        <div className="min-w-0 lg:col-span-4">
          <OriginalRequestPanel
            originalRequest={analysis.originalRequest}
            activeHighlight={safeActiveHighlight}
            onClearHighlight={() => setActiveHighlight(null)}
          />
        </div>

        <div className="min-w-0 space-y-5 lg:col-span-8">
          {/* Tab bar */}
          <div
            role="tablist"
            aria-label="Analysis views"
            className="flex max-w-full gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1.5 dark:border-slate-800 dark:bg-slate-900 sm:flex-wrap sm:overflow-visible"
          >
            {tabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-[#0F766E] text-white dark:bg-[#14B8A6] dark:text-[#0F172A]'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-[#0F172A] dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                  }`}
                >
                  <span>{tab.label}</span>
                  {typeof tab.count === 'number' && (
                    <span
                      className={`font-mono text-[11px] tabular-nums ${
                        active ? '' : 'text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* TAB: OVERVIEW */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              {/* Project Overview & Readiness Progress */}
              <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Suggested Project Title
                </p>
                <h2 className="mt-1 text-xl font-bold text-[#0F172A] dark:text-white">
                  {analysis.projectTitle}
                </h2>
                <p className="mt-2.5 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                  {analysis.projectOverview}
                </p>

                <div className="mt-5 border-t border-slate-100 pt-5 dark:border-slate-800">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[#0F172A] dark:text-white">
                      Brief Readiness: {readinessScore.statusLabel}
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-teal-800 dark:text-[#2DD4BF]">
                      {readinessScore.score} / 100
                    </span>
                  </div>
                  <div
                    role="progressbar"
                    aria-valuenow={readinessScore.score}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label="Brief readiness score"
                    className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
                  >
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${scoreBarColor}`}
                      style={{ width: `${readinessScore.score}%` }}
                    />
                  </div>
                  <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
                    Formula: <span className="font-mono">{readinessScore.formulaText}</span>.
                    Planning indicator only — not a guarantee of scope completeness or AI accuracy.
                  </p>
                  {readinessDependencyDistinctionNote && (
                    <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2.5 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-100">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                      <p>{readinessDependencyDistinctionNote}</p>
                    </div>
                  )}
                </div>
              </div>

              {/* Interactive Donut Chart + Trust Gate Summary */}
              <div className="grid gap-6 md:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                  <h3 className="mb-4 text-sm font-semibold text-[#0F172A] dark:text-white">
                    Requirement Distribution
                  </h3>
                  <ReadinessDonut
                    confirmed={readinessScore.confirmedCount}
                    unclear={readinessScore.unclearCount}
                    missing={readinessScore.missingCount}
                    onSelectCategory={(cat) => setActiveTab(cat)}
                  />
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-teal-800 dark:text-[#2DD4BF]" />
                    <h3 className="text-sm font-semibold text-[#0F172A] dark:text-white">
                      Four Trust Gates Summary
                    </h3>
                  </div>

                  <dl className="mt-4 divide-y divide-slate-100 text-xs dark:divide-slate-800">
                    <div className="flex items-start justify-between gap-4 py-2.5">
                      <dt className="text-slate-700 dark:text-slate-300">
                        Gate 1 · Zod Schema Validation
                      </dt>
                      <dd className="shrink-0 text-right font-semibold text-emerald-800 dark:text-emerald-300">
                        {trustGateSummary.gate1SchemaValid ? 'Passed' : 'Failed'}
                      </dd>
                    </div>
                    <div className="flex items-start justify-between gap-4 py-2.5">
                      <dt className="text-slate-700 dark:text-slate-300">
                        Gate 2 · Source Quotes Verified
                      </dt>
                      <dd className="text-right font-mono tabular-nums text-[#0F172A] dark:text-slate-200">
                        {trustGateSummary.gate2ExactMatches} exact ·{' '}
                        {trustGateSummary.gate2NormalizedMatches} normalized
                        {trustGateSummary.gate2UnverifiedCount > 0
                          ? ` · ${trustGateSummary.gate2UnverifiedCount} unverified`
                          : ''}
                      </dd>
                    </div>
                    <div className="flex items-start justify-between gap-4 py-2.5">
                      <dt className="text-slate-700 dark:text-slate-300">
                        Gate 3 · Ambiguity &amp; Cue Rules
                      </dt>
                      <dd className="text-right font-mono tabular-nums text-[#0F172A] dark:text-slate-200">
                        {trustGateSummary.gate3DowngradedCount} downgraded ·{' '}
                        {trustGateSummary.gate3ExclusionsDetected} exclusions
                      </dd>
                    </div>
                    <div className="flex items-start justify-between gap-4 py-2.5">
                      <dt className="text-slate-700 dark:text-slate-300">
                        Gate 4 · Semantic Consistency Review
                      </dt>
                      <dd className="text-right font-mono tabular-nums text-[#0F172A] dark:text-slate-200">
                        {trustGateSummary.gate4Ran
                          ? `${trustGateSummary.gate4PassedCount} supported · ${trustGateSummary.gate4DowngradedCount} downgraded`
                          : 'Manual review required'}
                      </dd>
                    </div>
                    <div className="flex items-start justify-between gap-4 py-2.5">
                      <dt className="text-slate-700 dark:text-slate-300">Analysis Engine</dt>
                      <dd className="text-right font-mono text-[11px] text-[#0F172A] dark:text-slate-200">
                        {isRuleBasedFallback
                          ? 'Rule-Based Fallback (0 AI calls)'
                          : `Live Gemini AI · ${analysis.modelUsed}`}
                      </dd>
                    </div>
                  </dl>
                </div>
              </div>

              {/* Objectives & Pending Decisions */}
              <div className="grid gap-6 md:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                  <h3 className="text-sm font-semibold text-[#0F172A] dark:text-white">
                    Identified Objectives
                  </h3>
                  <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-slate-700 dark:text-slate-300">
                    {analysis.objectives.map((obj, i) => (
                      <li key={i}>{obj}</li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                  <h3 className="text-sm font-semibold text-[#0F172A] dark:text-white">
                    Pending Decisions
                  </h3>
                  <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-slate-700 dark:text-slate-300">
                    {analysis.pendingDecisions.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )}

          {/* TAB: CONFIRMED */}
          {activeTab === 'confirmed' && (
            <div className="space-y-4">
              <div>
                <h3 className="text-base font-semibold text-[#0F172A] dark:text-white">
                  Confirmed Requirements ({analysis.confirmedRequirements.length})
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Explicitly stated in the original message and backed by server-verified quotes.
                  Click a quote to locate it in the original request.
                </p>
              </div>

              {analysis.confirmedRequirements.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
                  <p className="text-sm font-medium text-[#0F172A] dark:text-white">
                    No unambiguously confirmed requirements were found.
                  </p>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                    Because this request is very broad or subjective, review the Unclear and Missing
                    tabs first.
                  </p>
                </div>
              ) : (
                <ul className="space-y-3">
                  {analysis.confirmedRequirements.map((item) => {
                    const isExpanded = Boolean(expandedIds[item.id]);
                    return (
                      <li
                        key={item.id}
                        className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1 font-semibold text-emerald-800 dark:text-emerald-300">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              {item.isExclusion
                                ? item.constraintKind === 'constraint'
                                  ? 'Confirmed · Constraint'
                                  : 'Confirmed · Excluded'
                                : 'Confirmed'}
                            </span>
                            <span aria-hidden="true" className="text-slate-600 dark:text-slate-400">
                              ·
                            </span>
                            <span className="font-mono text-slate-600 dark:text-slate-300">
                              {item.id}
                            </span>
                            <span aria-hidden="true" className="text-slate-600 dark:text-slate-400">
                              ·
                            </span>
                            <span className="text-slate-600 dark:text-slate-300">
                              {item.category}
                            </span>
                            {item.needsHumanReview && (
                              <>
                                <span aria-hidden="true" className="text-slate-600 dark:text-slate-400">
                                  ·
                                </span>
                                <span className="font-medium text-amber-800 dark:text-amber-300">
                                  Needs human review
                                </span>
                              </>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => onMoveConfirmedToUnclear(item.id)}
                            title="Reclassify this requirement as Unclear and recalculate readiness score"
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-[#0F172A] dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                          >
                            <ArrowRightLeft className="h-3 w-3" />
                            Mark Unclear
                          </button>
                        </div>

                        <h4 className="mt-2 text-base font-semibold text-[#0F172A] dark:text-white">
                          {item.title}
                        </h4>
                        <p className="mt-1 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                          {item.description}
                        </p>

                        {/* Evidence quote with strict provenance (Original Request vs Clarification Answer) */}
                        {(() => {
                          const effectiveSource =
                            item.evidenceSource ?? item.quoteVerification.source ?? 'original_request';
                          const effectiveQId =
                            item.evidenceQuestionId ?? item.quoteVerification.sourceQuestionId;
                          return effectiveSource === 'clarification_answer' ? (
                            <button
                              type="button"
                              onClick={() =>
                                handleClarificationQuoteClick(
                                  item.id,
                                  item.title,
                                  item.supportingQuote,
                                  effectiveQId,
                                  'confirmed',
                                  item.evidenceAnswerId
                                )
                              }
                              className="mt-3 flex w-full items-start gap-2 rounded-lg border border-teal-200/80 bg-teal-50/50 px-3.5 py-2.5 text-left transition-colors hover:bg-teal-50 dark:border-teal-900/50 dark:bg-teal-950/20 dark:hover:bg-teal-950/40"
                            >
                              <MessageSquareText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-800 dark:text-[#2DD4BF]" />
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-medium text-teal-950 dark:text-teal-100">
                                  &ldquo;{item.supportingQuote}&rdquo;
                                </p>
                                <p className="mt-0.5 text-[11px] text-teal-800 dark:text-[#2DD4BF]">
                                  From Clarification Answer
                                  {effectiveQId ? ` (${effectiveQId})` : ''} · Verified verbatim (
                                  {item.quoteVerification.matchType} match) · Click to inspect
                                  clarification evidence
                                </p>
                              </div>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                handleQuoteClick(
                                  item.id,
                                  item.title,
                                  item.quoteVerification.startOffset,
                                  item.quoteVerification.endOffset,
                                  'confirmed'
                                )
                              }
                              className="mt-3 flex w-full items-start gap-2 rounded-lg border border-emerald-200/80 bg-emerald-50/50 px-3.5 py-2.5 text-left transition-colors hover:bg-emerald-50 dark:border-emerald-900/50 dark:bg-emerald-950/20 dark:hover:bg-emerald-950/40"
                            >
                              <Quote className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-800 dark:text-emerald-300" />
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-medium text-emerald-950 dark:text-emerald-100">
                                  &ldquo;{item.supportingQuote}&rdquo;
                                </p>
                                <p className="mt-0.5 text-[11px] text-emerald-800 dark:text-emerald-300">
                                  From Original Client Request ({item.quoteVerification.matchType}{' '}
                                  match) · Click to highlight in original text
                                </p>
                              </div>
                            </button>
                          );
                        })()}

                        {/* Historical conflicting statements preserved when a contradiction was resolved */}
                        {item.historicalEvidence && item.historicalEvidence.length > 0 && (
                          <div className="mt-2.5 space-y-1.5 rounded-lg border border-slate-200/80 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-800/40">
                            <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                              Original conflicting statements preserved for traceability:
                            </p>
                            {item.historicalEvidence.map((ev, evIdx) => {
                              const clickable = ev.startOffset !== null && ev.endOffset !== null;
                              return (
                                <button
                                  key={`${item.id}-hist-${evIdx}`}
                                  type="button"
                                  disabled={!clickable}
                                  onClick={() =>
                                    handleQuoteClick(
                                      item.id,
                                      `${item.title} (Original conflict)`,
                                      ev.startOffset,
                                      ev.endOffset,
                                      'unclear'
                                    )
                                  }
                                  className="flex w-full items-start gap-1.5 rounded border border-slate-200 bg-white px-2.5 py-1.5 text-left text-[11px] text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-default dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                                >
                                  <Quote className="mt-0.5 h-3 w-3 shrink-0 text-slate-600 dark:text-slate-300" />
                                  <span>&ldquo;{ev.quote}&rdquo;</span>
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {/* Expandable verification details */}
                        <div className="mt-3">
                          <button
                            type="button"
                            onClick={() => toggleExpand(item.id)}
                            aria-expanded={isExpanded}
                            className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-[#0F172A] dark:text-slate-300 dark:hover:text-white"
                          >
                            {isExpanded ? (
                              <ChevronUp className="h-3.5 w-3.5" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5" />
                            )}
                            {isExpanded ? 'Hide verification details' : 'Show verification details'}
                          </button>

                          {isExpanded && (
                            <div className="mt-2 space-y-1 rounded-lg bg-[#F8FAFC] p-3 text-xs text-slate-700 dark:bg-[#0B1120] dark:text-slate-300">
                              <p>
                                <strong>Gate 4 Semantic Review:</strong> {item.semanticCheck.verdict}{' '}
                                — {item.semanticCheck.reason}
                              </p>
                              {item.stableId && (
                                <p className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
                                  Stable ID: {item.stableId}
                                </p>
                              )}
                              {item.reviewNote && (
                                <p className="mt-1 text-amber-800 dark:text-amber-300">
                                  Note: {item.reviewNote}
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}

          {/* TAB: UNCLEAR */}
          {activeTab === 'unclear' && (
            <div className="space-y-4">
              <div>
                <h3 className="text-base font-semibold text-[#0F172A] dark:text-white">
                  Unclear Requirements ({analysis.unclearRequirements.length})
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Mentioned in the request, but ambiguous, subjective, optional, conditional, or
                  downgraded by trust gates.
                </p>
              </div>

              {analysis.unclearRequirements.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
                  <p className="text-sm font-medium text-[#0F172A] dark:text-white">
                    No unclear requirements flagged.
                  </p>
                </div>
              ) : (
                <ul className="space-y-3">
                  {analysis.unclearRequirements.map((item) => {
                    const isExpanded = expandedIds[item.id] ?? true;
                    const verified = item.quoteVerification.matchType !== 'unverified';
                    return (
                      <li
                        key={item.id}
                        className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1 font-semibold text-amber-800 dark:text-amber-300">
                              <AlertTriangle className="h-3.5 w-3.5" />
                              Unclear
                            </span>
                            <span aria-hidden="true" className="text-slate-600 dark:text-slate-400">
                              ·
                            </span>
                            <span className="font-mono text-slate-600 dark:text-slate-300">
                              {item.id}
                            </span>
                            <span aria-hidden="true" className="text-slate-600 dark:text-slate-400">
                              ·
                            </span>
                            <span className="text-slate-600 dark:text-slate-300">
                              {item.category}
                            </span>
                            {item.downgradedFromConfirmed && (
                              <>
                                <span aria-hidden="true" className="text-slate-600 dark:text-slate-400">
                                  ·
                                </span>
                                <span className="font-medium text-amber-800 dark:text-amber-300">
                                  Downgraded by Trust Gate
                                </span>
                              </>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => onPromoteUnclearToConfirmed(item.id)}
                            disabled={!verified}
                            title={
                              verified
                                ? 'Confirm this requirement after human review and recalculate score'
                                : 'Cannot mark Confirmed without a verified quote in the original text'
                            }
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-[#0F172A] disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                          >
                            <ArrowRightLeft className="h-3 w-3" />
                            Mark Confirmed
                          </button>
                        </div>

                        <h4 className="mt-2 text-base font-semibold text-[#0F172A] dark:text-white">
                          {item.title}
                        </h4>

                        {(() => {
                          const effectiveSource =
                            item.evidenceSource ?? item.quoteVerification.source ?? 'original_request';
                          const effectiveQId =
                            item.evidenceQuestionId ?? item.quoteVerification.sourceQuestionId;
                          if (verified && effectiveSource === 'clarification_answer') {
                            return (
                              <button
                                type="button"
                                onClick={() =>
                                  handleClarificationQuoteClick(
                                    item.id,
                                    item.title,
                                    item.supportingQuote,
                                    effectiveQId,
                                    'unclear',
                                    item.evidenceAnswerId
                                  )
                                }
                                className="mt-3 flex w-full items-start gap-2 rounded-lg border border-teal-200/80 bg-teal-50/50 px-3.5 py-2.5 text-left transition-colors hover:bg-teal-50 dark:border-teal-900/50 dark:bg-teal-950/20 dark:hover:bg-teal-950/40"
                              >
                                <MessageSquareText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-800 dark:text-[#2DD4BF]" />
                                <div className="min-w-0 flex-1">
                                  <p className="text-xs font-medium text-teal-950 dark:text-teal-100">
                                    &ldquo;{item.supportingQuote}&rdquo;
                                  </p>
                                  <p className="mt-0.5 text-[11px] text-teal-800 dark:text-[#2DD4BF]">
                                    From Clarification Answer
                                    {effectiveQId ? ` (${effectiveQId})` : ''} · Needs further
                                    decision · Click to inspect clarification evidence
                                  </p>
                                </div>
                              </button>
                            );
                          }
                          if (verified) {
                            return (
                              <button
                                type="button"
                                onClick={() =>
                                  handleQuoteClick(
                                    item.id,
                                    item.title,
                                    item.quoteVerification.startOffset,
                                    item.quoteVerification.endOffset,
                                    'unclear'
                                  )
                                }
                                className="mt-3 flex w-full items-start gap-2 rounded-lg border border-amber-200/80 bg-amber-50/50 px-3.5 py-2.5 text-left transition-colors hover:bg-amber-50 dark:border-amber-900/50 dark:bg-amber-950/20 dark:hover:bg-amber-950/40"
                              >
                                <Quote className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-800 dark:text-amber-300" />
                                <div className="min-w-0 flex-1">
                                  <p className="text-xs font-medium text-amber-950 dark:text-amber-100">
                                    &ldquo;{item.supportingQuote}&rdquo;
                                  </p>
                                  <p className="mt-0.5 text-[11px] text-amber-800 dark:text-amber-300">
                                    From Original Client Request ({item.quoteVerification.matchType}) ·
                                    Click to highlight in original text
                                  </p>
                                </div>
                              </button>
                            );
                          }
                          return (
                            <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50/60 px-3.5 py-2.5 text-xs text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-200">
                              <p className="font-semibold">
                                Unsupported quote — requires human review
                              </p>
                              <p className="mt-0.5">
                                The cited phrase (&ldquo;{item.supportingQuote}&rdquo;) was not found
                                verbatim in the original request or clarification answers, so it is
                                not shown as verified evidence.
                              </p>
                            </div>
                          );
                        })()}

                        <div className="mt-3">
                          <button
                            type="button"
                            onClick={() => toggleExpand(item.id)}
                            aria-expanded={isExpanded}
                            className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-[#0F172A] dark:text-slate-300 dark:hover:text-white"
                          >
                            {isExpanded ? (
                              <ChevronUp className="h-3.5 w-3.5" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5" />
                            )}
                            {isExpanded ? 'Hide explanation' : 'Show explanation'}
                          </button>

                          {isExpanded && (
                            <div className="mt-2 space-y-2 rounded-lg bg-[#F8FAFC] p-3.5 text-xs leading-relaxed dark:bg-[#0B1120]">
                              <p className="text-slate-700 dark:text-slate-300">
                                <strong className="text-[#0F172A] dark:text-white">
                                  Why it is unclear:
                                </strong>{' '}
                                {item.explanation}
                              </p>
                              <p className="text-teal-800 dark:text-[#2DD4BF]">
                                <strong>Suggested question:</strong> {item.suggestedQuestion}
                              </p>
                            </div>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}

          {/* TAB: MISSING */}
          {activeTab === 'missing' && (
            <div className="space-y-4">
              <div>
                <h3 className="text-base font-semibold text-[#0F172A] dark:text-white">
                  Missing Information ({analysis.missingInformation.length})
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Project-relevant decisions not provided in the original request. No supporting
                  quotes are fabricated for missing details.
                </p>
              </div>

              {analysis.missingInformation.length === 0 ? (
                <div className="rounded-xl border border-dashed border-emerald-200 bg-white p-8 text-center dark:border-emerald-900/50 dark:bg-slate-900">
                  <p className="text-sm font-semibold text-emerald-800 dark:text-emerald-300">
                    No critical missing information was identified for this request.
                  </p>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                    Double-check any remaining unclear items and confirm final acceptance criteria
                    with the client.
                  </p>
                </div>
              ) : (
                <ul className="space-y-3">
                  {analysis.missingInformation.map((item) => {
                    const isExpanded = expandedIds[item.id] ?? true;
                    return (
                      <li
                        key={item.id}
                        className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
                      >
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="inline-flex items-center gap-1 font-semibold text-rose-800 dark:text-rose-300">
                            <XCircle className="h-3.5 w-3.5" />
                            Missing
                          </span>
                          <span aria-hidden="true" className="text-slate-600 dark:text-slate-400">
                            ·
                          </span>
                          <span className="font-mono text-slate-600 dark:text-slate-300">
                            {item.id}
                          </span>
                          <span aria-hidden="true" className="text-slate-600 dark:text-slate-400">
                            ·
                          </span>
                          <span className="font-medium text-slate-700 dark:text-slate-300">
                            {item.priority} Priority
                          </span>
                          <span aria-hidden="true" className="text-slate-600 dark:text-slate-400">
                            ·
                          </span>
                          <span className="text-slate-600 dark:text-slate-300">
                            {item.category}
                          </span>
                        </div>

                        <h4 className="mt-2 text-base font-semibold text-[#0F172A] dark:text-white">
                          {item.title}
                        </h4>
                        <p className="mt-1 text-xs font-medium text-slate-600 dark:text-slate-300">
                          Not specified in the original client request.
                        </p>

                        <div className="mt-3">
                          <button
                            type="button"
                            onClick={() => toggleExpand(item.id)}
                            aria-expanded={isExpanded}
                            className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-[#0F172A] dark:text-slate-300 dark:hover:text-white"
                          >
                            {isExpanded ? (
                              <ChevronUp className="h-3.5 w-3.5" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5" />
                            )}
                            {isExpanded ? 'Hide impact & question' : 'Show impact & question'}
                          </button>

                          {isExpanded && (
                            <div className="mt-2 space-y-2 rounded-lg bg-[#F8FAFC] p-3.5 text-xs leading-relaxed dark:bg-[#0B1120]">
                              <p className="text-slate-700 dark:text-slate-300">
                                <strong className="text-[#0F172A] dark:text-white">
                                  Why it matters:
                                </strong>{' '}
                                {item.whyItMatters}
                              </p>
                              <p className="text-teal-800 dark:text-[#2DD4BF]">
                                <strong>Suggested client question:</strong> {item.suggestedQuestion}
                              </p>
                            </div>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}

          {/* TAB: RISK ASSESSMENT (ROUND 3) */}
          {activeTab === 'risks' && (
            <RiskAssessmentTab
              risks={risks}
              riskAssessmentMode={analysis.riskAssessmentMode}
              onQuoteClick={handleQuoteClick}
              onClarificationQuoteClick={handleClarificationQuoteClick}
              onJumpToClarification={handleJumpToClarification}
            />
          )}

          {/* TAB: CLARIFICATION WORKSPACE (ROUND 3) */}
          {activeTab === 'clarification' && (
            <ClarificationWorkspaceTab
              analysis={analysis}
              originalAnalysis={originalAnalysis}
              viewingSnapshot={viewingSnapshot}
              onChangeViewingSnapshot={onChangeViewingSnapshot}
              answersMap={clarificationAnswers}
              clarificationHistory={clarificationHistory}
              comparison={comparison}
              focusedQuestionId={focusedQuestionId}
              isRegenerating={isRegenerating}
              regenerationError={regenerationError}
              hasManualBriefEdits={hasManualBriefEdits}
              onUpdateAnswer={onUpdateClarificationAnswer}
              onRegenerate={onRegenerateWithAnswers}
              onResetProject={onResetAnalysis}
            />
          )}

          {/* TAB: CLIENT QUESTIONS */}
          {activeTab === 'questions' && (
            <QuestionsTab
              projectTitle={analysis.projectTitle}
              questions={analysis.clientQuestions}
              onEditQuestion={onEditQuestion}
              onToast={onToast}
            />
          )}

          {/* TAB: DELIVERABLES */}
          {activeTab === 'deliverables' && (
            <DeliverablesTab
              projectTitle={analysis.projectTitle}
              deliverables={analysis.deliverables}
              onToggleChecked={onToggleDeliverable}
              onEditDeliverable={onEditDeliverable}
              onDeleteDeliverable={onDeleteDeliverable}
              onAddDeliverable={onAddDeliverable}
              onToast={onToast}
            />
          )}

          {/* TAB: FINAL BRIEF */}
          {activeTab === 'brief' && (
            <FinalBriefSection
              analysis={analysis}
              customBriefText={customBriefText}
              clarificationHistory={clarificationHistory}
              onUpdateBriefText={onUpdateBriefText}
              onRestoreOriginalDraft={onRestoreOriginalDraft}
              onResetAnalysis={onResetAnalysis}
              onToast={onToast}
            />
          )}
        </div>
      </div>
    </section>
  );
}
