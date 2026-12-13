import {
  MAX_REQUEST_LENGTH,
  STORAGE_SCHEMA_VERSION,
  StoredProjectStateSchema,
} from '../shared/schema.ts';
import type {
  BriefAnalysis,
  ClarificationAnswer,
  ClarificationRoundSnapshot,
} from '../shared/types.ts';

export const STORAGE_PROJECT_KEY = 'briefready_project_state_v3';
export const LEGACY_DRAFT_KEY = 'briefready_draft_text';
export const STORAGE_THEME_KEY = 'briefready_theme';

export interface HydratedProjectState {
  draftText: string;
  originalAnalysis: BriefAnalysis | null;
  latestAnalysis: BriefAnalysis | null;
  clarificationAnswers: Record<string, ClarificationAnswer>;
  clarificationHistory: ClarificationRoundSnapshot[];
  customBriefText: string | null;
  savedAt: string;
}

export interface StorageLoadResult {
  state: HydratedProjectState | null;
  recoveredFromCorruption: boolean;
  notice?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Structural guard ensuring a restored BriefAnalysis object has all required
 * arrays and scalar fields so corrupted browser storage can never crash React.
 */
export function isSafeBriefAnalysis(value: unknown): value is BriefAnalysis {
  if (!isRecord(value)) return false;

  const hasStrings =
    typeof value.projectTitle === 'string' &&
    value.projectTitle.length > 0 &&
    typeof value.projectOverview === 'string' &&
    typeof value.originalRequest === 'string' &&
    typeof value.analyzedAt === 'string' &&
    typeof value.modelUsed === 'string';

  if (!hasStrings) return false;

  const hasScore =
    isRecord(value.readinessScore) &&
    typeof value.readinessScore.score === 'number' &&
    Number.isFinite(value.readinessScore.score) &&
    value.readinessScore.score >= 0 &&
    value.readinessScore.score <= 100 &&
    typeof value.readinessScore.statusLabel === 'string';

  if (!hasScore) return false;

  const hasArrays =
    Array.isArray(value.objectives) &&
    Array.isArray(value.confirmedRequirements) &&
    Array.isArray(value.unclearRequirements) &&
    Array.isArray(value.missingInformation) &&
    Array.isArray(value.clientQuestions) &&
    Array.isArray(value.deliverables) &&
    Array.isArray(value.constraints) &&
    Array.isArray(value.pendingDecisions) &&
    Array.isArray(value.recommendedNextSteps);

  if (!hasArrays) return false;

  if (!isRecord(value.trustGateSummary)) return false;

  return true;
}

function normalizeRestoredAnalysis(raw: BriefAnalysis): BriefAnalysis {
  return {
    ...raw,
    risks: Array.isArray(raw.risks) ? raw.risks : [],
    riskAssessmentMode:
      raw.riskAssessmentMode ??
      (raw.analysisMode === 'rule-based-fallback' ? 'rule-based-limited' : 'gemini-live'),
    clarificationRound: typeof raw.clarificationRound === 'number' ? raw.clarificationRound : 0,
    clarificationSummary: Array.isArray(raw.clarificationSummary)
      ? raw.clarificationSummary
      : undefined,
    validationWarnings: Array.isArray(raw.validationWarnings) ? raw.validationWarnings : [],
  };
}

/**
 * Pure, deterministic parser for versioned localStorage project state.
 * Safe to unit-test in Node without window/DOM dependencies.
 */
export function parseStoredProjectState(rawJson: string | null): StorageLoadResult {
  if (rawJson === null || rawJson.trim().length === 0) {
    return { state: null, recoveredFromCorruption: false };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return {
      state: null,
      recoveredFromCorruption: true,
      notice:
        'Saved local project data was corrupted and has been safely cleared. You can start fresh below.',
    };
  }

  if (!isRecord(parsed)) {
    return {
      state: null,
      recoveredFromCorruption: true,
      notice:
        'Saved local project data had an unexpected format and was safely reset.',
    };
  }

  if (parsed.version !== STORAGE_SCHEMA_VERSION) {
    return {
      state: null,
      recoveredFromCorruption: true,
      notice:
        'Saved local project data was from an older BriefReady schema and has been reset cleanly.',
    };
  }

  const validated = StoredProjectStateSchema.safeParse(parsed);
  if (!validated.success) {
    return {
      state: null,
      recoveredFromCorruption: true,
      notice:
        'Saved local project data failed validation and has been safely reset to prevent display issues.',
    };
  }

  const data = validated.data;

  let originalAnalysis: BriefAnalysis | null = null;
  if (data.originalAnalysis !== null) {
    if (!isSafeBriefAnalysis(data.originalAnalysis)) {
      return {
        state: null,
        recoveredFromCorruption: true,
        notice:
          'Saved analysis snapshot was incomplete or corrupted and has been safely cleared.',
      };
    }
    originalAnalysis = normalizeRestoredAnalysis(data.originalAnalysis);
  }

  let latestAnalysis: BriefAnalysis | null = null;
  if (data.latestAnalysis !== null) {
    if (!isSafeBriefAnalysis(data.latestAnalysis)) {
      return {
        state: null,
        recoveredFromCorruption: true,
        notice:
          'Saved latest analysis was incomplete or corrupted and has been safely cleared.',
      };
    }
    latestAnalysis = normalizeRestoredAnalysis(data.latestAnalysis);
  }

  // Ensure consistency: if latestAnalysis exists without originalAnalysis, use latest as original
  if (latestAnalysis && !originalAnalysis) {
    originalAnalysis = latestAnalysis;
  }

  return {
    state: {
      draftText: data.draftText.slice(0, MAX_REQUEST_LENGTH + 200),
      originalAnalysis,
      latestAnalysis,
      clarificationAnswers: data.clarificationAnswers as Record<string, ClarificationAnswer>,
      clarificationHistory: data.clarificationHistory as ClarificationRoundSnapshot[],
      customBriefText: data.customBriefText,
      savedAt: data.savedAt,
    },
    recoveredFromCorruption: false,
  };
}

export function loadProjectStateFromStorage(): StorageLoadResult {
  if (typeof window === 'undefined') {
    return { state: null, recoveredFromCorruption: false };
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_PROJECT_KEY);
    if (raw !== null) {
      const result = parseStoredProjectState(raw);
      if (result.recoveredFromCorruption) {
        try {
          window.localStorage.removeItem(STORAGE_PROJECT_KEY);
        } catch {
          // Ignore storage cleanup errors
        }
      }
      return result;
    }

    // Graceful migration from legacy Round 2 draft key if present
    const legacyDraft = window.localStorage.getItem(LEGACY_DRAFT_KEY);
    if (legacyDraft && legacyDraft.trim().length > 0) {
      return {
        state: {
          draftText: legacyDraft.slice(0, MAX_REQUEST_LENGTH + 200),
          originalAnalysis: null,
          latestAnalysis: null,
          clarificationAnswers: {},
          clarificationHistory: [],
          customBriefText: null,
          savedAt: new Date().toISOString(),
        },
        recoveredFromCorruption: false,
      };
    }
  } catch {
    return { state: null, recoveredFromCorruption: false };
  }

