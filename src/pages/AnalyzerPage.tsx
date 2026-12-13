import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ClipboardPaste,
  CloudOff,
  Eraser,
  Info,
  KeyRound,
  Loader2,
  RefreshCw,
  Send,
  Shield,
  X,
} from 'lucide-react';
import { MAX_REQUEST_LENGTH, MIN_REQUEST_LENGTH } from '../shared/schema';
import { SAMPLE_REQUESTS } from '../shared/examples';
import { ensureStableAnswerId } from '../shared/riskDetection';
import type {
  AnalysisComparisonSummary,
  BriefAnalysis,
  ClarificationAnswer,
  ClarificationAnswerStatus,
  ClarificationRoundSnapshot,
  DeliverableStatus,
  HealthResponse,
} from '../shared/types';
import {
  analyzeRequestApi,
  ClientApiError,
  fetchHealth,
  reanalyzeRequestApi,
} from '../utils/api';
import { pasteFromClipboard } from '../utils/clipboard';
import { ResultsDashboard } from '../components/ResultsDashboard';

interface AnalyzerPageProps {
  requestText: string;
  onChangeRequestText: (text: string) => void;
  analysis: BriefAnalysis | null;
  originalAnalysis: BriefAnalysis | null;
  viewingSnapshot: 'latest' | 'original';
  onChangeViewingSnapshot: (view: 'latest' | 'original') => void;
  clarificationAnswers: Record<string, ClarificationAnswer>;
  clarificationHistory: ClarificationRoundSnapshot[];
  comparison: AnalysisComparisonSummary | null;
  customBriefText: string | null;
  storageRecoveryNotice: string | null;
  onDismissStorageRecoveryNotice: () => void;
  hasUnsavedEdits: boolean;
  onAnalysisComplete: (result: BriefAnalysis) => void;
  onClarificationComplete: (updated: BriefAnalysis, submittedAnswers: ClarificationAnswer[]) => void;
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
  onClearAnalysis: () => void;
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
  onToast: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function AnalyzerPage({
  requestText,
  onChangeRequestText,
  analysis,
  originalAnalysis,
  viewingSnapshot,
  onChangeViewingSnapshot,
  clarificationAnswers,
  clarificationHistory,
  comparison,
  customBriefText,
  storageRecoveryNotice,
  onDismissStorageRecoveryNotice,
  hasUnsavedEdits,
  onAnalysisComplete,
  onClarificationComplete,
  onUpdateClarificationAnswer,
  onClearAnalysis,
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
  onToast,
}: AnalyzerPageProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [regenerationError, setRegenerationError] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [apiError, setApiError] = useState<{
    message: string;
    retryable: boolean;
    details?: string;
  } | null>(null);
  const [showExamplesMenu, setShowExamplesMenu] = useState(false);
  const [pendingExample, setPendingExample] = useState<{ text: string; title: string } | null>(
    null
  );
  const [aiHealth, setAiHealth] = useState<HealthResponse | null>(null);
  const [isCheckingStatus, setIsCheckingStatus] = useState(true);

  const abortControllerRef = useRef<AbortController | null>(null);
  const requestSeqRef = useRef(0);
  const resultsTopRef = useRef<HTMLDivElement | null>(null);

  const checkAiStatus = useCallback(async (refresh = false) => {
    setIsCheckingStatus(true);
    try {
      const data = await fetchHealth({ refresh });
      setAiHealth(data);
    } catch {
      setAiHealth({
        status: 'ok',
        service: 'BriefReady API',
        version: '3.0.0-round3',
        aiConfigured: false,
        connectionStatus: 'unavailable',
        connectionLabel: 'Gemini AI Temporarily Unavailable',
        connectionDetail: 'Unable to reach the BriefReady server to verify Gemini AI connectivity.',
        activeModel: 'gemini-3.1-flash-lite',
        fallbackModels: [],
        model: 'gemini-3.1-flash-lite',
        verifiedAt: null,
        timestamp: new Date().toISOString(),
      });
    } finally {
      setIsCheckingStatus(false);
    }
  }, []);

  useEffect(() => {
    void checkAiStatus(false);
  }, [checkAiStatus]);

  const trimmedLength = requestText.trim().length;
  const isOverLimit = requestText.length > MAX_REQUEST_LENGTH;
  const isStaleResults = Boolean(
    analysis && requestText.trim() !== analysis.originalRequest.trim()
  );

  // Abort any in-flight request on unmount
  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const cancelInFlightAnalysis = useCallback(() => {
    requestSeqRef.current += 1;
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsLoading(false);
    setIsRegenerating(false);
  }, []);

  const validateLocally = (text: string): string | null => {
    const trimmed = text.trim();
    if (!trimmed) {
      return 'Please paste or type a client project request before starting analysis.';
    }
    if (trimmed.length < MIN_REQUEST_LENGTH) {
      return `Please enter at least ${MIN_REQUEST_LENGTH} characters (currently ${trimmed.length}) so BriefReady has enough context to analyze.`;
    }
    if (trimmed.length > MAX_REQUEST_LENGTH) {
      return `Your request exceeds the ${MAX_REQUEST_LENGTH.toLocaleString()}-character limit. Please trim it slightly and try again.`;
    }
    return null;
  };

  const runAnalysis = async () => {
    if (isLoading || isRegenerating) return;

    const localErr = validateLocally(requestText);
    if (localErr) {
      setValidationError(localErr);
      setApiError(null);
      return;
    }

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const seq = ++requestSeqRef.current;

    setValidationError(null);
    setApiError(null);
    setRegenerationError(null);
    setPendingExample(null);
    setIsLoading(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const result = await analyzeRequestApi(requestText.trim(), controller.signal);
      if (seq !== requestSeqRef.current) {
        return;
      }
      onAnalysisComplete(result);
      void checkAiStatus(false);
      if (result.analysisMode === 'rule-based-fallback') {
        onToast(
          'info',
          'Gemini AI is currently unavailable — generated a Rule-Based Analysis from your text.'
        );
      } else {
        onToast('success', 'Project brief analysis completed.');
      }
      setTimeout(() => {
        resultsTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 100);
    } catch (err) {
      if (seq !== requestSeqRef.current) {
        return;
      }
      if (err instanceof DOMException && err.name === 'AbortError') {
        onToast('info', 'Analysis cancelled.');
      } else if (err instanceof ClientApiError) {
        setApiError({
          message: err.message,
          retryable: err.retryable,
          details: err.details,
        });
        void checkAiStatus(false);
      } else {
        setApiError({
          message: 'An unexpected error occurred while analyzing the request. Please retry.',
          retryable: true,
        });
      }
    } finally {
      if (seq === requestSeqRef.current) {
        setIsLoading(false);
        abortControllerRef.current = null;
      }
    }
  };

  const handleRegenerateWithAnswers = async () => {
    if (!analysis || isLoading || isRegenerating) return;

    const submittedAnswers = Object.values(clarificationAnswers).filter(
      (a) =>
        (a.status === 'answered' && a.answerText.trim().length > 0) ||
        a.status === 'not_decided' ||
        a.status === 'skipped'
    );

    const answeredCount = submittedAnswers.filter(
      (a) => a.status === 'answered' && a.answerText.trim().length > 0
    ).length;

    if (answeredCount === 0) {
      setRegenerationError(
        'Please answer at least one clarification question before updating requirements and regenerating the brief.'
      );
      return;
    }

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const seq = ++requestSeqRef.current;

    setRegenerationError(null);
    setApiError(null);
    setIsRegenerating(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const nextRound = (analysis.clarificationRound ?? 0) + 1;
      const priorAnswers = clarificationHistory.flatMap((round) =>
        round.answers
          .filter((a) => a.status === 'answered' && a.answerText.trim().length > 0)
          .map((a) => {
            const stamped = { ...a, roundNumber: a.roundNumber ?? round.roundNumber };
            return { ...stamped, answerId: ensureStableAnswerId(stamped) };
          })
      );
      const submittedAnswersWithRound: ClarificationAnswer[] = submittedAnswers.map((a) => {
        const stamped: ClarificationAnswer = { ...a, roundNumber: nextRound };
        return { ...stamped, answerId: ensureStableAnswerId(stamped) };
      });

      const previousRequirements = [
        ...analysis.confirmedRequirements.map((c) => ({
          id: c.id,
          stableId: c.stableId,
          title: c.title,
          category: c.category,
          status: 'confirmed' as const,
          isExclusion: c.isExclusion,
          constraintKind: c.constraintKind,
          description: c.description,
          supportingQuote: c.supportingQuote,
          matchType: c.quoteVerification.matchType,
          startOffset: c.quoteVerification.startOffset,
          endOffset: c.quoteVerification.endOffset,
          evidenceSource: c.evidenceSource ?? c.quoteVerification.source ?? 'original_request',
          evidenceQuestionId: c.evidenceQuestionId ?? c.quoteVerification.sourceQuestionId,
          evidenceAnswerId: c.evidenceAnswerId,
          historicalEvidence: c.historicalEvidence,
        })),
        ...analysis.unclearRequirements.map((u) => ({
          id: u.id,
          stableId: u.stableId,
          title: u.title,
          category: u.category,
          status: 'unclear' as const,
          supportingQuote: u.supportingQuote,
          matchType: u.quoteVerification.matchType,
          startOffset: u.quoteVerification.startOffset,
          endOffset: u.quoteVerification.endOffset,
          evidenceSource: u.evidenceSource ?? u.quoteVerification.source ?? 'original_request',
          evidenceQuestionId: u.evidenceQuestionId ?? u.quoteVerification.sourceQuestionId,
          evidenceAnswerId: u.evidenceAnswerId,
          explanation: u.explanation,
          suggestedQuestion: u.suggestedQuestion,
          cueTags: u.cueTags,
          downgradedFromConfirmed: u.downgradedFromConfirmed,
          downgradeReason: u.downgradeReason,
        })),
        ...analysis.missingInformation.map((m) => ({
          id: m.id,
          stableId: m.stableId,
          title: m.title,
          category: m.category,
          status: 'missing' as const,
          whyItMatters: m.whyItMatters,
          suggestedQuestion: m.suggestedQuestion,
          priority: m.priority,
        })),
      ].slice(0, 80);

      const previousRisks = (analysis.risks ?? []).slice(0, 30).map((r) => ({
        id: r.id,
        stableId: r.stableId,
        category: r.category,
        title: r.title,
        status: r.status,
      }));

      const previousQuestions = analysis.clientQuestions.slice(0, 40).map((q) => ({
        id: q.id,
        stableId: q.stableId,
        decisionKey: q.decisionKey,
        question: q.question,
        relatedTopic: q.relatedTopic,
        priority: q.priority,
        sourceType: q.sourceType,
        relatedRiskStableIds: q.relatedRiskStableIds,
        relatedRequirementStableIds: q.relatedRequirementStableIds,
      }));

      const usedQuestionIds = Array.from(
        new Set([
          ...(originalAnalysis?.clientQuestions.map((q) => q.id) ?? []),
          ...analysis.clientQuestions.map((q) => q.id),
          ...clarificationHistory.flatMap((round) => round.answers.map((a) => a.questionId)),
          ...submittedAnswersWithRound.map((a) => a.questionId),
        ])
      ).slice(0, 120);

      const updated = await reanalyzeRequestApi(
        {
          originalRequest: analysis.originalRequest,
          clarificationRound: nextRound,
          previousSummary: {
            projectTitle: analysis.projectTitle,
            confirmedTitles: analysis.confirmedRequirements.map((c) => c.title).slice(0, 30),
            unclearTitles: analysis.unclearRequirements.map((u) => u.title).slice(0, 30),
            missingTitles: analysis.missingInformation.map((m) => m.title).slice(0, 25),
            openRiskTitles: (analysis.risks ?? [])
              .filter((r) => r.status !== 'Resolved')
              .map((r) => r.title)
              .slice(0, 15),
            previousRequirements,
            previousRisks,
            previousQuestions,
            nextQuestionNumber: analysis.nextQuestionNumber,
            usedQuestionIds,
            previousConstraints: analysis.constraints.slice(0, 25),
            previousPendingDecisions: analysis.pendingDecisions.slice(0, 25),
          },
          priorAnswers,
          answers: submittedAnswersWithRound,
        },
        controller.signal
      );

      if (seq !== requestSeqRef.current) {
        return;
      }

      onClarificationComplete(updated, submittedAnswersWithRound);
      void checkAiStatus(false);

      if (updated.analysisMode === 'rule-based-fallback') {
        onToast(
          'info',
          'Gemini AI was unavailable — updated brief using Rule-Based Fallback with your clarification answers.'
        );
      } else {
        onToast(
          'success',
          `Clarification Round ${nextRound} complete. Requirements, risks, and brief have been updated.`
        );
      }
    } catch (err) {
      if (seq !== requestSeqRef.current) {
        return;
      }
      if (err instanceof DOMException && err.name === 'AbortError') {
        onToast('info', 'Brief regeneration cancelled. Your answers were preserved.');
      } else if (err instanceof ClientApiError) {
        setRegenerationError(err.message);
        void checkAiStatus(false);
      } else {
        setRegenerationError(
          'Unable to regenerate the brief right now. Your original brief and clarification answers are safely preserved — please retry.'
        );
      }
    } finally {
      if (seq === requestSeqRef.current) {
        setIsRegenerating(false);
        abortControllerRef.current = null;
      }
    }
  };

  const handleCancel = () => {
    cancelInFlightAnalysis();
    onToast('info', 'Analysis cancelled.');
  };

  const handlePasteClipboard = async () => {
    const result = await pasteFromClipboard();
    if (result.ok && result.text) {
      cancelInFlightAnalysis();
      onChangeRequestText(result.text);
      setValidationError(null);
      setApiError(null);
      setRegenerationError(null);
      onToast('success', result.message);
    } else {
      onToast('info', result.message);
    }
  };

  const handleClearInput = () => {
    cancelInFlightAnalysis();
    onChangeRequestText('');
    setValidationError(null);
    setApiError(null);
    setRegenerationError(null);
    onToast('info', 'Input text cleared.');
  };

  const applySelectedExample = (sampleText: string, title: string) => {
    cancelInFlightAnalysis();
    onClearAnalysis();
    onChangeRequestText(sampleText);
    setValidationError(null);
    setApiError(null);
    setRegenerationError(null);
    setPendingExample(null);
    setShowExamplesMenu(false);
    onToast('info', `Loaded sample: ${title}. Click Analyze Request to generate a new brief.`);
  };

  const handleSelectExample = (sampleText: string, title: string) => {
    setShowExamplesMenu(false);
    if (hasUnsavedEdits) {
      setPendingExample({ text: sampleText, title });
      return;
    }
    applySelectedExample(sampleText, title);
  };

  const displayedAnalysis =
    viewingSnapshot === 'original' && originalAnalysis ? originalAnalysis : analysis;

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      {/* Corrupted Local Storage Safe Recovery Banner */}
      {storageRecoveryNotice && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-start justify-between gap-3 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-950 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-100"
        >
          <div className="flex items-start gap-2.5">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
            <p className="text-xs leading-relaxed">{storageRecoveryNotice}</p>
          </div>
          <button
            type="button"
            onClick={onDismissStorageRecoveryNotice}
            aria-label="Dismiss storage recovery notice"
            className="shrink-0 rounded p-1 text-sky-700 hover:bg-sky-100 dark:text-sky-300 dark:hover:bg-sky-900/50"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Page Header + Verified AI Connection Status */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] dark:text-white sm:text-3xl">
            Brief Analyzer
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Paste any client request to extract evidence-linked requirements, detect scope risks,
            answer client questions interactively, and export a professional A4 PDF brief.
          </p>
        </div>

        {/* Safe Verified AI Connection Status Indicator */}
        <div
          role="status"
          aria-live="polite"
          title={aiHealth?.connectionDetail ?? 'Verifying Gemini AI availability...'}
          className="inline-flex shrink-0 items-center gap-2 self-start rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-900 sm:self-end"
        >
          {isCheckingStatus && !aiHealth ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-600 dark:text-slate-300" />
              <span className="font-medium text-slate-600 dark:text-slate-300">
                Verifying Gemini AI...
              </span>
            </>
          ) : aiHealth?.connectionStatus === 'connected' ? (
            <>
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
              <span className="font-semibold text-emerald-800 dark:text-emerald-300">
                {aiHealth.connectionLabel}
              </span>
              <span className="hidden font-mono text-[11px] text-slate-600 dark:text-slate-300 xl:inline">
                · {aiHealth.activeModel}
              </span>
            </>
          ) : aiHealth?.connectionStatus === 'quota_exceeded' ? (
            <>
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-400" />
              <span className="font-semibold text-amber-800 dark:text-amber-300">
                {aiHealth.connectionLabel}
              </span>
            </>
          ) : aiHealth?.connectionStatus === 'config_required' ? (
            <>
              <KeyRound className="h-3.5 w-3.5 shrink-0 text-rose-700 dark:text-rose-400" />
              <span className="font-semibold text-rose-800 dark:text-rose-300">
                {aiHealth.connectionLabel}
              </span>
            </>
          ) : (
            <>
              <CloudOff className="h-3.5 w-3.5 shrink-0 text-slate-600 dark:text-slate-300" />
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                {aiHealth?.connectionLabel ?? 'Gemini AI Temporarily Unavailable'}
              </span>
            </>
          )}

          <button
            type="button"
            onClick={() => void checkAiStatus(true)}
            disabled={isCheckingStatus}
            aria-label="Refresh Gemini AI connection status"
            title="Re-verify Gemini AI connection"
            className="ml-0.5 inline-flex h-6 w-6 items-center justify-center rounded text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-800 disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <RefreshCw className={`h-3 w-3 ${isCheckingStatus ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Input Workspace Card */}
      <section
        aria-label="Client project request input"
        className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label
            htmlFor="client-request-textarea"
            className="text-sm font-semibold text-[#0F172A] dark:text-white"
          >
            Client Project Request
          </label>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePasteClipboard}
              disabled={isLoading || isRegenerating}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <ClipboardPaste className="h-3.5 w-3.5" />
              Paste
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setShowExamplesMenu((prev) => !prev)}
                disabled={isLoading || isRegenerating}
                aria-expanded={showExamplesMenu}
                aria-haspopup="menu"
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <BookOpen className="h-3.5 w-3.5" />
                Load Example
              </button>

              {showExamplesMenu && (
                <div
                  role="menu"
                  aria-label="Sample project requests"
                  className="absolute right-0 z-30 mt-1.5 w-72 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg dark:border-slate-700 dark:bg-slate-900 sm:w-80"
                >
                  {SAMPLE_REQUESTS.map((sample) => (
                    <button
                      key={sample.id}
                      role="menuitem"
                      type="button"
                      onClick={() => handleSelectExample(sample.requestText, sample.title)}
                      className="flex w-full flex-col rounded-lg px-3 py-2 text-left transition-colors hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <span className="text-xs font-semibold text-[#0F172A] dark:text-white">
                        {sample.title}
                      </span>
                      <span className="text-[11px] text-slate-600 dark:text-slate-300">
                        {sample.domain} · {sample.complexity}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleClearInput}
              disabled={isLoading || isRegenerating || requestText.length === 0}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Eraser className="h-3.5 w-3.5" />
              Clear
            </button>
          </div>
        </div>

        <textarea
          id="client-request-textarea"
          value={requestText}
          onChange={(e) => {
            onChangeRequestText(e.target.value);
            if (validationError) setValidationError(null);
          }}
          disabled={isLoading || isRegenerating}
          rows={6}
          placeholder='Example: "I need a modern website for my restaurant. It should have online ordering, show our menu and look premium. I want it ready as soon as possible."'
          aria-invalid={Boolean(validationError) || isOverLimit}
          aria-describedby="request-input-helper"
          className={`mt-3 w-full rounded-xl border bg-[#F8FAFC] p-4 text-sm leading-relaxed text-[#0F172A] placeholder:text-slate-500 focus:outline-none disabled:opacity-60 dark:bg-[#0B1120] dark:text-slate-100 dark:placeholder:text-slate-400 ${
            validationError || isOverLimit
              ? 'border-rose-400 focus:border-rose-500 dark:border-rose-700'
              : 'border-slate-300 focus:border-[#0F766E] dark:border-slate-700 dark:focus:border-[#14B8A6]'
          }`}
        />

        {/* Character Counter + Action Row */}
        <div
          id="request-input-helper"
          className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
            <span
              className={`font-mono tabular-nums ${
                isOverLimit
                  ? 'font-semibold text-rose-700 dark:text-rose-400'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {requestText.length.toLocaleString()} / {MAX_REQUEST_LENGTH.toLocaleString()} characters
            </span>
            <span className="text-slate-500 dark:text-slate-400" aria-hidden="true">
              ·
            </span>
            <span className="text-slate-600 dark:text-slate-300">
              Minimum {MIN_REQUEST_LENGTH} characters (
              {trimmedLength >= MIN_REQUEST_LENGTH
                ? 'ready'
                : `${MIN_REQUEST_LENGTH - trimmedLength} more needed`}
              )
            </span>
          </div>

          <div className="flex items-center gap-2">
            {isLoading ? (
              <button
                type="button"
                onClick={handleCancel}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <X className="h-4 w-4" />
                Cancel
              </button>
            ) : null}

            <button
              type="button"
              onClick={runAnalysis}
              disabled={isLoading || isRegenerating}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#0F766E] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0D6660] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-600 dark:bg-[#14B8A6] dark:text-[#0F172A] dark:hover:bg-[#2DD4BF] dark:disabled:bg-slate-800 dark:disabled:text-slate-300"
            >
              {isLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Analyzing Request...
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" />
                  Analyze Request
                </>
              )}
            </button>
          </div>
        </div>

        {/* Privacy & Local Recovery Notice */}
        <div className="mt-4 flex items-start gap-2 rounded-lg bg-[#F8FAFC] px-3.5 py-2.5 text-xs text-slate-600 dark:bg-[#0B1120] dark:text-slate-400">
          <Shield className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0F766E] dark:text-[#14B8A6]" />
          <p>
            Submitted text is analyzed server-side via Google Gemini and saved locally in this
            browser (unencrypted) for refresh recovery — no server database is used. Do not enter
            passwords, API keys, personal identifiers, or confidential secrets.
          </p>
        </div>

        {/* Validation Error */}
        {validationError && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{validationError}</span>
          </div>
        )}

        {/* API Error with Retry */}
        {apiError && (
          <div
            role="alert"
            className="mt-4 flex flex-col gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-100 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
              <div>
                <p className="font-semibold">Analysis could not be completed</p>
                <p className="mt-0.5 text-xs leading-relaxed text-rose-800 dark:text-rose-200">
                  {apiError.message}
                </p>
                {apiError.details && (
                  <p className="mt-1 font-mono text-[11px] text-rose-700 dark:text-rose-300">
                    Detail: {apiError.details}
                  </p>
                )}
              </div>
            </div>
            {apiError.retryable && (
              <button
                type="button"
                onClick={runAnalysis}
                className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg bg-rose-700 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-800"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Retry Analysis
              </button>
            )}
          </div>
        )}

        {/* Inline confirmation before discarding unsaved brief edits / clarification answers */}
        {pendingExample && (
          <div
            role="alertdialog"
            aria-labelledby="replace-edits-heading"
            className="mt-4 flex flex-col gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100 sm:flex-row sm:items-center sm:justify-between"
          >
            <div>
              <p id="replace-edits-heading" className="font-semibold">
                Replace your current brief with &ldquo;{pendingExample.title}&rdquo;?
              </p>
              <p className="mt-0.5 text-xs text-amber-800 dark:text-amber-200">
                Loading a different sample clears the current analysis, clarification answers, and
                any manual brief edits.
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => setPendingExample(null)}
                className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                Keep Current Brief
              </button>
              <button
                type="button"
                onClick={() => applySelectedExample(pendingExample.text, pendingExample.title)}
                className="min-h-[38px] rounded-lg bg-[#0F766E] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#0D6660] dark:bg-[#14B8A6] dark:text-[#0F172A]"
              >
                Discard &amp; Load Sample
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Loading Pipeline State */}
      {isLoading && (
        <section
          aria-live="polite"
          aria-label="Analysis in progress"
          className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-center gap-3">
            <Loader2 className="h-5 w-5 animate-spin text-[#0F766E] dark:text-[#14B8A6]" />
            <div>
              <p className="text-sm font-semibold text-[#0F172A] dark:text-white">
                Running BriefReady Clarification &amp; Scope-Risk Pipeline...
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Extracting structured items with Gemini, validating Zod schema (Gate 1), verifying
                exact quotes (Gate 2), checking ambiguity &amp; negation rules (Gate 3), semantic
                consistency (Gate 4), and scope-risk &amp; contradiction detection.
              </p>
            </div>
          </div>
          <div className="mt-5 grid gap-3 sm:grid-cols-4">
            {[
              '1. Gemini Extraction & Zod',
              '2. Exact Quote Verification',
              '3. Cue & Negation Rules',
              '4. Semantic & Scope-Risk Checks',
            ].map((stage) => (
              <div
                key={stage}
                className="rounded-lg bg-[#F8FAFC] px-3 py-2.5 text-xs font-medium text-slate-700 dark:bg-[#0B1120] dark:text-slate-200"
              >
                {stage}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Stale Analysis Notice when request text changed after analysis */}
      {isStaleResults && !isLoading && (
        <div
          role="status"
          aria-live="polite"
          className="flex flex-col gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3.5 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
            <div>
              <p className="font-semibold">
                Request updated. Analyze again to generate a new brief.
              </p>
              <p className="mt-0.5 text-xs text-amber-800 dark:text-amber-200">
                The results shown below belong to your previous request and are marked outdated.
              </p>
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={runAnalysis}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#0F766E] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#0D6660] dark:bg-[#14B8A6] dark:text-[#0F172A]"
            >
              <Send className="h-3.5 w-3.5" />
              Analyze Updated Request
            </button>
            <button
              type="button"
              onClick={() => {
                onClearAnalysis();
                onToast('info', 'Outdated analysis results cleared.');
              }}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100/60 dark:border-amber-800 dark:bg-slate-900 dark:text-amber-200 dark:hover:bg-slate-800"
            >
              Clear Outdated Results
            </button>
          </div>
        </div>
      )}

      {/* Results Dashboard or Empty State */}
      <div ref={resultsTopRef}>
        {displayedAnalysis ? (
          <ResultsDashboard
            analysis={displayedAnalysis}
            originalAnalysis={originalAnalysis}
            viewingSnapshot={viewingSnapshot}
            onChangeViewingSnapshot={onChangeViewingSnapshot}
            clarificationAnswers={clarificationAnswers}
            clarificationHistory={clarificationHistory}
            comparison={comparison}
            isLoading={isLoading}
            isRegenerating={isRegenerating}
            regenerationError={regenerationError}
            hasManualBriefEdits={customBriefText !== null}
            onUpdateClarificationAnswer={onUpdateClarificationAnswer}
            onRegenerateWithAnswers={() => void handleRegenerateWithAnswers()}
            isStale={isStaleResults}
            customBriefText={customBriefText}
            onUpdateBriefText={onUpdateBriefText}
            onRestoreOriginalDraft={onRestoreOriginalDraft}
            onResetAnalysis={onResetAnalysis}
            onMoveConfirmedToUnclear={onMoveConfirmedToUnclear}
            onPromoteUnclearToConfirmed={onPromoteUnclearToConfirmed}
            onEditQuestion={onEditQuestion}
            onToggleDeliverable={onToggleDeliverable}
            onEditDeliverable={onEditDeliverable}
            onDeleteDeliverable={onDeleteDeliverable}
            onAddDeliverable={onAddDeliverable}
            onRetryWithGemini={runAnalysis}
            onToast={onToast}
          />
        ) : !isLoading ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white/70 p-10 text-center dark:border-slate-800 dark:bg-slate-900/50">
            <h2 className="text-base font-semibold text-[#0F172A] dark:text-white">
              Your structured project brief will appear here
            </h2>
            <p className="mx-auto mt-1.5 max-w-lg text-sm text-slate-600 dark:text-slate-300">
              Paste any real or test project request above and click{' '}
              <strong className="font-semibold text-[#0F172A] dark:text-slate-100">
                Analyze Request
              </strong>
              , or load one of our six sample requests to explore evidence verification, scope-risk
              detection, interactive clarification, and PDF export.
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
