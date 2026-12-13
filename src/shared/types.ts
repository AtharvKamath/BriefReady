export type PriorityLevel = 'High' | 'Medium' | 'Low';

export type BriefArea =
  | 'Goal & Audience'
  | 'Pages & Screens'
  | 'Features & Functionality'
  | 'Content & Assets'
  | 'Visual Design'
  | 'Tech & Hosting'
  | 'Timeline & Deadlines'
  | 'Budget & Acceptance';

export type EvidenceSource = 'original_request' | 'clarification_answer' | 'user_edited';

export interface QuoteVerification {
  matchType: 'exact' | 'normalized' | 'unverified';
  originalQuote: string;
  matchedText: string | null;
  startOffset: number | null;
  endOffset: number | null;
  source?: EvidenceSource;
  sourceId?: string;
  sourceQuestionId?: string;
  relatedRequirementId?: string;
}

export interface SemanticCheckResult {
  verdict: 'supports' | 'does_not_support' | 'ambiguous' | 'skipped' | 'failed';
  reason: string;
}

export interface ConfirmedRequirement {
  id: string;
  stableId?: string;
  title: string;
  description: string;
  category: BriefArea | string;
  supportingQuote: string;
  quoteVerification: QuoteVerification;
  evidenceSource?: EvidenceSource;
  evidenceQuestionId?: string;
  evidenceAnswerId?: string;
  historicalEvidence?: RiskEvidenceItem[];
  isExclusion: boolean;
  constraintKind?: 'exclusion' | 'constraint';
  semanticCheck: SemanticCheckResult;
  needsHumanReview: boolean;
  reviewNote?: string;
  userEdited?: boolean;
}

export interface UnclearRequirement {
  id: string;
  stableId?: string;
  title: string;
  supportingQuote: string;
  quoteVerification: QuoteVerification;
  evidenceSource?: EvidenceSource;
  evidenceQuestionId?: string;
  evidenceAnswerId?: string;
  historicalEvidence?: RiskEvidenceItem[];
  explanation: string;
  suggestedQuestion: string;
  category: BriefArea | string;
  downgradedFromConfirmed?: boolean;
  downgradeReason?: string;
  cueTags?: string[];
  needsHumanReview?: boolean;
  userEdited?: boolean;
}

export interface MissingInformation {
  id: string;
  stableId?: string;
  title: string;
  category: BriefArea | string;
  whyItMatters: string;
  suggestedQuestion: string;
  priority: PriorityLevel;
}

export interface ClientQuestion {
  id: string;
  stableId?: string;
  question: string;
  priority: PriorityLevel;
  relatedItemIds: string[];
  relatedRequirementStableIds?: string[];
  relatedTopic: string;
  whyItMatters: string;
  sourceType?: 'requirement' | 'risk';
  relatedRiskId?: string;
  relatedRiskIds?: string[];
  relatedRiskStableIds?: string[];
  decisionKey?: string;
  answerType?: 'text' | 'yes_no' | 'choice';
  suggestedChoices?: string[];
  userEdited?: boolean;
}

export type DeliverableStatus = 'confirmed' | 'proposed';

export interface DeliverableItem {
  id: string;
  stableId?: string;
  name: string;
  description: string;
  status: DeliverableStatus;
  linkedRequirementIds: string[];
  linkedStableIds?: string[];
  supportingEvidence: string | null;
  evidenceSource?: EvidenceSource;
  evidenceQuestionId?: string;
  evidenceVerified: boolean;
  checked: boolean;
  userEdited?: boolean;
  userAdded?: boolean;
}

