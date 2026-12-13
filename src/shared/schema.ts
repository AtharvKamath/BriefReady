import { z } from 'zod';

export const MIN_REQUEST_LENGTH = 20;
export const MAX_REQUEST_LENGTH = 5000;
export const MAX_CLARIFICATION_ANSWER_LENGTH = 1500;
export const MAX_CLARIFICATION_ANSWERS = 60;
export const STORAGE_SCHEMA_VERSION = 3;

export const AnalyzeRequestSchema = z.object({
  requestText: z
    .string({ message: 'Please paste a project request before analyzing.' })
    .transform((val) => val.trim())
    .refine((val) => val.length > 0, {
      message: 'Project request cannot be empty. Please paste a client message or project description.',
    })
    .refine((val) => val.length >= MIN_REQUEST_LENGTH, {
      message: `Project request is too short (minimum ${MIN_REQUEST_LENGTH} characters). Add a little more context so BriefReady can analyze it accurately.`,
    })
    .refine((val) => val.length <= MAX_REQUEST_LENGTH, {
      message: `Project request exceeds the ${MAX_REQUEST_LENGTH}-character limit. Please shorten or summarize the message.`,
    }),
});

export const PriorityEnum = z.enum(['High', 'Medium', 'Low']);

export const RiskCategoryEnum = z.enum([
  'Contradictory Requirements',
  'Scope Creep Risks',
  'Budget & Scope Risks',
  'Timeline & Scope Risks',
  'Dependency Risks',
  'Privacy & Security Risks',
]);

export const RiskSeverityEnum = z.enum(['High', 'Medium', 'Low']);
export const RiskStatusEnum = z.enum(['Open', 'Needs Clarification', 'Resolved']);

export const RawConfirmedRequirementSchema = z.object({
  title: z.string().min(2).max(160),
  description: z.string().min(4).max(500),
  category: z.string().min(2).max(60),
  supportingQuote: z.string().min(2).max(400),
  isExclusion: z.boolean().optional().default(false),
  evidenceSource: z.enum(['original_request', 'clarification_answer']).optional(),
  evidenceQuestionId: z.string().max(24).optional().nullable(),
});

export const RawUnclearRequirementSchema = z.object({
  title: z.string().min(2).max(160),
  supportingQuote: z.string().min(2).max(400),
  explanation: z.string().min(4).max(500),
  suggestedQuestion: z.string().min(5).max(320),
  category: z.string().min(2).max(60),
  evidenceSource: z.enum(['original_request', 'clarification_answer']).optional(),
  evidenceQuestionId: z.string().max(24).optional().nullable(),
});

export const RawMissingInformationSchema = z.object({
  title: z.string().min(2).max(160),
  category: z.string().min(2).max(60),
  whyItMatters: z.string().min(4).max(400),
  suggestedQuestion: z.string().min(5).max(320),
  priority: PriorityEnum,
});

export const RawClientQuestionSchema = z.object({
  question: z.string().min(5).max(360),
  priority: PriorityEnum,
  relatedTopic: z.string().min(2).max(120),
  whyItMatters: z.string().min(4).max(350),
});

export const RawDeliverableSchema = z.object({
  name: z.string().min(2).max(160),
  description: z.string().min(4).max(400),
  status: z.enum(['confirmed', 'proposed']),
  supportingEvidence: z.string().max(350).nullable().optional(),
});

export const RawProjectRiskSchema = z.object({
  title: z.string().min(3).max(180),
  category: RiskCategoryEnum,
  severity: RiskSeverityEnum,
  status: RiskStatusEnum.optional().default('Needs Clarification'),
  relatedRequirements: z.array(z.string().min(1).max(140)).max(6).optional().default([]),
  supportingQuotes: z.array(z.string().min(2).max(400)).max(4).optional().default([]),
  explanation: z.string().min(6).max(500),
  potentialImpact: z.string().min(4).max(350),
  recommendedResolution: z.string().min(4).max(350),
  clarificationQuestion: z.string().min(5).max(320),
});

