export type PriorityLevel = 'High' | 'Medium' | 'Low';

export type QuoteMatchType = 'exact' | 'normalized' | 'unverified';

export type BriefArea =
  | 'Goal & Audience'
  | 'Pages & Screens'
  | 'Features & Functionality'
  | 'Content & Assets'
  | 'Visual Design'
  | 'Tech & Hosting'
  | 'Timeline & Deadlines'
  | 'Budget & Acceptance';

export interface QuoteVerification {
  matchType: QuoteMatchType;
  originalQuote: string;
  matchedText: string | null;
  startOffset: number | null;
  endOffset: number | null;
}

export type SemanticVerdict = 'supports' | 'does_not_support' | 'ambiguous' | 'skipped' | 'failed';

export interface SemanticCheckInfo {
  verdict: SemanticVerdict;
  reason: string;
}

export interface ConfirmedRequirement {
  id: string;
  title: string;
  description: string;
  category: BriefArea | string;
  supportingQuote: string;
  quoteVerification: QuoteVerification;
  isExclusion: boolean;
  constraintKind?: 'exclusion' | 'constraint';
  semanticCheck: SemanticCheckInfo;
  needsHumanReview: boolean;
  reviewNote?: string;
  userEdited?: boolean;
}

export interface UnclearRequirement {
  id: string;
  title: string;
  supportingQuote: string;
  quoteVerification: QuoteVerification;
  explanation: string;
  suggestedQuestion: string;
  category: BriefArea | string;
  downgradedFromConfirmed?: boolean;
  downgradeReason?: string;
  cueTags?: string[];
  needsHumanReview: boolean;
  userEdited?: boolean;
}

export interface MissingInformation {
  id: string;
  title: string;
  category: BriefArea | string;
  whyItMatters: string;
  suggestedQuestion: string;
  priority: PriorityLevel;
  userEdited?: boolean;
}

export interface ClientQuestion {
  id: string;
  question: string;
  priority: PriorityLevel;
  relatedItemIds: string[];
  relatedTopic: string;
  whyItMatters: string;
  userEdited?: boolean;
}

export type DeliverableStatus = 'confirmed' | 'proposed';

export interface DeliverableItem {
  id: string;
  name: string;
  description: string;
  status: DeliverableStatus;
  linkedRequirementIds: string[];
  supportingEvidence: string | null;
  evidenceVerified: boolean;
  checked: boolean;
  userAdded?: boolean;
  userEdited?: boolean;
}

export interface ValidationWarning {
  id: string;
  gate: 'input' | 'gate1' | 'gate2' | 'gate3' | 'gate4';
  severity: 'info' | 'warning';
  message: string;
}

export interface ReadinessScore {
  score: number;
  confirmedCount: number;
  unclearCount: number;
  missingCount: number;
  totalCount: number;
  statusLabel: string;
  statusBand: 'critical' | 'moderate' | 'good' | 'high';
  formulaText: string;
  disclaimer: string;
}

export interface TrustGateSummary {
  gate1SchemaValid: boolean;
  gate2ExactMatches: number;
  gate2NormalizedMatches: number;
  gate2UnverifiedCount: number;
  gate3DowngradedCount: number;
  gate3ExclusionsDetected: number;
  gate4Ran: boolean;
  gate4PassedCount: number;
  gate4DowngradedCount: number;
  modelCallsUsed: number;
}

export type AiConnectionStatus =
  | 'connected'
  | 'quota_exceeded'
  | 'config_required'
  | 'unavailable';

export interface BriefAnalysis {
  projectTitle: string;
  projectOverview: string;
  originalRequest: string;
  objectives: string[];
  confirmedRequirements: ConfirmedRequirement[];
  unclearRequirements: UnclearRequirement[];
  missingInformation: MissingInformation[];
  clientQuestions: ClientQuestion[];
  deliverables: DeliverableItem[];
  constraints: string[];
  pendingDecisions: string[];
  readinessScore: ReadinessScore;
  recommendedNextSteps: string[];
  analysisMode: 'gemini-live' | 'rule-based-fallback';
  fallbackLabel?: string;
  fallbackReason?: string;
  modelUsed: string;
  reviewStatus: 'ai-draft' | 'user-reviewed';
  analyzedAt: string;
  validationWarnings: ValidationWarning[];
  trustGateSummary: TrustGateSummary;
}

export interface ApiErrorPayload {
  error: string;
  code:
    | 'VALIDATION_ERROR'
    | 'RATE_LIMITED'
    | 'AI_UNAVAILABLE'
    | 'AI_TIMEOUT'
    | 'AI_SCHEMA_INVALID'
    | 'AI_QUOTA_EXCEEDED'
    | 'AI_DAILY_QUOTA_EXCEEDED'
    | 'AI_RATE_LIMITED'
    | 'AI_MODEL_UNAVAILABLE'
    | 'AI_AUTH_ERROR'
    | 'INTERNAL_ERROR';
  retryable: boolean;
  retryAfterSeconds?: number;
  details?: string;
}

export interface HealthResponse {
  status: 'ok';
  service: string;
  version: string;
  aiConfigured: boolean;
  connectionStatus: AiConnectionStatus;
  connectionLabel: string;
  connectionDetail: string;
  activeModel: string;
  fallbackModels: string[];
  model: string;
  verifiedAt: string | null;
  timestamp: string;
}
