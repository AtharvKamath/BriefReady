import type { ApiErrorPayload, BriefAnalysis, HealthResponse } from '../shared/types';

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

export async function analyzeRequestApi(
  requestText: string,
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
      res = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestText }),
        signal: controller.signal,
      });
    } catch (err) {
      if (timedOut) {
        throw new ClientApiError(504, {
          error:
            'The analysis request timed out after 50 seconds. Please retry or shorten the request.',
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
        error: errPayload.error ?? 'Unable to analyze the project request right now.',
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