export const RawGeminiExtractionSchema = z.object({
  projectTitle: z.string().min(2).max(140),
  projectOverview: z.string().min(10).max(900),
  objectives: z.array(z.string().min(3).max(300)).min(1).max(8),
  confirmedRequirements: z.array(RawConfirmedRequirementSchema).max(25),
  unclearRequirements: z.array(RawUnclearRequirementSchema).max(25),
  missingInformation: z.array(RawMissingInformationSchema).max(18),
  clientQuestions: z.array(RawClientQuestionSchema).max(20),
  deliverables: z.array(RawDeliverableSchema).min(1).max(20),
  constraints: z.array(z.string().min(2).max(300)).max(14),
  pendingDecisions: z.array(z.string().min(2).max(300)).max(16),
  recommendedNextSteps: z.array(z.string().min(3).max(300)).min(1).max(8),
  risks: z.array(RawProjectRiskSchema).max(12).optional(),
});

export type RawGeminiExtraction = z.infer<typeof RawGeminiExtractionSchema>;
export type RawProjectRisk = z.infer<typeof RawProjectRiskSchema>;

export const RawSemanticReviewSchema = z.object({
  reviews: z.array(
    z.object({
      id: z.string().min(1).max(20),
      verdict: z.enum(['supports', 'does_not_support', 'ambiguous']),
      reason: z.string().min(3).max(300),
    })
  ),
});

export type RawSemanticReview = z.infer<typeof RawSemanticReviewSchema>;

// ==================================================
// ROUND 3: CLARIFICATION RE-ANALYSIS REQUEST SCHEMA
// ==================================================

export const ClarificationAnswerInputSchema = z.object({
  answerId: z.string().trim().max(64).optional(),
  questionId: z.string().trim().min(1).max(24),
  questionStableId: z.string().trim().max(64).optional(),
  questionText: z.string().trim().min(3).max(400),
  relatedTopic: z.string().trim().min(1).max(160),
  decisionKey: z.string().trim().max(80).optional(),
  relatedRiskId: z.string().trim().max(24).optional(),
  relatedRiskIds: z.array(z.string().trim().max(24)).max(10).optional(),
  relatedRiskStableIds: z.array(z.string().trim().max(64)).max(10).optional(),
  roundNumber: z.number().int().min(1).max(25).optional(),
  status: z.enum(['unanswered', 'answered', 'not_decided', 'skipped']),
  answerText: z
    .string()
    .max(MAX_CLARIFICATION_ANSWER_LENGTH, {
      message: `Each clarification answer must be ${MAX_CLARIFICATION_ANSWER_LENGTH} characters or fewer.`,
    })
    .transform((v) => v.trim()),
  updatedAt: z.string().max(64).optional().default(''),
});

const StoredEvidenceItemSchema = z.object({
  quote: z.string().max(500),
  source: z.enum(['original_request', 'clarification_answer', 'user_edited']),
  sourceId: z.string().max(64).optional(),
  sourceQuestionId: z.string().max(24).optional(),
  sourceQuestionStableId: z.string().max(64).optional(),
  answerId: z.string().max(64).optional(),
  relatedRequirementId: z.string().max(24).optional(),
  matchType: z.enum(['exact', 'normalized', 'unverified']),
  startOffset: z.number().int().nullable(),
  endOffset: z.number().int().nullable(),
});

export const PreviousRequirementRefSchema = z.object({
  id: z.string().max(24),
  stableId: z.string().max(64).optional(),
  title: z.string().max(200),
  category: z.string().max(80).optional(),
  status: z.enum(['confirmed', 'unclear', 'missing']),
  isExclusion: z.boolean().optional(),
  constraintKind: z.enum(['exclusion', 'constraint']).optional(),
  description: z.string().max(600).optional(),
  supportingQuote: z.string().max(500).optional(),
  matchType: z.enum(['exact', 'normalized', 'unverified']).optional(),
  startOffset: z.number().int().nullable().optional(),
  endOffset: z.number().int().nullable().optional(),
  evidenceSource: z.enum(['original_request', 'clarification_answer', 'user_edited']).optional(),
  evidenceQuestionId: z.string().max(24).optional(),
  evidenceAnswerId: z.string().max(64).optional(),
  historicalEvidence: z.array(StoredEvidenceItemSchema).max(6).optional(),
  explanation: z.string().max(600).optional(),
  whyItMatters: z.string().max(500).optional(),
  suggestedQuestion: z.string().max(400).optional(),
  priority: PriorityEnum.optional(),
  cueTags: z.array(z.string().max(60)).max(8).optional(),
  downgradedFromConfirmed: z.boolean().optional(),
  downgradeReason: z.string().max(300).optional(),
});

