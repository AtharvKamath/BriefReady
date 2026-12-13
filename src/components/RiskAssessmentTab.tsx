import { useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Info,
  MessageSquareText,
  Quote,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type {
  ProjectRiskItem,
  RiskCategory,
  RiskEvidenceItem,
  RiskSeverity,
} from '../shared/types';

interface RiskAssessmentTabProps {
  risks: ProjectRiskItem[];
  riskAssessmentMode?: 'gemini-live' | 'rule-based-limited';
  onQuoteClick: (
    itemId: string,
    label: string,
    startOffset: number | null,
    endOffset: number | null,
    tone: 'confirmed' | 'unclear'
  ) => void;
  onClarificationQuoteClick?: (
    itemId: string,
    label: string,
    quote: string,
    questionId: string | undefined,
    tone: 'confirmed' | 'unclear',
    answerId?: string,
    questionStableId?: string
  ) => void;
  onJumpToClarification: (riskId: string, questionText: string, riskStableId?: string) => void;
}

const ALL_CATEGORIES: RiskCategory[] = [
  'Contradictory Requirements',
  'Scope Creep Risks',
  'Budget & Scope Risks',
  'Timeline & Scope Risks',
  'Dependency Risks',
  'Privacy & Security Risks',
];

export function RiskAssessmentTab({
  risks,
  riskAssessmentMode,
  onQuoteClick,
  onClarificationQuoteClick,
  onJumpToClarification,
}: RiskAssessmentTabProps) {
  const [selectedSeverity, setSelectedSeverity] = useState<'All' | RiskSeverity>('All');
  const [selectedCategory, setSelectedCategory] = useState<'All' | RiskCategory>('All');

  const counts = useMemo(() => {
    let high = 0;
    let medium = 0;
    let low = 0;
    let resolved = 0;
    for (const r of risks) {
      if (r.status === 'Resolved') resolved++;
      if (r.severity === 'High') high++;
      else if (r.severity === 'Medium') medium++;
      else low++;
    }
    return { total: risks.length, high, medium, low, resolved, open: risks.length - resolved };
  }, [risks]);

  const presentCategories = useMemo(() => {
    const present = new Set(risks.map((r) => r.category));
    return ALL_CATEGORIES.filter((c) => present.has(c));
  }, [risks]);

  const filteredRisks = useMemo(() => {
    return risks.filter((r) => {
      if (selectedSeverity !== 'All' && r.severity !== selectedSeverity) return false;
      if (selectedCategory !== 'All' && r.category !== selectedCategory) return false;
      return true;
    });
  }, [risks, selectedSeverity, selectedCategory]);

  const severityStyles = (severity: RiskSeverity) => {
    if (severity === 'High') {
      return {
        text: 'text-rose-700 dark:text-rose-400',
        border: 'border-rose-200 dark:border-rose-900/60',
        bg: 'bg-rose-50/70 dark:bg-rose-950/30',
        Icon: AlertOctagon,
      };
    }
    if (severity === 'Medium') {
      return {
        text: 'text-amber-700 dark:text-amber-400',
        border: 'border-amber-200 dark:border-amber-900/60',
        bg: 'bg-amber-50/70 dark:bg-amber-950/30',
        Icon: AlertTriangle,
      };
    }
    return {
      text: 'text-slate-700 dark:text-slate-300',
      border: 'border-slate-200 dark:border-slate-700',
      bg: 'bg-slate-50 dark:bg-slate-800/50',
      Icon: Info,
    };
  };

  const renderEvidenceItem = (risk: ProjectRiskItem, ev: RiskEvidenceItem, idx: number) => {
    const isFromClarification = ev.source === 'clarification_answer';

    if (isFromClarification) {
      return (
        <button
          key={`${risk.id}-ev-${idx}`}
          type="button"
          onClick={() =>
            onClarificationQuoteClick?.(
              risk.id,
              risk.title,
              ev.quote,
              ev.sourceQuestionId,
              risk.status === 'Resolved' ? 'confirmed' : 'unclear',
              ev.answerId,
              ev.sourceQuestionStableId
            )
          }
          className="flex w-full items-start gap-2 rounded-lg border border-teal-200/80 bg-teal-50/50 px-3 py-2 text-left text-xs transition-colors hover:bg-teal-50 dark:border-teal-900/50 dark:bg-teal-950/20 dark:hover:bg-teal-950/40"
        >
          <MessageSquareText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0F766E] dark:text-[#14B8A6]" />
          <div className="min-w-0 flex-1">
            <p className="font-medium text-teal-950 dark:text-teal-100">&ldquo;{ev.quote}&rdquo;</p>
            <p className="mt-0.5 text-[11px] text-[#0F766E] dark:text-[#14B8A6]">
              From Clarification Answer{ev.sourceQuestionId ? ` (${ev.sourceQuestionId})` : ''} ·
              Verified verbatim · Click to inspect clarification evidence
            </p>
          </div>
        </button>
      );
    }

    const clickable = ev.startOffset !== null && ev.endOffset !== null;
    return (
      <button
        key={`${risk.id}-ev-${idx}`}
        type="button"
        disabled={!clickable}
        onClick={() =>
          onQuoteClick(risk.id, risk.title, ev.startOffset, ev.endOffset, 'unclear')
        }
        className="flex w-full items-start gap-2 rounded-lg border border-amber-200/80 bg-amber-50/50 px-3 py-2 text-left text-xs transition-colors hover:bg-amber-50 disabled:cursor-default disabled:opacity-80 dark:border-amber-900/50 dark:bg-amber-950/20 dark:hover:bg-amber-950/40"
      >
        <Quote className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-400" />
        <div className="min-w-0 flex-1">
          <p className="font-medium text-amber-950 dark:text-amber-100">&ldquo;{ev.quote}&rdquo;</p>
          <p className="mt-0.5 text-[11px] text-amber-700 dark:text-amber-400">
            From Original Client Request ({ev.matchType} match)
            {clickable ? ' · Click to highlight on left' : ''}
          </p>
        </div>
      </button>
    );
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h3 className="text-base font-semibold text-[#0F172A] dark:text-white">
            Scope-Risk &amp; Contradiction Assessment ({counts.total})
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Highlights contradictions, scope creep signals, tight budget/timeline risks, external
            dependencies, and unclear security boundaries backed by verified evidence. Kept separate
            from the Brief Readiness Score formula.
          </p>
        </div>
      </div>

      {/* Honest Fallback Disclosure when Gemini is unavailable */}
      {riskAssessmentMode === 'rule-based-limited' && (
        <div
          role="note"
          className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-100"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
          <p>
            <strong className="font-semibold">Limited Rule-Based Risk Assessment:</strong> Live
            Gemini AI was unavailable, so risks below were identified using deterministic pattern
            checks only. Retry with Gemini AI when available for deeper contextual risk analysis.
          </p>
        </div>
      )}

      {/* Severity Summary Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Risks</p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-[#0F172A] dark:text-white">
            {counts.total}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            {counts.open} open · {counts.resolved} resolved
          </p>
        </div>
        <button
          type="button"
          onClick={() => setSelectedSeverity((p) => (p === 'High' ? 'All' : 'High'))}
          className={`rounded-xl border p-3.5 text-left transition-colors ${
            selectedSeverity === 'High'
              ? 'border-rose-400 bg-rose-50/70 dark:border-rose-700 dark:bg-rose-950/30'
              : 'border-slate-200 bg-white hover:border-rose-300 dark:border-slate-800 dark:bg-slate-900'
          }`}
        >
          <p className="flex items-center gap-1 text-xs font-medium text-rose-700 dark:text-rose-400">
            <AlertOctagon className="h-3.5 w-3.5" />
            High Severity
          </p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-[#0F172A] dark:text-white">
            {counts.high}
          </p>
        </button>
        <button
          type="button"
          onClick={() => setSelectedSeverity((p) => (p === 'Medium' ? 'All' : 'Medium'))}
          className={`rounded-xl border p-3.5 text-left transition-colors ${
            selectedSeverity === 'Medium'
              ? 'border-amber-400 bg-amber-50/70 dark:border-amber-700 dark:bg-amber-950/30'
              : 'border-slate-200 bg-white hover:border-amber-300 dark:border-slate-800 dark:bg-slate-900'
          }`}
        >
          <p className="flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-400">
            <AlertTriangle className="h-3.5 w-3.5" />
            Medium Severity
          </p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-[#0F172A] dark:text-white">
            {counts.medium}
          </p>
        </button>
        <button
          type="button"
          onClick={() => setSelectedSeverity((p) => (p === 'Low' ? 'All' : 'Low'))}
          className={`rounded-xl border p-3.5 text-left transition-colors ${
            selectedSeverity === 'Low'
              ? 'border-slate-400 bg-slate-100 dark:border-slate-600 dark:bg-slate-800'
              : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900'
          }`}
        >
          <p className="flex items-center gap-1 text-xs font-medium text-slate-600 dark:text-slate-300">
            <Info className="h-3.5 w-3.5" />
            Low Severity
          </p>
          <p className="mt-1 font-mono text-xl font-bold tabular-nums text-[#0F172A] dark:text-white">
            {counts.low}
          </p>
        </button>
      </div>

      {/* Category Filter Row */}
      {presentCategories.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-medium text-slate-500 dark:text-slate-400">Filter category:</span>
          <button
            type="button"
            onClick={() => setSelectedCategory('All')}
            className={`min-h-[34px] rounded-md border px-2.5 py-1 font-medium transition-colors ${
              selectedCategory === 'All'
                ? 'border-[#0F766E] bg-[#0F766E] text-white dark:border-[#14B8A6] dark:bg-[#14B8A6] dark:text-[#0F172A]'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
            }`}
          >
            All ({risks.length})
          </button>
          {presentCategories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`min-h-[34px] rounded-md border px-2.5 py-1 font-medium transition-colors ${
                selectedCategory === cat
                  ? 'border-[#0F766E] bg-[#0F766E] text-white dark:border-[#14B8A6] dark:bg-[#14B8A6] dark:text-[#0F172A]'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      )}

      {/* Empty State or Risk Cards */}
      {risks.length === 0 ? (
        <div className="rounded-xl border border-dashed border-emerald-200 bg-white p-8 text-center dark:border-emerald-900/50 dark:bg-slate-900">
          <ShieldCheck className="mx-auto h-7 w-7 text-emerald-600 dark:text-emerald-400" />
          <p className="mt-2 text-sm font-semibold text-[#0F172A] dark:text-white">
            No significant risks identified in the provided information.
          </p>
          <p className="mx-auto mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
            BriefReady only flags risks supported by verified evidence from the request or
            clarification answers. Always review final scope, timeline, and budget with the client.
          </p>
        </div>
      ) : filteredRisks.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-white p-6 text-center dark:border-slate-800 dark:bg-slate-900">
          <p className="text-sm font-medium text-[#0F172A] dark:text-white">
            No risks match the active filter.
          </p>
          <button
            type="button"
            onClick={() => {
              setSelectedSeverity('All');
              setSelectedCategory('All');
            }}
            className="mt-2 text-xs font-semibold text-[#0F766E] underline dark:text-[#14B8A6]"
          >
            Reset risk filters
          </button>
        </div>
      ) : (
        <ul className="space-y-4">
          {filteredRisks.map((risk) => {
            const sev = severityStyles(risk.severity);
            const SevIcon = sev.Icon;
            const isResolved = risk.status === 'Resolved';

            return (
              <li
                key={risk.id}
                className={`rounded-xl border bg-white p-5 dark:bg-slate-900 ${
                  isResolved
                    ? 'border-emerald-200/80 dark:border-emerald-900/50'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                {/* Top Metadata Line */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`inline-flex items-center gap-1 font-semibold ${sev.text}`}>
                      <SevIcon className="h-3.5 w-3.5" />
                      {risk.severity} Severity
                    </span>
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                      ·
                    </span>
                    <span className="font-mono text-slate-500 dark:text-slate-400">{risk.id}</span>
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                      ·
                    </span>
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      {risk.category}
                    </span>
                  </div>

                  <span
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                      isResolved
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400'
                        : risk.dependencyState === 'decision_resolved_dependency_pending'
                          ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                          : risk.status === 'Open'
                            ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400'
                            : 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                    }`}
                  >
                    {isResolved ? (
                      <CheckCircle2 className="h-3 w-3" />
                    ) : (
                      <ShieldAlert className="h-3 w-3" />
                    )}
                    {risk.dependencyState === 'decision_resolved_dependency_pending'
                      ? /merchant|onboard|approv|verif/i.test(risk.outstandingDependencyNote ?? risk.explanation)
                        ? 'Status: Open · Account Pending'
                        : /platform|gateway|partially/i.test(risk.outstandingDependencyNote ?? risk.resolutionNote ?? '')
                          ? 'Status: Open · Partially Resolved'
                          : 'Status: Open · Schedule Confirmed'
                      : `Status: ${risk.status}`}
                  </span>
                </div>

                {/* Title & Related Requirements */}
                <h4 className="mt-2 text-base font-semibold text-[#0F172A] dark:text-white">
                  {risk.title}
                </h4>

                {(risk.relatedRequirements.length > 0 ||
                  (risk.relatedRequirementIds && risk.relatedRequirementIds.length > 0)) && (
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    <strong className="font-medium text-slate-700 dark:text-slate-300">
                      Related requirements:
                    </strong>{' '}
                    {risk.relatedRequirementIds && risk.relatedRequirementIds.length > 0 && (
                      <span className="mr-1.5 font-mono font-semibold text-[#0F766E] dark:text-[#14B8A6]">
                        [{risk.relatedRequirementIds.join(', ')}]
                      </span>
                    )}
                    {risk.relatedRequirements.join(', ')}
                  </p>
                )}

                {/* Verified Supporting Evidence (Paired for contradictions) */}
                {risk.supportingEvidence.length > 0 && (
                  <div className="mt-3 space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      {risk.category === 'Contradictory Requirements'
                        ? 'Conflicting Evidence Quotes'
                        : 'Verified Supporting Evidence'}
                    </p>
                    {risk.supportingEvidence.map((ev, idx) => renderEvidenceItem(risk, ev, idx))}
                  </div>
                )}

                {/* Resolution Note (when resolved by clarification) */}
                {isResolved && risk.resolutionNote && (
                  <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-200">
                    <strong className="font-semibold">Resolution recorded:</strong>{' '}
                    {risk.resolutionNote}
                  </div>
                )}

                {/* Schedule / Partial Decision Confirmed · Implementation Dependency Pending Callout */}
                {!isResolved &&
                  risk.dependencyState === 'decision_resolved_dependency_pending' &&
                  (risk.resolutionNote || risk.outstandingDependencyNote) && (
                    <div className="mt-3 space-y-1.5 rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-100">
                      {risk.resolutionNote && (
                        <p>
                          <strong className="font-semibold">
                            {/merchant|onboard|approv|verif/i.test(risk.outstandingDependencyNote ?? risk.explanation)
                              ? 'Confirmed provider decision:'
                              : /platform|gateway|partially/i.test(risk.outstandingDependencyNote ?? risk.resolutionNote ?? '')
                                ? 'Confirmed partial decision:'
                                : 'Confirmed schedule decision:'}
                          </strong>{' '}
                          {risk.resolutionNote}
                        </p>
                      )}
                      {risk.outstandingDependencyNote && (
                        <p>
                          <strong className="font-semibold">
                            Outstanding implementation dependency:
                          </strong>{' '}
                          {risk.outstandingDependencyNote}
                        </p>
                      )}
                    </div>
                  )}

                {/* Structured Analysis Details */}
                <div className="mt-3 grid gap-2.5 rounded-lg bg-[#F8FAFC] p-3.5 text-xs leading-relaxed dark:bg-[#0B1120]">
                  <p className="text-slate-700 dark:text-slate-300">
                    <strong className="text-[#0F172A] dark:text-white">
                      {risk.originalExplanation ? 'Current status & explanation:' : 'Explanation:'}
                    </strong>{' '}
                    {risk.explanation}
                  </p>
                  {risk.originalExplanation && risk.originalExplanation !== risk.explanation && (
                    <p className="text-slate-500 dark:text-slate-400">
                      <strong className="font-medium text-slate-600 dark:text-slate-300">
                        Original risk context:
                      </strong>{' '}
                      {risk.originalExplanation}
                    </p>
                  )}
                  <p className="text-slate-700 dark:text-slate-300">
                    <strong className="text-[#0F172A] dark:text-white">Potential impact:</strong>{' '}
                    {risk.potentialImpact}
                  </p>
                  <p className="text-slate-700 dark:text-slate-300">
                    <strong className="text-[#0F172A] dark:text-white">
                      Recommended resolution:
                    </strong>{' '}
                    {risk.recommendedResolution}
                  </p>
                </div>

                {/* Targeted Clarification Question + Action */}
                <div className="mt-3 flex flex-col gap-2.5 border-t border-slate-100 pt-3 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-xs text-[#0F766E] dark:text-[#14B8A6]">
                    <strong className="font-semibold">Targeted clarification question:</strong>{' '}
                    {risk.clarificationQuestion}
                  </p>
                  {!isResolved && risk.dependencyState !== 'decision_resolved_dependency_pending' && (
                    <button
                      type="button"
                      onClick={() =>
                        onJumpToClarification(risk.id, risk.clarificationQuestion, risk.stableId)
                      }
                      className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg border border-[#0F766E]/30 bg-white px-3 py-1.5 text-xs font-semibold text-[#0F766E] transition-colors hover:bg-teal-50 dark:border-[#14B8A6]/40 dark:bg-slate-900 dark:text-[#14B8A6] dark:hover:bg-teal-950/30"
                    >
                      Answer in Clarification Workspace
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