  return { state: null, recoveredFromCorruption: false };
}

export function saveProjectStateToStorage(state: Omit<HydratedProjectState, 'savedAt'>): boolean {
  if (typeof window === 'undefined') return false;

  const isEmpty =
    state.draftText.trim().length === 0 &&
    state.originalAnalysis === null &&
    state.latestAnalysis === null &&
    Object.keys(state.clarificationAnswers).length === 0 &&
    state.clarificationHistory.length === 0 &&
    state.customBriefText === null;

  try {
    if (isEmpty) {
      window.localStorage.removeItem(STORAGE_PROJECT_KEY);
      window.localStorage.removeItem(LEGACY_DRAFT_KEY);
      return true;
    }

    const payload = {
      version: STORAGE_SCHEMA_VERSION,
      savedAt: new Date().toISOString(),
      draftText: state.draftText.slice(0, MAX_REQUEST_LENGTH + 200),
      originalAnalysis: state.originalAnalysis,
      latestAnalysis: state.latestAnalysis,
      clarificationAnswers: state.clarificationAnswers,
      clarificationHistory: state.clarificationHistory.slice(-25),
      customBriefText: state.customBriefText,
    };

    window.localStorage.setItem(STORAGE_PROJECT_KEY, JSON.stringify(payload));
    window.localStorage.removeItem(LEGACY_DRAFT_KEY);
    return true;
  } catch {
    // Handle QuotaExceededError or private-mode restrictions gracefully
    return false;
  }
}

export function clearProjectStateFromStorage(includeTheme = false): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(STORAGE_PROJECT_KEY);
    window.localStorage.removeItem(LEGACY_DRAFT_KEY);
    if (includeTheme) {
      window.localStorage.removeItem(STORAGE_THEME_KEY);
    }
  } catch {
    // Ignore storage removal errors
  }
}

export function hasAnySavedLocalData(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return Boolean(
      window.localStorage.getItem(STORAGE_PROJECT_KEY) ||
        window.localStorage.getItem(LEGACY_DRAFT_KEY) ||
        window.localStorage.getItem(STORAGE_THEME_KEY)
    );
  } catch {
    return false;
  }
}
