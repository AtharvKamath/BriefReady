import type {
  ApiErrorPayload,
  BriefAnalysis,
  ClarificationAnswer,
  HealthResponse,
} from '../shared/types';

export class ClientApiError extends Error {
  public readonly status: number;
  public readonly code: ApiErrorPayload['code'];
  public readonly retryable: boolean;
  public readonly details?: string;

  constructor(status: number, payload: ApiErrorPayload) {
    super(payload.error);
    this.name = 'ClientApiError';
    this.status = status;
    this.code = payload.code;
    this.retryable = payload.retryable;
    this.details = payload.details;
  }
}

export async function fetchHealth(
  options?: { refresh?: boolean; signal?: AbortSignal }
): Promise<HealthResponse> {
  const url = options?.refresh ? '/api/health?refresh=1' : '/api/health';
  const res = await fetch(url, { signal: options?.signal });
  if (!res.ok) {
    throw new Error(`Health check failed with status ${res.status}`);
  }
  return (await res.json()) as HealthResponse;
}

const CLIENT_ANALYZE_TIMEOUT_MS = 50_000;

async function postBriefApi<TBody>(
  endpoint: string,
  payload: TBody,
  signal?: AbortSignal
): Promise<BriefAnalysis> {
  const controller = new AbortController();
  let timedOut = false;
  let userCancelled = false;

  const onExternalAbort = () => {
    userCancelled = true;
    controller.abort();
  };

  if (signal) {
    if (signal.aborted) {
      throw new DOMException('Analysis cancelled.', 'AbortError');
    }
    signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, CLIENT_ANALYZE_TIMEOUT_MS);

  try {
    let res: Response;
    try {
      res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    } catch (err) {
      if (timedOut) {
        throw new ClientApiError(504, {
          error:
            'The request timed out after 50 seconds. Your work is preserved — please retry.',
          code: 'AI_TIMEOUT',
          retryable: true,
        });
      }
      if (userCancelled || (err instanceof DOMException && err.name === 'AbortError')) {
        throw err instanceof DOMException
          ? err
          : new DOMException('Analysis cancelled.', 'AbortError');
      }
      throw new ClientApiError(0, {
        error:
          'Network error: unable to reach the BriefReady server. Check your connection and try again.',
        code: 'AI_UNAVAILABLE',
        retryable: true,
      });
    }

    let body: unknown;
    try {
      body = await res.json();
    } catch (err) {
      if (timedOut) {
        throw new ClientApiError(504, {
          error:
            'The analysis timed out while reading the server response. Please retry.',
          code: 'AI_TIMEOUT',
          retryable: true,
        });
      }
      if (userCancelled || (err instanceof DOMException && err.name === 'AbortError')) {
        throw err instanceof DOMException
          ? err
          : new DOMException('Analysis cancelled.', 'AbortError');
      }
      throw new ClientApiError(res.status, {
        error: 'The server returned an unreadable response. Please retry.',
        code: 'INTERNAL_ERROR',
        retryable: true,
      });
    }

    if (!res.ok) {
      const errPayload = body as Partial<ApiErrorPayload>;
      throw new ClientApiError(res.status, {
        error: errPayload.error ?? 'Unable to process the project request right now.',
        code: errPayload.code ?? 'INTERNAL_ERROR',
        retryable: errPayload.retryable ?? res.status >= 500,
        details: errPayload.details,
      });
    }

    return body as BriefAnalysis;
  } finally {
    clearTimeout(timer);
    if (signal) {
      signal.removeEventListener('abort', onExternalAbort);
    }
  }
}

export async function analyzeRequestApi(
  requestText: string,
  signal?: AbortSignal
): Promise<BriefAnalysis> {
  return postBriefApi('/api/analyze', { requestText }, signal);
}

export interface ReanalyzeApiParams {
  originalRequest: string;
  clarificationRound: number;
  previousSummary?: {
    projectTitle?: string;
    confirmedTitles?: string[];
    unclearTitles?: string[];
    missingTitles?: string[];
    openRiskTitles?: string[];
    previousRequirements?: Array<{
      id: string;
      stableId?: string;
      title: string;
      category?: string;
      status: 'confirmed' | 'unclear' | 'missing';
      isExclusion?: boolean;
      constraintKind?: 'exclusion' | 'constraint';
      description?: string;
      supportingQuote?: string;
      matchType?: 'exact' | 'normalized' | 'unverified';
      startOffset?: number | null;
      endOffset?: number | null;
      evidenceSource?: 'original_request' | 'clarification_answer' | 'user_edited';
      evidenceQuestionId?: string;
      evidenceAnswerId?: string;
      historicalEvidence?: BriefAnalysis['confirmedRequirements'][number]['historicalEvidence'];
      explanation?: string;
      whyItMatters?: string;
      suggestedQuestion?: string;
      priority?: 'High' | 'Medium' | 'Low';
      cueTags?: string[];
      downgradedFromConfirmed?: boolean;
      downgradeReason?: string;
    }>;
    previousRisks?: Array<{
      id: string;
      stableId?: string;
      title: string;
      category:
        | 'Contradictory Requirements'
        | 'Scope Creep Risks'
        | 'Budget & Scope Risks'
        | 'Timeline & Scope Risks'
        | 'Dependency Risks'
        | 'Privacy & Security Risks';
      status: 'Open' | 'Needs Clarification' | 'Resolved';
      dependencyState?: 'unresolved' | 'decision_resolved_dependency_pending' | 'resolved';
    }>;
    previousQuestions?: Array<{
      id: string;
      stableId?: string;
      decisionKey?: string;
      question: string;
      relatedTopic: string;
      priority: 'High' | 'Medium' | 'Low';
      whyItMatters?: string;
      relatedItemIds?: string[];
      relatedRequirementStableIds?: string[];
      relatedRiskIds?: string[];
      relatedRiskStableIds?: string[];
      sourceType?: 'requirement' | 'risk';
    }>;
    nextQuestionNumber?: number;
    usedQuestionIds?: string[];
    previousConstraints?: string[];
    previousPendingDecisions?: string[];
  };
  priorAnswers?: ClarificationAnswer[];
  answers: ClarificationAnswer[];
}

export async function reanalyzeRequestApi(
  params: ReanalyzeApiParams,
  signal?: AbortSignal
): Promise<BriefAnalysis> {
  return postBriefApi('/api/reanalyze', params, signal);
}
