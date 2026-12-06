import { z } from 'zod';

export const MIN_REQUEST_LENGTH = 15;
export const MAX_REQUEST_LENGTH = 8000;

export const BRIEF_AREAS = [
  'Goal & Audience',
  'Pages & Screens',
  'Features & Functionality',
  'Content & Assets',
  'Visual Design',
  'Tech & Hosting',
  'Timeline & Deadlines',
  'Budget & Acceptance',
] as const;

export const AnalyzeRequestSchema = z.object({
  requestText: z
    .string({ error: 'Please paste a client project request to analyze.' })
    .transform((v) => v.trim())
    .refine((v) => v.length > 0, {
      message: 'Please enter a client project request before starting analysis.',
    })
    .refine((v) => v.length >= MIN_REQUEST_LENGTH, {
      message: `Please provide at least ${MIN_REQUEST_LENGTH} characters so BriefReady has enough context to analyze.`,
    })
    .refine((v) => v.length <= MAX_REQUEST_LENGTH, {
      message: `Request text exceeds the ${MAX_REQUEST_LENGTH.toLocaleString()}-character limit. Please shorten the request and try again.`,
    }),
});

export const PrioritySchema = z.enum(['High', 'Medium', 'Low']);

export const RawConfirmedRequirementSchema = z.object({
  title: z.string().min(2).max(160),
  description: z.string().min(4).max(500),
  category: z.string().min(2).max(80),
  supportingQuote: z.string().min(2).max(400),
  isExclusion: z.boolean().optional().default(false),
});

export const RawUnclearRequirementSchema = z.object({
  title: z.string().min(2).max(160),
  supportingQuote: z.string().min(2).max(400),
  explanation: z.string().min(5).max(500),
  suggestedQuestion: z.string().min(5).max(300),
  category: z.string().min(2).max(80),
});

export const RawMissingInformationSchema = z.object({
  title: z.string().min(2).max(160),
  category: z.string().min(2).max(80),
  whyItMatters: z.string().min(5).max(400),
  suggestedQuestion: z.string().min(5).max(300),
  priority: PrioritySchema,
});

export const RawClientQuestionSchema = z.object({
  question: z.string().min(5).max(350),
  priority: PrioritySchema,
  relatedTopic: z.string().min(2).max(160),
  whyItMatters: z.string().min(5).max(350),
});

export const RawDeliverableSchema = z.object({
  name: z.string().min(2).max(160),
  description: z.string().min(4).max(350),
  status: z.enum(['confirmed', 'proposed']),
  supportingEvidence: z.string().max(400).nullable().optional().default(null),
});

export const RawGeminiExtractionSchema = z.object({
  projectTitle: z.string().min(2).max(140),
  projectOverview: z.string().min(10).max(1000),
  objectives: z.array(z.string().min(3).max(260)).min(1).max(8),
  confirmedRequirements: z.array(RawConfirmedRequirementSchema).max(25),
  unclearRequirements: z.array(RawUnclearRequirementSchema).max(25),
  missingInformation: z.array(RawMissingInformationSchema).max(20),
  clientQuestions: z.array(RawClientQuestionSchema).min(1).max(20),
  deliverables: z.array(RawDeliverableSchema).min(1).max(20),
  constraints: z.array(z.string().min(2).max(260)).max(12),
  pendingDecisions: z.array(z.string().min(2).max(260)).max(15),
  recommendedNextSteps: z.array(z.string().min(4).max(300)).min(1).max(8),
});

export type RawGeminiExtraction = z.infer<typeof RawGeminiExtractionSchema>;

export const RawSemanticVerdictItemSchema = z.object({
  id: z.string().min(1),
  verdict: z.enum(['supports', 'does_not_support', 'ambiguous']),
  reason: z.string().min(3).max(300),
});

export const RawSemanticReviewSchema = z.object({
  reviews: z.array(RawSemanticVerdictItemSchema),
});

export type RawSemanticReview = z.infer<typeof RawSemanticReviewSchema>;