export const PreviousQuestionRefSchema = z.object({
  id: z.string().max(24),
  stableId: z.string().max(64).optional(),
  decisionKey: z.string().max(80).optional(),
  question: z.string().max(400),
  relatedTopic: z.string().max(180),
  priority: PriorityEnum,
  whyItMatters: z.string().max(400).optional(),
  relatedItemIds: z.array(z.string().max(24)).max(10).optional(),
  relatedRequirementStableIds: z.array(z.string().max(64)).max(10).optional(),
  relatedRiskIds: z.array(z.string().max(24)).max(10).optional(),
  relatedRiskStableIds: z.array(z.string().max(64)).max(10).optional(),
  sourceType: z.enum(['requirement', 'risk']).optional(),
});

export const PreviousRiskRefSchema = z.object({
  id: z.string().max(24),
  stableId: z.string().max(64).optional(),
  title: z.string().max(200),
  category: RiskCategoryEnum,
  status: RiskStatusEnum,
  dependencyState: z
    .enum(['unresolved', 'decision_resolved_dependency_pending', 'resolved'])
    .optional(),
});

export const ReanalyzeRequestSchema = z
  .object({
    originalRequest: AnalyzeRequestSchema.shape.requestText,
    clarificationRound: z.number().int().min(1).max(25).optional().default(1),
    previousSummary: z
      .object({
        projectTitle: z.string().max(180).optional(),
        confirmedTitles: z.array(z.string().max(200)).max(30).optional().default([]),
        unclearTitles: z.array(z.string().max(200)).max(30).optional().default([]),
        missingTitles: z.array(z.string().max(200)).max(25).optional().default([]),
        openRiskTitles: z.array(z.string().max(200)).max(15).optional().default([]),
        previousRequirements: z.array(PreviousRequirementRefSchema).max(80).optional().default([]),
        previousRisks: z.array(PreviousRiskRefSchema).max(20).optional().default([]),
        previousQuestions: z.array(PreviousQuestionRefSchema).max(40).optional().default([]),
        nextQuestionNumber: z.number().int().min(1).max(500).optional(),
        usedQuestionIds: z.array(z.string().max(24)).max(120).optional().default([]),
        previousConstraints: z.array(z.string().max(350)).max(20).optional().default([]),
        previousPendingDecisions: z.array(z.string().max(350)).max(25).optional().default([]),
      })
      .optional(),
    priorAnswers: z
      .array(ClarificationAnswerInputSchema)
      .max(MAX_CLARIFICATION_ANSWERS)
      .optional()
      .default([]),
    answers: z
      .array(ClarificationAnswerInputSchema)
      .max(MAX_CLARIFICATION_ANSWERS, {
        message: `Maximum ${MAX_CLARIFICATION_ANSWERS} clarification answers allowed per submission.`,
      }),
  })
  .refine(
    (data) =>
      data.answers.some((a) => a.status === 'answered' && a.answerText.trim().length > 0),
    {
      message:
        'Please answer at least one clarification question before updating requirements and regenerating the brief.',
      path: ['answers'],
    }
  );

export type ReanalyzeRequestPayload = z.infer<typeof ReanalyzeRequestSchema>;

// ==================================================
// ROUND 3: VERSIONED LOCAL RECOVERY STORAGE SCHEMA
// ==================================================

const LooseRecordSchema = z.record(z.string(), z.unknown());

export const StoredProjectStateSchema = z.object({
  version: z.literal(STORAGE_SCHEMA_VERSION),
  savedAt: z.string().min(8).max(64),
  draftText: z.string().max(MAX_REQUEST_LENGTH + 200),
  originalAnalysis: LooseRecordSchema.nullable(),
  latestAnalysis: LooseRecordSchema.nullable(),
  clarificationAnswers: z.record(z.string(), ClarificationAnswerInputSchema).default({}),
  clarificationHistory: z
    .array(
      z.object({
        cycleId: z.string().max(40).optional(),
        roundNumber: z.number().int().min(1),
        submittedAt: z.string(),
        answers: z.array(ClarificationAnswerInputSchema),
        readinessScoreAfter: z.number().min(0).max(100),
        confirmedCountAfter: z.number().int().min(0),
        unclearCountAfter: z.number().int().min(0),
        missingCountAfter: z.number().int().min(0),
        openRisksAfter: z.number().int().min(0),
      })
    )
    .max(25)
    .default([]),
  customBriefText: z.string().max(40_000).nullable().default(null),
});

export type StoredProjectState = z.infer<typeof StoredProjectStateSchema>;
