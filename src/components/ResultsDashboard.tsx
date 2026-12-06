import { useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  HelpCircle,
  Info,
  Quote,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type {
  BriefAnalysis,
  DeliverableStatus,
} from '../shared/types';
import { ReadinessDonut } from './ReadinessDonut';
import { OriginalRequestPanel, type ActiveHighlight } from './OriginalRequestPanel';
import { QuestionsTab } from './QuestionsTab';
import { DeliverablesTab } from './DeliverablesTab';
import { FinalBriefSection } from './FinalBriefSection';

export type ResultTabId =
  | 'overview'
  | 'confirmed'
  | 'unclear'
  | 'missing'
  | 'questions'
  | 'deliverables'
  | 'brief';

interface ResultsDashboardProps {
  analysis: BriefAnalysis;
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
    if (startOffset === null || endOffset === null) {
      onToast('info', 'This quote could not be matched verbatim in the original request.');
      return;
    }
    setActiveHighlight({ itemId, label, startOffset, endOffset, tone });
  };

  const { readinessScore, trustGateSummary } = analysis;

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
    { id: 'questions', label: 'Client Questions', count: analysis.clientQuestions.length },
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
            Your request is processed to generate this draft. BriefReady does not send messages to clients or store analyses on its server. You remain the decision-maker.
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
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Items</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#0F172A] dark:text-white">
            {readinessScore.totalCount}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setActiveTab('confirmed')}
          className="rounded-xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-emerald-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-emerald-800"
        >
          <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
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
          <p className="flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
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
          <p className="flex items-center gap-1.5 text-xs font-medium text-rose-700 dark:text-rose-400">
            <XCircle className="h-3.5 w-3.5" />
            Missing
          </p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#0F172A] dark:text-white">
            {readinessScore.missingCount}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('questions')}
          className="rounded-xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-teal-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-teal-800"
        >
          <p className="flex items-center gap-1.5 text-xs font-medium text-[#0F766E] dark:text-[#14B8A6]">
            <HelpCircle className="h-3.5 w-3.5" />
            Questions
          </p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#0F172A] dark:text-white">
            {analysis.clientQuestions.length}
          </p>
        </button>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-1">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Readiness</p>
            <button
              type="button"
              onClick={() => setShowFormula((p) => !p)}
              aria-expanded={showFormula}
              aria-label="Toggle readiness score formula explanation"
              title="How readiness score is calculated"
              className="rounded text-slate-400 hover:text-[#0F766E] dark:hover:text-[#14B8A6]"
            >
              <Info className="h-3.5 w-3.5" />
            </button>
          </div>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#0F766E] dark:text-[#14B8A6]">
            {readinessScore.score}%
          </p>
        </div>
      </div>

      {/* Expandable Readiness Score Formula Disclosure */}
      {showFormula && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
          <p className="font-semibold text-[#0F172A] dark:text-white">
            Deterministic Brief Readiness Score Formula
          </p>
          <p className="mt-1 font-mono text-[#0F766E] dark:text-[#14B8A6]">
            Readiness Score = {readinessScore.formulaText}
          </p>
          <p className="mt-1 font-mono tabular-nums">
            Current calculation: (({readinessScore.confirmedCount} + 0.5 ×{' '}
            {readinessScore.unclearCount}) / {readinessScore.totalCount}) × 100 ={' '}
            {readinessScore.score}% ({readinessScore.statusLabel})
          </p>
          <p className="mt-1.5 text-slate-500 dark:text-slate-400">{readinessScore.disclaimer}</p>
        </div>
      )}

      {/* Main 2-Column Desktop Workspace (Left: Original Request, Right: Tabbed Results) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        <div className="min-w-0 lg:col-span-4">
          <OriginalRequestPanel
            originalRequest={analysis.originalRequest}
            activeHighlight={activeHighlight}
            onClearHighlight={() => setActiveHighlight(null)}
          />
        </div>

        <div className="min-w-0 space-y-5 lg:col-span-8">
          {/* Tab bar */}
          <div
            role="tablist"
            aria-label="Analysis views"
            className="flex max-w-full gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1.5 dark:border-slate-800 dark:bg-slate-900"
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
                  className={`inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-[#0F766E] text-white dark:bg-[#14B8A6] dark:text-[#0F172A]'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-[#0F172A] dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                  }`}
                >
                  <span>{tab.label}</span>
                  {typeof tab.count === 'number' && (
                    <span
                      className={`font-mono text-[11px] tabular-nums ${
                        active ? 'opacity-90' : 'text-slate-400 dark:text-slate-500'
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
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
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
                    <span className="font-mono font-semibold tabular-nums text-[#0F766E] dark:text-[#14B8A6]">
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
                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                    Formula: <span className="font-mono">{readinessScore.formulaText}</span>.
                    Planning indicator only — not a guarantee of scope completeness or AI accuracy.
                  </p>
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
                    <ShieldCheck className="h-4 w-4 text-[#0F766E] dark:text-[#14B8A6]" />
                    <h3 className="text-sm font-semibold text-[#0F172A] dark:text-white">
                      Four Trust Gates Summary
                    </h3>
                  </div>

                  <dl className="mt-4 divide-y divide-slate-100 text-xs dark:divide-slate-800">
                    <div className="flex items-start justify-between gap-4 py-2.5">
                      <dt className="text-slate-600 dark:text-slate-400">
                        Gate 1 · Zod Schema Validation
                      </dt>
                      <dd className="shrink-0 text-right font-semibold text-emerald-700 dark:text-emerald-400">
                        {trustGateSummary.gate1SchemaValid ? 'Passed' : 'Failed'}
                      </dd>
                    </div>
                    <div className="flex items-start justify-between gap-4 py-2.5">
                      <dt className="text-slate-600 dark:text-slate-400">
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
                      <dt className="text-slate-600 dark:text-slate-400">
                        Gate 3 · Ambiguity &amp; Cue Rules
                      </dt>
                      <dd className="text-right font-mono tabular-nums text-[#0F172A] dark:text-slate-200">
                        {trustGateSummary.gate3DowngradedCount} downgraded ·{' '}
                        {trustGateSummary.gate3ExclusionsDetected} exclusions
                      </dd>
                    </div>
                    <div className="flex items-start justify-between gap-4 py-2.5">
                      <dt className="text-slate-600 dark:text-slate-400">
                        Gate 4 · Semantic Consistency Review
                      </dt>
                      <dd className="text-right font-mono tabular-nums text-[#0F172A] dark:text-slate-200">
                        {trustGateSummary.gate4Ran
                          ? `${trustGateSummary.gate4PassedCount} supported · ${trustGateSummary.gate4DowngradedCount} downgraded`
                          : 'Manual review required'}
                      </dd>
                    </div>
                    <div className="flex items-start justify-between gap-4 py-2.5">
                      <dt className="text-slate-600 dark:text-slate-400">Analysis Engine</dt>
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
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Explicitly stated in the original message and backed by server-verified quotes.
                  Click a quote to locate it in the original request.
                </p>
              </div>

              {analysis.confirmedRequirements.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
                  <p className="text-sm font-medium text-[#0F172A] dark:text-white">
                    No unambiguously confirmed requirements were found.
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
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
                            <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              {item.isExclusion
                                ? item.constraintKind === 'constraint'
                                  ? 'Confirmed · Constraint'
                                  : 'Confirmed · Excluded'
                                : 'Confirmed'}
                            </span>
                            <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                              ·
                            </span>
                            <span className="font-mono text-slate-500 dark:text-slate-400">
                              {item.id}
                            </span>
                            <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                              ·
                            </span>
                            <span className="text-slate-500 dark:text-slate-400">
                              {item.category}
                            </span>
                            {item.needsHumanReview && (
                              <>
                                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                                  ·
                                </span>
                                <span className="font-medium text-amber-700 dark:text-amber-400">
                                  Needs human review
                                </span>
                              </>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => onMoveConfirmedToUnclear(item.id)}
                            title="Reclassify this requirement as Unclear and recalculate readiness score"
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-[#0F172A] dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                          >
                            <ArrowRightLeft className="h-3 w-3" />
                            Mark Unclear
                          </button>
                        </div>

                        <h4 className="mt-2 text-base font-semibold text-[#0F172A] dark:text-white">
                          {item.title}
                        </h4>
                        <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                          {item.description}
                        </p>

                        {/* Clickable verified evidence quote */}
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
                          <Quote className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-medium text-emerald-950 dark:text-emerald-100">
                              &ldquo;{item.supportingQuote}&rdquo;
                            </p>
                            <p className="mt-0.5 text-[11px] text-emerald-700 dark:text-emerald-400">
                              Evidence verified ({item.quoteVerification.matchType} match) · Click to
                              highlight in original text
                            </p>
                          </div>
                        </button>

                        {/* Expandable verification details */}
                        <div className="mt-3">
                          <button
                            type="button"
                            onClick={() => toggleExpand(item.id)}
                            aria-expanded={isExpanded}
                            className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-[#0F172A] dark:text-slate-400 dark:hover:text-white"
                          >
                            {isExpanded ? (
                              <ChevronUp className="h-3.5 w-3.5" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5" />
                            )}
                            {isExpanded ? 'Hide verification details' : 'Show verification details'}
                          </button>

                          {isExpanded && (
                            <div className="mt-2 rounded-lg bg-[#F8FAFC] p-3 text-xs text-slate-600 dark:bg-[#0B1120] dark:text-slate-300">
                              <p>
                                <strong>Gate 4 Semantic Review:</strong> {item.semanticCheck.verdict}{' '}
                                — {item.semanticCheck.reason}
                              </p>
                              {item.reviewNote && (
                                <p className="mt-1 text-amber-700 dark:text-amber-400">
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
                <p className="text-xs text-slate-500 dark:text-slate-400">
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
                            <span className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-400">
                              <AlertTriangle className="h-3.5 w-3.5" />
                              Unclear
                            </span>
                            <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                              ·
                            </span>
                            <span className="font-mono text-slate-500 dark:text-slate-400">
                              {item.id}
                            </span>
                            <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                              ·
                            </span>
                            <span className="text-slate-500 dark:text-slate-400">
                              {item.category}
                            </span>
                            {item.downgradedFromConfirmed && (
                              <>
                                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                                  ·
                                </span>
                                <span className="font-medium text-amber-700 dark:text-amber-400">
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
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-[#0F172A] disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                          >
                            <ArrowRightLeft className="h-3 w-3" />
                            Mark Confirmed
                          </button>
                        </div>

                        <h4 className="mt-2 text-base font-semibold text-[#0F172A] dark:text-white">
                          {item.title}
                        </h4>

                        {verified ? (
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
                            <Quote className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-400" />
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-medium text-amber-950 dark:text-amber-100">
                                &ldquo;{item.supportingQuote}&rdquo;
                              </p>
                              <p className="mt-0.5 text-[11px] text-amber-700 dark:text-amber-400">
                                Verified quote ({item.quoteVerification.matchType}) · Click to
                                highlight in original text
                              </p>
                            </div>
                          </button>
                        ) : (
                          <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50/60 px-3.5 py-2.5 text-xs text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-200">
                            <p className="font-semibold">
                              Unsupported quote — requires human review
                            </p>
                            <p className="mt-0.5">
                              The cited phrase (&ldquo;{item.supportingQuote}&rdquo;) was not found
                              verbatim in the original request, so it is not shown as verified
                              evidence.
                            </p>
                          </div>
                        )}

                        <div className="mt-3">
                          <button
                            type="button"
                            onClick={() => toggleExpand(item.id)}
                            aria-expanded={isExpanded}
                            className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-[#0F172A] dark:text-slate-400 dark:hover:text-white"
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
                              <p className="text-[#0F766E] dark:text-[#14B8A6]">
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
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Project-relevant decisions not provided in the original request. No supporting
                  quotes are fabricated for missing details.
                </p>
              </div>

              {analysis.missingInformation.length === 0 ? (
                <div className="rounded-xl border border-dashed border-emerald-200 bg-white p-8 text-center dark:border-emerald-900/50 dark:bg-slate-900">
                  <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">
                    No critical missing information was identified for this request.
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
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
                          <span className="inline-flex items-center gap-1 font-semibold text-rose-700 dark:text-rose-400">
                            <XCircle className="h-3.5 w-3.5" />
                            Missing
                          </span>
                          <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                            ·
                          </span>
                          <span className="font-mono text-slate-500 dark:text-slate-400">
                            {item.id}
                          </span>
                          <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                            ·
                          </span>
                          <span className="font-medium text-slate-700 dark:text-slate-300">
                            {item.priority} Priority
                          </span>
                          <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                            ·
                          </span>
                          <span className="text-slate-500 dark:text-slate-400">
                            {item.category}
                          </span>
                        </div>

                        <h4 className="mt-2 text-base font-semibold text-[#0F172A] dark:text-white">
                          {item.title}
                        </h4>
                        <p className="mt-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                          Not specified in the original client request.
                        </p>

                        <div className="mt-3">
                          <button
                            type="button"
                            onClick={() => toggleExpand(item.id)}
                            aria-expanded={isExpanded}
                            className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-[#0F172A] dark:text-slate-400 dark:hover:text-white"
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
                              <p className="text-[#0F766E] dark:text-[#14B8A6]">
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