export interface ValidationWarning {
  id: string;
  gate: 'gate1' | 'gate2' | 'gate3' | 'gate4' | 'input' | 'risk';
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

// ==================================================
// ROUND 3: SCOPE-RISK & CONTRADICTION DETECTION
// ==================================================

export type RiskCategory =
  | 'Contradictory Requirements'
  | 'Scope Creep Risks'
  | 'Budget & Scope Risks'
  | 'Timeline & Scope Risks'
  | 'Dependency Risks'
  | 'Privacy & Security Risks';

export type RiskSeverity = 'High' | 'Medium' | 'Low';

export type RiskStatus = 'Open' | 'Needs Clarification' | 'Resolved';

export type DependencyResolutionState =
  | 'unresolved'
  | 'decision_resolved_dependency_pending'
  | 'resolved';

export interface RiskEvidenceItem {
  quote: string;
  source: EvidenceSource;
  sourceId?: string;
  sourceQuestionId?: string;
  sourceQuestionStableId?: string;
  answerId?: string;
  relatedRequirementId?: string;
  matchType: 'exact' | 'normalized' | 'unverified';
  startOffset: number | null;
  endOffset: number | null;
}

export interface ProjectRiskItem {
  id: string;
  stableId?: string;
  title: string;
  category: RiskCategory;
  severity: RiskSeverity;
  status: RiskStatus;
  dependencyState?: DependencyResolutionState;
  relatedRequirements: string[];
  relatedRequirementIds?: string[];
  relatedRequirementStableIds?: string[];
  relatedQuestionIds?: string[];
  relatedQuestionStableIds?: string[];
  resolutionAnswerIds?: string[];
  resolutionQuestionIds?: string[];
  supportingEvidence: RiskEvidenceItem[];
  explanation: string;
  originalExplanation?: string;
  potentialImpact: string;
  recommendedResolution: string;
  clarificationQuestion: string;
  resolutionNote?: string;
  outstandingDependencyNote?: string;
}

// ==================================================
// ROUND 3: INTERACTIVE CLARIFICATION WORKSPACE
// ==================================================

export type ClarificationAnswerStatus =
  | 'unanswered'
  | 'answered'
  | 'not_decided'
  | 'skipped';

export interface ClarificationAnswer {
  answerId?: string;
  questionId: string;
  questionStableId?: string;
  questionText: string;
  relatedTopic: string;
  decisionKey?: string;
  relatedRiskId?: string;
  relatedRiskIds?: string[];
  relatedRiskStableIds?: string[];
  roundNumber?: number;
  status: ClarificationAnswerStatus;
  answerText: string;
  updatedAt: string;
}

export interface ClarificationAnswerTrace {
  answerId?: string;
  questionId: string;
  questionStableId?: string;
  questionText: string;
  relatedTopic: string;
  answerText: string;
  roundNumber?: number;
  status: ClarificationAnswerStatus;
  outcome: 'confirmed' | 'exclusion' | 'still_unclear' | 'conflict' | 'deferred';
  linkedRequirementIds: string[];
  linkedRequirementStableIds?: string[];
  linkedRiskIds: string[];
  linkedRiskStableIds?: string[];
  note: string;
}

export interface AnalysisComparisonSummary {
  originalReadinessScore: number;
  updatedReadinessScore: number;
  readinessDelta: number;
  originalCounts: {
    confirmed: number;
    unclear: number;
    missing: number;
    openRisks: number;
  };
  updatedCounts: {
    confirmed: number;
    unclear: number;
    missing: number;
    openRisks: number;
  };
  answeredQuestionCount: number;
  notDecidedCount: number;
  skippedCount: number;
  newlyConfirmed: string[];
  resolvedAmbiguities: string[];
  newlyIntroduced?: string[];
  remainingMissing: string[];
  movedToUnclear?: string[];
  changedConstraints?: string[];
  resolvedContradictions?: string[];
  changedOrConflicting: string[];
  newlyIdentifiedRisks?: string[];
  resolvedRisks: string[];
}

export interface ClarificationRoundSnapshot {
  cycleId?: string;
  roundNumber: number;
  submittedAt: string;
  answers: ClarificationAnswer[];
  readinessScoreAfter: number;
  confirmedCountAfter: number;
  unclearCountAfter: number;
  missingCountAfter: number;
  openRisksAfter: number;
}

export type AnalysisMode = 'gemini-live' | 'rule-based-fallback';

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
  risks?: ProjectRiskItem[];
  riskAssessmentMode?: 'gemini-live' | 'rule-based-limited';
  clarificationRound?: number;
  nextQuestionNumber?: number;
  clarificationSummary?: string[];
  clarificationTrace?: ClarificationAnswerTrace[];
  appliedClarificationAnswers?: ClarificationAnswer[];
  comparisonFromPrevious?: AnalysisComparisonSummary | null;
  analysisMode: AnalysisMode;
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
    | 'INVALID_INPUT'
    | 'VALIDATION_ERROR'
    | 'RATE_LIMITED'
    | 'AI_NOT_CONFIGURED'
    | 'AI_AUTH_ERROR'
    | 'AI_QUOTA_EXCEEDED'
    | 'AI_DAILY_QUOTA_EXCEEDED'
    | 'AI_RATE_LIMITED'
    | 'AI_MODEL_UNAVAILABLE'
    | 'AI_SCHEMA_INVALID'
    | 'AI_TIMEOUT'
    | 'AI_UNAVAILABLE'
    | 'INTERNAL_ERROR';
  retryable: boolean;
  details?: string;
  retryAfterSeconds?: number;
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
  model?: string;
  verifiedAt: string | null;
  timestamp: string;
}

export interface SampleRequestItem {
  id: string;
  title: string;
  category: string;
  difficulty: 'Very Vague' | 'Moderate' | 'Negation & Conditional' | 'Detailed';
  summary: string;
  requestText: string;
}
