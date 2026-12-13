import { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Edit3,
  Eye,
  FileText,
  Loader2,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type { BriefAnalysis, ClarificationRoundSnapshot } from '../shared/types';
import {
  formatBriefToMarkdown,
  formatDeliverablesToText,
  formatQuestionsToText,
} from '../shared/verification';
import { copyToClipboard } from '../utils/clipboard';
import { downloadProjectBriefPdf } from '../utils/pdfExport';

interface FinalBriefSectionProps {
  analysis: BriefAnalysis;
  customBriefText: string | null;
  clarificationHistory?: ClarificationRoundSnapshot[];
  onUpdateBriefText: (text: string | null) => void;
  onRestoreOriginalDraft: () => void;
  onResetAnalysis: () => void;
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function FinalBriefSection({
  analysis,
  customBriefText,
  clarificationHistory = [],
  onUpdateBriefText,
  onRestoreOriginalDraft,
  onResetAnalysis,
  onToast,
}: FinalBriefSectionProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const generatedMarkdown = formatBriefToMarkdown(analysis);
  const effectiveBriefText = customBriefText ?? generatedMarkdown;
  const hasCustomTextEdits = customBriefText !== null && customBriefText !== generatedMarkdown;

  const handleDownloadPdf = () => {
    if (isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      const result = downloadProjectBriefPdf({
        analysis,
        customBriefText,
        clarificationHistory,
      });
      if (result.ok) {
        onToast('success', `Downloaded ${result.filename}`);
      } else {
        onToast('error', result.error);
      }
    } finally {
      setTimeout(() => setIsExportingPdf(false), 300);
    }
  };

  const handleCopy = async (key: string, text: string, label: string) => {
    const result = await copyToClipboard(text);
    if (result.ok) {
      setCopiedKey(key);
      onToast('success', `${label} copied to clipboard.`);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    } else {
      onToast('error', result.message);
    }
  };

  const handleCopyOverviewSection = () => {
    const text = [
      `# ${analysis.projectTitle}`,
      '',
      '## Project Overview',
      analysis.projectOverview,
      '',
      '## Project Objectives',
      ...analysis.objectives.map((o) => `- ${o}`),
      '',
      '## Known Constraints',
      ...analysis.constraints.map((c) => `- ${c}`),
      '',
      '## Pending Decisions',
      ...analysis.pendingDecisions.map((p) => `- ${p}`),
    ].join('\n');
    void handleCopy('overview', text, 'Overview & decisions section');
  };

  const handleToggleEdit = () => {
    if (!isEditing && customBriefText === null) {
      onUpdateBriefText(generatedMarkdown);
    }
    setIsEditing((prev) => !prev);
  };

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-base font-semibold text-[#0F172A] dark:text-white">
            Generated Project Brief
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            {hasCustomTextEdits
              ? 'Edited manually — Copy and PDF export include your latest edited brief.'
              : 'Structured project brief generated from verified requirements, risks & deliverables.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleToggleEdit}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
          >
            {isEditing ? (
              <>
                <Eye className="h-3.5 w-3.5" />
                Preview Structured View
              </>
            ) : (
              <>
                <Edit3 className="h-3.5 w-3.5" />
                Edit Brief
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => handleCopy('full', effectiveBriefText, 'Complete project brief')}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#0F766E]/30 bg-white px-3.5 py-2 text-xs font-semibold text-teal-800 transition-colors hover:bg-teal-50 dark:border-[#14B8A6]/40 dark:bg-slate-800 dark:text-[#2DD4BF] dark:hover:bg-teal-950/30"
          >
            {copiedKey === 'full' ? (
              <Check className="h-3.5 w-3.5" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            Copy Complete Brief
          </button>

          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={isExportingPdf}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#0F766E] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#0D6660] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-600 dark:bg-[#14B8A6] dark:text-[#0F172A] dark:hover:bg-[#2DD4BF] dark:disabled:bg-slate-800 dark:disabled:text-slate-300"
          >
            {isExportingPdf ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            Download Project Brief PDF
          </button>
        </div>
      </div>

      {/* Compact PDF Export Summary Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-[#F8FAFC] px-3.5 py-2.5 text-xs text-slate-700 dark:border-slate-800 dark:bg-[#0B1120] dark:text-slate-300">
        <span className="inline-flex items-center gap-1.5">
          <FileText className="h-3.5 w-3.5 text-teal-800 dark:text-[#2DD4BF]" />
          <span>
            <strong className="font-semibold text-[#0F172A] dark:text-slate-100">
              A4 Portrait PDF Export:
            </strong>{' '}
            Includes BriefReady header, original request, verified evidence, exclusions,{' '}
            {analysis.risks?.length ?? 0} risk assessment item
            {(analysis.risks?.length ?? 0) === 1 ? '' : 's'}, deliverables, client questions,
            readiness score{hasCustomTextEdits ? ', and your latest manually edited brief' : ''}.
          </span>
        </span>
      </div>

      {/* Quick section copy & restore controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-slate-600 dark:text-slate-300">Copy section:</span>
          <button
            type="button"
            onClick={handleCopyOverviewSection}
            className="inline-flex min-h-[36px] items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Copy className="h-3 w-3" />
            Overview &amp; Scope
          </button>
          <button
            type="button"
            onClick={() =>
              handleCopy(
                'questions',
                formatQuestionsToText(analysis.clientQuestions, analysis.projectTitle),
                'Client questions'
              )
            }
            className="inline-flex min-h-[36px] items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Copy className="h-3 w-3" />
            Client Questions
          </button>
          <button
            type="button"
            onClick={() =>
              handleCopy(
                'deliverables',
                formatDeliverablesToText(analysis.deliverables, analysis.projectTitle),
                'Deliverables checklist'
              )
            }
            className="inline-flex min-h-[36px] items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Copy className="h-3 w-3" />
            Deliverables
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(hasCustomTextEdits || analysis.reviewStatus === 'user-reviewed') && (
            <button
              type="button"
              onClick={() => {
                onRestoreOriginalDraft();
                setIsEditing(false);
              }}
              className="inline-flex min-h-[36px] items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <RotateCcw className="h-3 w-3" />
              Restore Original AI Draft
            </button>
          )}

          <button
            type="button"
            onClick={() => setConfirmResetOpen(true)}
            className="inline-flex min-h-[36px] items-center gap-1 rounded-md border border-rose-200 bg-white px-2.5 py-1 font-medium text-rose-800 hover:bg-rose-50 dark:border-rose-900/60 dark:bg-slate-900 dark:text-rose-300 dark:hover:bg-rose-950/40"
          >
            <Trash2 className="h-3 w-3" />
            Reset Analysis
          </button>
        </div>
      </div>

      {/* Inline accessible confirmation banner for Reset Analysis */}
      {confirmResetOpen && (
        <div
          role="alertdialog"
          aria-labelledby="reset-confirm-heading"
          className="flex flex-col gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 dark:border-rose-900 dark:bg-rose-950/40 sm:flex-row sm:items-center sm:justify-between"
        >
          <div>
            <p
              id="reset-confirm-heading"
              className="text-sm font-semibold text-rose-900 dark:text-rose-200"
            >
              Clear current analysis and edited brief?
            </p>
            <p className="text-xs text-rose-700 dark:text-rose-300">
              Your current results and manual edits will be cleared so you can start a fresh analysis.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmResetOpen(false)}
              className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmResetOpen(false);
                onResetAnalysis();
              }}
              className="min-h-[38px] rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
            >
              Confirm Reset
            </button>
          </div>
        </div>
      )}

      {/* Editor or Structured Preview */}
      {isEditing ? (
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <label
            htmlFor="editable-project-brief"
            className="mb-2 block text-xs font-semibold text-slate-700 dark:text-slate-300"
          >
            Editable Project Brief (Plain Text / Markdown)
          </label>
          <textarea
            id="editable-project-brief"
            value={effectiveBriefText}
            onChange={(e) => onUpdateBriefText(e.target.value)}
            rows={26}
            className="w-full rounded-lg border border-slate-300 bg-[#F8FAFC] p-4 font-mono text-xs leading-relaxed text-[#0F172A] focus:border-[#0F766E] focus:outline-none dark:border-slate-700 dark:bg-[#0B1120] dark:text-slate-100 dark:focus:border-[#14B8A6]"
          />
          <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
            Edits are saved locally in your browser for session recovery and are immediately
            included in both Copy Complete Brief and Download Project Brief PDF.
          </p>
        </div>
      ) : hasCustomTextEdits ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
            <span className="text-xs font-semibold text-teal-800 dark:text-[#2DD4BF]">
              User-Edited Brief Content
            </span>
            <button
              type="button"
              onClick={() => setIsEditing(true)}
              className="text-xs font-medium text-slate-600 underline hover:text-[#0F172A] dark:text-slate-300 dark:hover:text-white"
            >
              Continue editing
            </button>
          </div>
          <pre className="whitespace-pre-wrap break-words font-sans text-sm leading-relaxed text-slate-800 dark:text-slate-200">
            {effectiveBriefText}
          </pre>
        </div>
      ) : (
        <article className="space-y-6 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          {/* 1. Title & Status */}
          <header className="border-b border-slate-100 pb-4 dark:border-slate-800">
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
              {analysis.reviewStatus === 'user-reviewed'
                ? 'User-Reviewed Project Brief'
                : 'AI-Generated Draft Project Brief · Verify with Client'}
            </p>
            <h4 className="mt-1 text-xl font-bold text-[#0F172A] dark:text-white">
              {analysis.projectTitle}
            </h4>
          </header>

          {/* 2. Overview */}
          <section className="space-y-1.5">
            <h5 className="text-sm font-semibold text-[#0F172A] dark:text-white">
              1. Project Overview
            </h5>
            <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
              {analysis.projectOverview}
            </p>
          </section>

          {/* 3. Original Request */}
          <section className="space-y-1.5">
            <h5 className="text-sm font-semibold text-[#0F172A] dark:text-white">
              2. Original Client Request
            </h5>
            <p className="whitespace-pre-wrap rounded-lg bg-[#F8FAFC] p-3.5 text-sm leading-relaxed text-slate-700 dark:bg-[#0B1120] dark:text-slate-300">
              {analysis.originalRequest}
            </p>
          </section>

          {/* 4. Objectives */}
          <section className="space-y-1.5">
            <h5 className="text-sm font-semibold text-[#0F172A] dark:text-white">
              3. Project Objectives
            </h5>
            <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700 dark:text-slate-300">
              {analysis.objectives.map((obj, idx) => (
                <li key={idx}>{obj}</li>
              ))}
            </ul>
          </section>

          {/* 5. Confirmed Requirements */}
          <section className="space-y-2">
            <h5 className="text-sm font-semibold text-emerald-800 dark:text-emerald-300">
              4. Confirmed Requirements ({analysis.confirmedRequirements.length})
            </h5>
            {analysis.confirmedRequirements.length === 0 ? (
              <p className="text-sm text-slate-600 dark:text-slate-300">
                No unambiguously confirmed requirements identified yet.
              </p>
            ) : (
              <ul className="space-y-2 text-sm text-slate-700 dark:text-slate-300">
                {analysis.confirmedRequirements.map((item) => (
                  <li key={item.id} className="border-b border-slate-100 pb-2 last:border-0 dark:border-slate-800">
                    <span className="font-semibold text-[#0F172A] dark:text-white">
                      {item.id}. {item.title}
                    </span>{' '}
                    {item.isExclusion && (
                      <span className="text-xs font-medium text-emerald-800 dark:text-emerald-300">
                        ({item.constraintKind === 'constraint'
                          ? 'Confirmed · Constraint'
                          : 'Confirmed · Excluded'})
                      </span>
                    )}
                    <p className="mt-0.5 text-slate-700 dark:text-slate-300">{item.description}</p>
                    <p className="mt-1 font-mono text-xs text-slate-600 dark:text-slate-300">
                      Evidence ({item.quoteVerification.matchType}): &ldquo;{item.supportingQuote}&rdquo;
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* 6. Unclear Requirements */}
          <section className="space-y-2">
            <h5 className="text-sm font-semibold text-amber-800 dark:text-amber-300">
              5. Unclear Requirements ({analysis.unclearRequirements.length})
            </h5>
            {analysis.unclearRequirements.length === 0 ? (
              <p className="text-sm text-slate-600 dark:text-slate-300">None identified.</p>
            ) : (
              <ul className="space-y-2 text-sm text-slate-700 dark:text-slate-300">
                {analysis.unclearRequirements.map((item) => (
                  <li key={item.id} className="border-b border-slate-100 pb-2 last:border-0 dark:border-slate-800">
                    <span className="font-semibold text-[#0F172A] dark:text-white">
                      {item.id}. {item.title}
                    </span>
                    <p className="mt-0.5 text-slate-700 dark:text-slate-300">{item.explanation}</p>
                    <p className="mt-1 font-mono text-xs text-slate-600 dark:text-slate-300">
                      {item.quoteVerification.matchType === 'unverified'
                        ? 'Unverified quote: '
                        : `Quote (${item.quoteVerification.matchType}): `}
                      &ldquo;{item.supportingQuote}&rdquo;
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* 7. Missing Information */}
          <section className="space-y-2">
            <h5 className="text-sm font-semibold text-rose-800 dark:text-rose-300">
              6. Missing Information ({analysis.missingInformation.length})
            </h5>
            {analysis.missingInformation.length === 0 ? (
              <p className="text-sm text-slate-600 dark:text-slate-300">
                No critical missing information flagged for this request.
              </p>
            ) : (
              <ul className="space-y-1.5 text-sm text-slate-700 dark:text-slate-300">
                {analysis.missingInformation.map((item) => (
                  <li key={item.id}>
                    <span className="font-semibold text-[#0F172A] dark:text-white">
                      {item.id}. {item.title}
                    </span>{' '}
                    <span className="text-xs text-slate-600 dark:text-slate-300">
                      ({item.priority} priority · Not specified)
                    </span>{' '}
                    — {item.whyItMatters}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* 7. Scope-Risk & Contradiction Assessment */}
          <section className="space-y-2">
            <h5 className="text-sm font-semibold text-[#0F172A] dark:text-white">
              7. Scope-Risk &amp; Contradiction Assessment ({analysis.risks?.length ?? 0})
            </h5>
            {!analysis.risks || analysis.risks.length === 0 ? (
              <p className="text-sm text-slate-600 dark:text-slate-300">
                No significant risks identified in the provided information.
              </p>
            ) : (
              <ul className="space-y-2 text-sm text-slate-700 dark:text-slate-300">
                {analysis.risks.map((risk) => (
                  <li key={risk.id} className="border-b border-slate-100 pb-2 last:border-0 dark:border-slate-800">
                    <span className="font-semibold text-[#0F172A] dark:text-white">
                      {risk.id}. {risk.title}
                    </span>{' '}
                    <span className="text-xs text-slate-600 dark:text-slate-300">
                      ({risk.severity} Severity · {risk.category} · {risk.status})
                    </span>
                    <p className="mt-0.5 text-slate-700 dark:text-slate-300">{risk.explanation}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* 8. Deliverables */}
          <section className="space-y-2">
            <h5 className="text-sm font-semibold text-[#0F172A] dark:text-white">
              8. Deliverables Checklist ({analysis.deliverables.length})
            </h5>
            <ul className="space-y-1 text-sm text-slate-700 dark:text-slate-300">
              {analysis.deliverables.map((d) => (
                <li key={d.id}>
                  <span className="font-mono text-xs">{d.checked ? '[x]' : '[ ]'}</span>{' '}
                  <span className="font-medium text-[#0F172A] dark:text-white">{d.name}</span>{' '}
                  <span className="text-xs text-slate-600 dark:text-slate-300">
                    ({d.status === 'confirmed'
                      ? d.linkedRequirementIds && d.linkedRequirementIds.length > 0
                        ? `Confirmed · Maps to ${d.linkedRequirementIds.join(', ')}`
                        : 'Confirmed'
                      : 'Proposed — pending approval'})
                  </span>
                  : {d.description}
                </li>
              ))}
            </ul>
          </section>

          {/* 9. Client Questions */}
          <section className="space-y-2">
            <h5 className="text-sm font-semibold text-[#0F172A] dark:text-white">
              9. Client Clarification Questions ({analysis.clientQuestions.length})
            </h5>
            <ol className="list-decimal space-y-1.5 pl-5 text-sm text-slate-700 dark:text-slate-300">
              {analysis.clientQuestions.map((q) => (
                <li key={q.id}>
                  <span className="font-medium text-[#0F172A] dark:text-white">
                    [{q.priority}]
                  </span>{' '}
                  {q.question}
                </li>
              ))}
            </ol>
          </section>

          {/* 10 & 11. Constraints and Pending Decisions */}
          <div className="grid gap-6 border-t border-slate-100 pt-4 dark:border-slate-800 sm:grid-cols-2">
            <section className="space-y-1.5">
              <h5 className="text-sm font-semibold text-[#0F172A] dark:text-white">
                10. Known Constraints
              </h5>
              <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700 dark:text-slate-300">
                {analysis.constraints.map((c, idx) => (
                  <li key={idx}>{c}</li>
                ))}
              </ul>
            </section>
            <section className="space-y-1.5">
              <h5 className="text-sm font-semibold text-[#0F172A] dark:text-white">
                11. Pending Decisions
              </h5>
              <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700 dark:text-slate-300">
                {analysis.pendingDecisions.map((p, idx) => (
                  <li key={idx}>{p}</li>
                ))}
              </ul>
            </section>
          </div>

          {/* 12. Readiness Score */}
          <section className="rounded-lg bg-[#F8FAFC] p-4 dark:bg-[#0B1120]">
            <h5 className="text-sm font-semibold text-[#0F172A] dark:text-white">
              12. Brief Readiness Score
            </h5>
            <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-teal-800 dark:text-[#2DD4BF]">
              {analysis.readinessScore.score} / 100 — {analysis.readinessScore.statusLabel}
            </p>
            <p className="mt-1 text-xs text-slate-700 dark:text-slate-300">
              Formula: {analysis.readinessScore.formulaText}. {analysis.readinessScore.disclaimer}
            </p>
          </section>

          {/* 13. Recommended Next Steps */}
          <section className="space-y-1.5">
            <h5 className="text-sm font-semibold text-[#0F172A] dark:text-white">
              13. Recommended Next Steps
            </h5>
            <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-700 dark:text-slate-300">
              {analysis.recommendedNextSteps.map((step, idx) => (
                <li key={idx}>{step}</li>
              ))}
            </ol>
          </section>
        </article>
      )}
    </div>
  );
}
