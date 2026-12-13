import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  classifyQuestionDecisionKey,
  deduplicateClientQuestions,
  formatBriefToMarkdown,
  isDirectBudgetAmountOrRangeQuestion,
  reconcileDeliverables,
  validateCrossReferencesAndConsistency,
} from './verification.ts';
import { analyzeRequestRuleBased } from './ruleBasedFallback.ts';
import { reanalyzeRequestRuleBased } from './clarification.ts';
import {
  extractReviewerEditDelta,
  generateProjectBriefPdfBytes,
  preparePdfExportModel,
} from '../utils/pdfExport.ts';
import type {
  BriefAnalysis,
  ConfirmedRequirement,
  DeliverableItem,
  EvidenceSource,
  QuoteVerification,
  RiskEvidenceItem,
  UnclearRequirement,
} from './types.ts';

function makeQuoteVerification(
  quote: string,
  matchType: 'exact' | 'normalized' | 'unverified' = 'exact',
  source: EvidenceSource = 'original_request',
  sourceQuestionId?: string
): QuoteVerification {
  return {
    matchType,
    originalQuote: quote,
    matchedText: matchType === 'unverified' ? null : quote,
    startOffset: matchType === 'unverified' ? null : 0,
    endOffset: matchType === 'unverified' ? null : quote.length,
    source,
    sourceQuestionId,
  };
}

function makeConfirmed(
  overrides: Partial<ConfirmedRequirement> & Pick<ConfirmedRequirement, 'id' | 'title' | 'description' | 'category' | 'supportingQuote'>
): ConfirmedRequirement {
  const source: EvidenceSource = overrides.evidenceSource ?? 'original_request';
  return {
    isExclusion: false,
    semanticCheck: { verdict: 'supports', reason: 'Verified test fixture.' },
    needsHumanReview: false,
    evidenceSource: source,
    quoteVerification: makeQuoteVerification(
      overrides.supportingQuote,
      'exact',
      source,
      overrides.evidenceQuestionId
    ),
    ...overrides,
  };
}

function makeUnclear(
  overrides: Partial<UnclearRequirement> & Pick<UnclearRequirement, 'id' | 'title' | 'explanation' | 'category' | 'supportingQuote'>
): UnclearRequirement {
  const source: EvidenceSource = overrides.evidenceSource ?? 'original_request';
  return {
    suggestedQuestion: `Could you clarify ${overrides.title}?`,
    evidenceSource: source,
    quoteVerification: makeQuoteVerification(
      overrides.supportingQuote,
      'exact',
      source,
      overrides.evidenceQuestionId
    ),
    ...overrides,
  };
}

function makeRiskEvidence(
  quote: string,
  source: EvidenceSource = 'clarification_answer',
  sourceQuestionId?: string,
  answerId?: string
): RiskEvidenceItem {
  return {
    quote,
    source,
    sourceQuestionId,
    answerId,
    matchType: 'exact',
    startOffset: 0,
    endOffset: quote.length,
  };
}

function makeBaseAnalysis(overrides: Partial<BriefAnalysis> = {}): BriefAnalysis {
  return {
    projectTitle: 'Bakery Website Development',
    projectOverview: 'Build a bakery storefront with catalogue, online cake ordering, and contact page.',
    originalRequest:
      'I need a bakery website with a product catalogue, online cake ordering, and a contact page. We have not finalized a payment method or budget yet.',
    objectives: ['Launch a bakery website for online cake orders'],
    confirmedRequirements: [],
    unclearRequirements: [],
    missingInformation: [],
    clientQuestions: [],
    deliverables: [],
    risks: [],
    constraints: [],
    pendingDecisions: [],
    recommendedNextSteps: ['Confirm budget and payment gateway with the client.'],
    readinessScore: {
      score: 0,
      statusLabel: 'Needs significant clarification',
      statusBand: 'critical',
      formulaText: '((0 + 0.5 × 0) / 0) × 100 = 0%',
      disclaimer: 'Draft readiness score based on extracted requirements.',
      confirmedCount: 0,
      unclearCount: 0,
      missingCount: 0,
      totalCount: 0,
    },
    trustGateSummary: {
      gate1SchemaValid: true,
      gate2ExactMatches: 0,
      gate2NormalizedMatches: 0,
      gate2UnverifiedCount: 0,
      gate3DowngradedCount: 0,
      gate3ExclusionsDetected: 0,
      gate4Ran: true,
      gate4PassedCount: 0,
      gate4DowngradedCount: 0,
      modelCallsUsed: 1,
    },
    analysisMode: 'gemini-live',
    riskAssessmentMode: 'gemini-live',
    modelUsed: 'gemini-3.1-flash-lite',
    analyzedAt: '2026-12-12T10:00:00.000Z',
    clarificationRound: 1,
    reviewStatus: 'ai-draft',
    validationWarnings: [],
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// REL-01: Duplicate Budget across Unclear (U1) and Missing (M5) -> 50% readiness
// ---------------------------------------------------------------------------
test('REL-01: Deduplicates Budget appearing in both Unclear (U1) and Missing (M5), preserving U1 evidence and recalculating 50% readiness', () => {
  const analysis = makeBaseAnalysis({
    confirmedRequirements: [
      makeConfirmed({
        id: 'C1',
        stableId: 'req_cat',
        title: 'Product Catalogue',
        description: 'Display bakery products.',
        category: 'Features & Functionality',
        supportingQuote: 'product catalogue',
      }),
      makeConfirmed({
        id: 'C2',
        stableId: 'req_order',
        title: 'Online Ordering',
        description: 'Enable online cake ordering.',
        category: 'Features & Functionality',
        supportingQuote: 'online cake ordering',
      }),
      makeConfirmed({
        id: 'C3',
        stableId: 'req_contact',
        title: 'Contact Page',
        description: 'Provide a bakery contact page.',
        category: 'Features & Functionality',
        supportingQuote: 'contact page',
      }),
      makeConfirmed({
        id: 'C4',
        stableId: 'req_pay_methods',
        title: 'Accepted Payment Methods',
        description: 'Support UPI and Cash on Delivery only.',
        category: 'Features & Functionality',
        supportingQuote: 'Accepted payment methods: UPI and Cash on Delivery only.',
        evidenceSource: 'clarification_answer',
        evidenceQuestionId: 'Q1',
        evidenceAnswerId: 'ans_q1',
      }),
    ],
    unclearRequirements: [
      makeUnclear({
        id: 'U1',
        stableId: 'req_budget_u1',
        title: 'Budget',
        explanation: 'The project budget has not been established.',
        category: 'Budget & Acceptance',
        supportingQuote: 'We have not finalized a payment method or budget yet.',
      }),
    ],
    missingInformation: [
      {
        id: 'M1',
        stableId: 'req_timeline',
        title: 'Timeline',
        category: 'Timeline & Deadlines',
        whyItMatters: 'Launch schedule drives milestones.',
        suggestedQuestion: 'What is the target project launch date?',
        priority: 'High',
      },
      {
        id: 'M2',
        stableId: 'req_audience',
        title: 'Target Audience',
        category: 'Goal & Audience',
        whyItMatters: 'Shapes UX and messaging.',
        suggestedQuestion: 'Who is the primary target audience?',
        priority: 'Medium',
      },
      {
        id: 'M3',
        stableId: 'req_gateway',
        title: 'Payment Gateway Selection',
        category: 'Tech & Hosting',
        whyItMatters: 'Needed to process UPI payments online.',
        suggestedQuestion: 'Which payment gateway will be used for UPI processing?',
        priority: 'High',
      },
      {
        id: 'M4',
        stableId: 'req_platform',
        title: 'E-commerce Platform',
        category: 'Tech & Hosting',
        whyItMatters: 'Determines architecture.',
        suggestedQuestion: 'Which e-commerce platform or technology stack should be used?',
        priority: 'High',
      },
      {
        id: 'M5',
        stableId: 'req_budget_dup',
        title: 'Budget',
        category: 'Budget & Acceptance',
        whyItMatters: 'Defines feasible scope.',
        suggestedQuestion: 'What is the approved project budget?',
        priority: 'High',
      },
    ],
    clientQuestions: [
      {
        id: 'Q2',
        question: 'What is the target project launch date?',
        priority: 'High',
        relatedItemIds: ['M1'],
        relatedTopic: 'Timeline',
        whyItMatters: 'Sets schedule.',
      },
      {
        id: 'Q3',
        question: 'What is the approved project budget?',
        priority: 'High',
        relatedItemIds: ['U1', 'M5'],
        relatedTopic: 'Budget',
        whyItMatters: 'Defines scope.',
      },
    ],
    pendingDecisions: [
      'Finalize project budget.',
      'Set project launch timeline.',
      'Select payment gateway provider.',
      'Select e-commerce platform or technology stack.',
    ],
  });

  const validated = validateCrossReferencesAndConsistency(analysis);

  assert.equal(validated.confirmedRequirements.length, 4);
  assert.equal(validated.unclearRequirements.length, 1);
  assert.equal(validated.unclearRequirements[0].title, 'Budget');
  assert.equal(validated.unclearRequirements[0].stableId, 'req_budget_u1');
  assert.equal(validated.missingInformation.length, 4);
  assert.ok(
    !validated.missingInformation.some((m) => /budget/i.test(m.title)),
    'Duplicate Budget entry must be removed from Missing Information when retained in Unclear'
  );
  // Exact deterministic formula: ((4 + 0.5 * 1) / (4 + 1 + 4)) * 100 = 50%
  assert.equal(validated.readinessScore.confirmedCount, 4);
  assert.equal(validated.readinessScore.unclearCount, 1);
  assert.equal(validated.readinessScore.missingCount, 4);
  assert.equal(validated.readinessScore.score, 50);

  // Budget pending decision & actionable question remain intact
  assert.ok(validated.pendingDecisions.some((p) => /budget/i.test(p)));
  assert.ok(validated.clientQuestions.some((q) => /budget/i.test(`${q.relatedTopic} ${q.question}`)));
});

// ---------------------------------------------------------------------------
// REL-02: Cross-classification semantic deduplication (Confirmed vs Missing & within lists)
// ---------------------------------------------------------------------------
test('REL-02: Deduplicates Confirmed vs Missing and duplicate internal Unclear/Missing entries while preserving strongest verified evidence', () => {
  const analysis = makeBaseAnalysis({
    confirmedRequirements: [
      makeConfirmed({
        id: 'C1',
        title: 'Project Budget',
        description: 'Approved budget cap is INR 40,000.',
        category: 'Budget & Acceptance',
        supportingQuote: 'Our approved budget is INR 40,000.',
        evidenceSource: 'clarification_answer',
        evidenceQuestionId: 'Q1',
      }),
    ],
    unclearRequirements: [
      makeUnclear({
        id: 'U1',
        title: 'Project Timeline',
        explanation: 'Timeline stated vaguely as soon.',
        category: 'Timeline & Deadlines',
        supportingQuote: 'Launch soon',
        quoteVerification: makeQuoteVerification('Launch soon', 'unverified'),
      }),
      makeUnclear({
        id: 'U2',
        title: 'Timeline',
        explanation: 'Delivery deadline is ambiguous.',
        category: 'Timeline & Deadlines',
        supportingQuote: 'need it ASAP',
      }),
    ],
    missingInformation: [
      {
        id: 'M1',
        title: 'Budget',
        category: 'Budget & Acceptance',
        whyItMatters: 'Controls cost.',
        suggestedQuestion: 'What is the budget?',
        priority: 'High',
      },
      {
        id: 'M2',
        title: 'Project Timeline',
        category: 'Timeline & Deadlines',
        whyItMatters: 'Controls schedule.',
        suggestedQuestion: 'When is launch?',
        priority: 'High',
      },
      {
        id: 'M3',
        title: 'Hosting Environment',
        category: 'Tech & Hosting',
        whyItMatters: 'Defines deployment target.',
        suggestedQuestion: 'Where should the app be hosted?',
        priority: 'Medium',
      },
      {
        id: 'M4',
        title: 'Deployment Hosting Platform',
        category: 'Tech & Hosting',
        whyItMatters: 'Defines cloud environment.',
        suggestedQuestion: 'Which hosting provider do you prefer?',
        priority: 'High',
      },
    ],
  });

  const validated = validateCrossReferencesAndConsistency(analysis);

  assert.equal(validated.confirmedRequirements.length, 1);
  assert.equal(validated.unclearRequirements.length, 1);
  assert.equal(
    validated.unclearRequirements[0].quoteVerification.matchType,
    'exact',
    'Stronger verified quote must be preserved when deduplicating Unclear requirements'
  );
  assert.equal(validated.missingInformation.length, 1);
  assert.match(validated.missingInformation[0].title, /hosting/i);
  assert.equal(
    validated.missingInformation[0].priority,
    'High',
    'Higher priority must be preserved when merging duplicate Missing items'
  );
  // 1 confirmed, 1 unclear, 1 missing -> (1 + 0.5) / 3 = 50%
  assert.equal(validated.readinessScore.score, 50);
});

// ---------------------------------------------------------------------------
// REL-03: Distinct payment-related decisions are NEVER merged
// ---------------------------------------------------------------------------
test('REL-03: Keeps Accepted Payment Methods (Confirmed), Payment Gateway Selection (Missing), and E-commerce Platform (Missing) strictly separate', () => {
  const analysis = makeBaseAnalysis({
    confirmedRequirements: [
      makeConfirmed({
        id: 'C1',
        title: 'Accepted Payment Methods',
        description: 'Support UPI and Cash on Delivery only.',
        category: 'Features & Functionality',
        supportingQuote: 'Accepted payment methods: UPI and Cash on Delivery only.',
        evidenceSource: 'clarification_answer',
        evidenceQuestionId: 'Q1',
      }),
    ],
    missingInformation: [
      {
        id: 'M1',
        title: 'Payment Gateway Selection',
        category: 'Tech & Hosting',
        whyItMatters: 'Required to integrate UPI processing.',
        suggestedQuestion: 'Which payment gateway will be used?',
        priority: 'High',
      },
      {
        id: 'M2',
        title: 'E-commerce Platform',
        category: 'Tech & Hosting',
        whyItMatters: 'Required to choose storefront stack.',
        suggestedQuestion: 'Which e-commerce platform or technology stack should be used?',
        priority: 'High',
      },
    ],
    risks: [
      {
        id: 'R1',
        category: 'Dependency Risks',
        severity: 'High',
        status: 'Needs Clarification',
        title: 'Unselected payment gateway dependency',
        explanation: 'No gateway selected yet.',
        potentialImpact: 'Blocks checkout integration.',
        recommendedResolution: 'Select a payment gateway.',
        clarificationQuestion: 'Which payment gateway will be used?',
        relatedRequirements: ['Payment Gateway Selection'],
        supportingEvidence: [
          makeRiskEvidence(
            'We have not selected a payment gateway or e-commerce platform yet.',
            'clarification_answer',
            'Q1'
          ),
        ],
      },
      {
        id: 'R2',
        category: 'Dependency Risks',
        severity: 'High',
        status: 'Needs Clarification',
        title: 'Unselected e-commerce platform dependency',
        explanation: 'No platform selected yet.',
        potentialImpact: 'Blocks architecture.',
        recommendedResolution: 'Select an e-commerce platform.',
        clarificationQuestion: 'Which e-commerce platform or technology stack should be used?',
        relatedRequirements: ['E-commerce Platform'],
        supportingEvidence: [
          makeRiskEvidence(
            'We have not selected a payment gateway or e-commerce platform yet.',
            'clarification_answer',
            'Q1'
          ),
        ],
      },
    ],
  });

  const validated = validateCrossReferencesAndConsistency(analysis);
  assert.equal(validated.confirmedRequirements.length, 1);
  assert.equal(validated.missingInformation.length, 2);
  assert.ok(validated.missingInformation.some((m) => /payment gateway/i.test(m.title)));
  assert.ok(validated.missingInformation.some((m) => /e-commerce platform/i.test(m.title)));
});

// ---------------------------------------------------------------------------
// REL-04: Overlapping e-commerce platform clarification questions consolidate cleanly
// ---------------------------------------------------------------------------
test('REL-04: Consolidates overlapping e-commerce platform questions (Q4 + Q6) without overwriting historical answered IDs or merging distinct decisions', () => {
  const analysis = makeBaseAnalysis({
    missingInformation: [
      {
        id: 'M1',
        title: 'Payment Gateway Selection',
        category: 'Tech & Hosting',
        whyItMatters: 'Needed for UPI checkout.',
        suggestedQuestion: 'Which payment gateway will be used for UPI?',
        priority: 'High',
      },
      {
        id: 'M2',
        title: 'E-commerce Platform',
        category: 'Tech & Hosting',
        whyItMatters: 'Needed for storefront architecture.',
        suggestedQuestion: 'Which e-commerce platform or technology stack should be used?',
        priority: 'High',
      },
      {
        id: 'M3',
        title: 'Timeline',
        category: 'Timeline & Deadlines',
        whyItMatters: 'Needed for release planning.',
        suggestedQuestion: 'What is the target project launch date?',
        priority: 'High',
      },
    ],
    appliedClarificationAnswers: [
      {
        answerId: 'ans_q1',
        questionId: 'Q1',
        questionText: 'Which payment methods should the bakery website accept?',
        relatedTopic: 'Payments',
        status: 'answered',
        answerText:
          'Accepted payment methods: UPI and Cash on Delivery only. We have not selected a payment gateway or e-commerce platform yet.',
        updatedAt: '2026-12-12T10:00:00.000Z',
      },
    ],
    clientQuestions: [
      {
        id: 'Q2',
        question: 'What is the target project launch date?',
        priority: 'High',
        relatedItemIds: ['M3'],
        relatedTopic: 'Timeline',
        whyItMatters: 'Defines delivery schedule.',
      },
      {
        id: 'Q4',
        question: 'Are there specific e-commerce platforms you prefer or have existing accounts with?',
        priority: 'Medium',
        relatedItemIds: ['M2'],
        relatedTopic: 'E-commerce Platform',
        whyItMatters: 'Determines preferred storefront options.',
      },
      {
        id: 'Q5',
        question: 'Which payment gateway will be used for UPI processing?',
        priority: 'High',
        relatedItemIds: ['M1'],
        relatedTopic: 'Payment Gateway',
        whyItMatters: 'Needed for integration.',
      },
      {
        id: 'Q6',
        question: 'Which e-commerce platform or technology stack should be used?',
        priority: 'High',
        relatedItemIds: ['M2'],
        relatedTopic: 'Dependency Risks',
        whyItMatters: 'Needed to resolve unselected e-commerce platform dependency.',
        sourceType: 'risk',
      },
    ],
    nextQuestionNumber: 7,
  });

  const validated = validateCrossReferencesAndConsistency(analysis, [], {
    previousQuestions: [
      {
        id: 'Q1',
        priority: 'High',
        question: 'Which payment methods should the bakery website accept?',
        relatedTopic: 'Payments',
      },
      {
        id: 'Q2',
        priority: 'High',
        question: 'What is the target project launch date?',
        relatedTopic: 'Timeline',
      },
      {
        id: 'Q4',
        priority: 'Medium',
        question: 'Are there specific e-commerce platforms you prefer or have existing accounts with?',
        relatedTopic: 'E-commerce Platform',
      },
    ],
    usedQuestionIds: ['Q1', 'Q2', 'Q4', 'Q5', 'Q6'],
    nextQuestionNumber: 7,
  });

  const platformQs = validated.clientQuestions.filter((q) =>
    /e-commerce platform|technology stack/i.test(`${q.relatedTopic} ${q.question}`)
  );
  assert.equal(platformQs.length, 1, 'Q4 and Q6 must consolidate into exactly ONE e-commerce platform question');
  assert.equal(platformQs[0].priority, 'High');
  assert.ok(
    !validated.clientQuestions.some((q) => q.id === 'Q1'),
    'Historical answered ID Q1 must never be reused'
  );
  // Distinct decisions (Timeline & Payment Gateway) stay separate!
  assert.equal(validated.clientQuestions.length, 3);
  assert.ok(validated.clientQuestions.some((q) => /payment gateway/i.test(`${q.relatedTopic} ${q.question}`)));
  assert.ok(validated.clientQuestions.some((q) => /launch date|timeline/i.test(`${q.relatedTopic} ${q.question}`)));
});

// ---------------------------------------------------------------------------
// REL-05: Hosting & other applicable missing requirements always have actionable questions
// ---------------------------------------------------------------------------
test('REL-05: Missing Hosting/Deployment environment retains an actionable clarification question without overwriting historical IDs', () => {
  const analysis = makeBaseAnalysis({
    projectTitle: 'Event Booking Website',
    missingInformation: [
      {
        id: 'M1',
        title: 'Hosting/Deployment environment',
        category: 'Tech & Hosting',
        whyItMatters: 'Needed to plan production infrastructure.',
        suggestedQuestion: 'Where will the application be hosted (e.g., Vercel, AWS, Render)?',
        priority: 'Medium',
      },
      {
        id: 'M2',
        title: 'Project Budget',
        category: 'Budget & Acceptance',
        whyItMatters: 'Defines feasible scope.',
        suggestedQuestion: 'What is the approved budget for this project?',
        priority: 'High',
      },
    ],
    appliedClarificationAnswers: [
      {
        answerId: 'ans_q1',
        questionId: 'Q1',
        questionText: 'Which payment gateway will be used?',
        relatedTopic: 'Payment Gateway',
        status: 'answered',
        answerText: 'We will use Razorpay and our merchant account is already active.',
        updatedAt: '2026-12-12T10:00:00.000Z',
      },
    ],
    clientQuestions: [
      {
        id: 'Q3',
        question: 'What is the approved budget for this project?',
        priority: 'High',
        relatedItemIds: ['M2'],
        relatedTopic: 'Budget',
        whyItMatters: 'Defines feasible scope.',
      },
    ],
    nextQuestionNumber: 6,
  });

  const validated = validateCrossReferencesAndConsistency(analysis, [], {
    previousQuestions: [
      { id: 'Q1', priority: 'High', question: 'Which payment gateway will be used?', relatedTopic: 'Payment Gateway' },
      { id: 'Q3', priority: 'High', question: 'What is the approved budget for this project?', relatedTopic: 'Budget' },
    ],
    usedQuestionIds: ['Q1', 'Q2', 'Q3', 'Q4', 'Q5'],
    nextQuestionNumber: 6,
  });

  const hostingQ = validated.clientQuestions.find((q) =>
    /host|deploy/i.test(`${q.relatedTopic} ${q.question}`)
  );
  assert.ok(hostingQ, 'Hosting/Deployment missing requirement must receive an actionable clarification question');
  assert.equal(hostingQ.id, 'Q6', 'New question must receive next monotonic ID without reusing Q1..Q5');
  assert.ok(
    validated.clientQuestions.some((q) => q.id === 'Q3' && /budget/i.test(q.question)),
    'Existing open question Q3 must keep its preserved ID'
  );

  // Overlapping "Hosting/Platform Selection" questions must consolidate into 1 hosting question
  const withDupHosting = validateCrossReferencesAndConsistency(
    makeBaseAnalysis({
      missingInformation: [
        {
          id: 'M1',
          title: 'Hosting/Platform Selection',
          category: 'Tech & Hosting',
          whyItMatters: 'Defines deployment infrastructure.',
          suggestedQuestion: 'Have you decided on a hosting provider or platform for the website?',
          priority: 'Medium',
        },
      ],
      clientQuestions: [
        {
          id: 'Q3',
          question: 'Do you have a preference for the hosting platform (e.g., AWS, Vercel, DigitalOcean)?',
          priority: 'Medium',
          relatedItemIds: ['M1'],
          relatedTopic: 'Hosting & Deployment',
          whyItMatters: 'Determines cloud hosting environment.',
        },
        {
          id: 'Q7',
          question: 'Have you decided on a hosting provider or platform for the website?',
          priority: 'Medium',
          relatedItemIds: ['M1'],
          relatedTopic: 'Hosting/Platform Selection',
          whyItMatters: 'Needed to confirm deployment environment.',
        },
      ],
    })
  );
  const consolidatedHostingQs = withDupHosting.clientQuestions.filter((q) =>
    /host|deploy/i.test(`${q.relatedTopic} ${q.question}`)
  );
  assert.equal(
    consolidatedHostingQs.length,
    1,
    'Overlapping Hosting/Platform Selection questions must consolidate into one'
  );
});

// ---------------------------------------------------------------------------
// REL-06: Overlapping payment/email deliverables merge & account ownership is NOT a standalone software deliverable
// ---------------------------------------------------------------------------
test('REL-06: Merges Payment Integration + Online Payment Processing and Email Integration + Automated Email Notifications, excluding account ownership as standalone deliverables while preserving requirement links', () => {
  const confirmed: ConfirmedRequirement[] = [
    makeConfirmed({
      id: 'C1',
      stableId: 'req_ticket',
      title: 'Ticket Selection System',
      description: 'Allow attendees to select event tickets.',
      category: 'Features & Functionality',
      supportingQuote: 'ticket selection',
    }),
    makeConfirmed({
      id: 'C2',
      stableId: 'req_pay_orig',
      title: 'Online Payment Processing',
      description: 'Accept online ticket payments.',
      category: 'Features & Functionality',
      supportingQuote: 'online payments',
    }),
    makeConfirmed({
      id: 'C3',
      stableId: 'req_qr',
      title: 'QR-code Ticket Generation',
      description: 'Generate scannable QR-code tickets.',
      category: 'Features & Functionality',
      supportingQuote: 'QR-code tickets',
    }),
    makeConfirmed({
      id: 'C4',
      stableId: 'req_email_orig',
      title: 'Automated Email Notifications',
      description: 'Send automated booking confirmation emails.',
      category: 'Features & Functionality',
      supportingQuote: 'automated email confirmations',
    }),
    makeConfirmed({
      id: 'C5',
      stableId: 'req_razorpay',
      title: 'Razorpay Payment Integration',
      description: 'Integrate Razorpay as the payment gateway.',
      category: 'Tech & Hosting',
      supportingQuote: 'We will use Razorpay',
      evidenceSource: 'clarification_answer',
      evidenceQuestionId: 'Q1',
    }),
    makeConfirmed({
      id: 'C6',
      stableId: 'req_merchant_acc',
      title: 'Verified Merchant Account',
      description: 'Client Razorpay merchant account is already active.',
      category: 'Tech & Hosting',
      supportingQuote: 'our merchant account is already active',
      evidenceSource: 'clarification_answer',
      evidenceQuestionId: 'Q1',
    }),
    makeConfirmed({
      id: 'C7',
      stableId: 'req_resend',
      title: 'Resend Email Service',
      description: 'Use Resend for transactional email delivery.',
      category: 'Tech & Hosting',
      supportingQuote: 'We will use Resend',
      evidenceSource: 'clarification_answer',
      evidenceQuestionId: 'Q5',
    }),
    makeConfirmed({
      id: 'C8',
      stableId: 'req_email_acc',
      title: 'Verified Email Account Ownership',
      description: 'Client already owns a verified Resend account.',
      category: 'Tech & Hosting',
      supportingQuote: 'the client already owns a verified account',
      evidenceSource: 'clarification_answer',
      evidenceQuestionId: 'Q5',
    }),
  ];

  const rawDeliverables: DeliverableItem[] = [
    {
      id: 'D1',
      name: 'Payment Integration',
      description: 'Integrate Razorpay payment gateway.',
      status: 'confirmed',
      linkedRequirementIds: ['C5'],
      supportingEvidence: 'We will use Razorpay',
      evidenceVerified: true,
      checked: false,
    },
    {
      id: 'D2',
      name: 'Online Payment Processing',
      description: 'Enable online payments for ticket purchases.',
      status: 'confirmed',
      linkedRequirementIds: ['C2'],
      supportingEvidence: 'online payments',
      evidenceVerified: true,
      checked: false,
    },
    {
      id: 'D3',
      name: 'Email Integration',
      description: 'Configure Resend transactional email service.',
      status: 'confirmed',
      linkedRequirementIds: ['C7'],
      supportingEvidence: 'We will use Resend',
      evidenceVerified: true,
      checked: false,
    },
    {
      id: 'D4',
      name: 'Automated Email Notifications',
      description: 'Send automated confirmation emails upon booking.',
      status: 'confirmed',
      linkedRequirementIds: ['C4'],
      supportingEvidence: 'automated email confirmations',
      evidenceVerified: true,
      checked: false,
    },
    {
      id: 'D5',
      name: 'Verified Merchant Account',
      description: 'Client merchant account is active.',
      status: 'confirmed',
      linkedRequirementIds: ['C6'],
      supportingEvidence: 'our merchant account is already active',
      evidenceVerified: true,
      checked: false,
    },
    {
      id: 'D6',
      name: 'Verified Email Account Ownership',
      description: 'Client owns a verified email account.',
      status: 'confirmed',
      linkedRequirementIds: ['C8'],
      supportingEvidence: 'the client already owns a verified account',
      evidenceVerified: true,
      checked: false,
    },
  ];

  const deliverables = reconcileDeliverables(confirmed, rawDeliverables);
  const confirmedDeliverables = deliverables.filter((d) => d.status === 'confirmed');

  // Expect exactly 4 distinct confirmed implementation deliverables: Payment, Email, Ticket Selection, QR-code Tickets
  assert.equal(confirmedDeliverables.length, 4);

  const paymentDels = confirmedDeliverables.filter((d) => /payment|razorpay/i.test(d.name));
  const emailDels = confirmedDeliverables.filter((d) => /email|resend/i.test(d.name));
  assert.equal(paymentDels.length, 1, 'Overlapping payment deliverables must merge into one');
  assert.equal(emailDels.length, 1, 'Overlapping email deliverables must merge into one');

  // All payment & email requirement refs (including account ownership evidence C6 & C8) are preserved on their parent deliverable!
  assert.ok(paymentDels[0].linkedRequirementIds.includes('C2'));
  assert.ok(paymentDels[0].linkedRequirementIds.includes('C5'));
  assert.ok(paymentDels[0].linkedRequirementIds.includes('C6'));
  assert.ok(emailDels[0].linkedRequirementIds.includes('C4'));
  assert.ok(emailDels[0].linkedRequirementIds.includes('C7'));
  assert.ok(emailDels[0].linkedRequirementIds.includes('C8'));

  // Account ownership is NOT a standalone software deliverable
  assert.ok(!deliverables.some((d) => /merchant account|account ownership/i.test(d.name)));

  // Distinct deliverables stay separate
  assert.ok(confirmedDeliverables.some((d) => /ticket selection/i.test(d.name)));
  assert.ok(confirmedDeliverables.some((d) => /qr-code/i.test(d.name)));

  // Also ensure "Merchant Account Approval" phrasing is never promoted as a standalone software deliverable
  const approvalCase = reconcileDeliverables(
    [
      makeConfirmed({
        id: 'C2',
        title: 'Razorpay Payment Integration',
        description: 'Integrate Razorpay payment gateway.',
        category: 'Tech & Hosting',
        supportingQuote: 'We will use Razorpay',
        evidenceSource: 'clarification_answer',
        evidenceQuestionId: 'Q1',
      }),
      makeConfirmed({
        id: 'C3',
        title: 'Merchant Account Approval',
        description: 'Client Razorpay merchant account is already approved and active.',
        category: 'Tech & Hosting',
        supportingQuote: 'merchant account is already approved',
        evidenceSource: 'clarification_answer',
        evidenceQuestionId: 'Q1',
      }),
    ],
    []
  );
  const approvalConfirmed = approvalCase.filter((d) => d.status === 'confirmed');
  assert.equal(approvalConfirmed.length, 1);
  assert.ok(approvalConfirmed[0].linkedRequirementIds.includes('C2'));
  assert.ok(approvalConfirmed[0].linkedRequirementIds.includes('C3'));
  assert.ok(!approvalCase.some((d) => /merchant account/i.test(d.name)));
});

// ---------------------------------------------------------------------------
// REL-07: Historical clarification trace preserved after dedup passes
// ---------------------------------------------------------------------------
test('REL-07: Preserves historical clarification references and risk-only content-delivery trace after cross-classification and deliverable deduplication', () => {
  const analysis = makeBaseAnalysis({
    projectTitle: 'Event Booking Website',
    confirmedRequirements: [
      makeConfirmed({
        id: 'C1',
        title: 'QR-code Ticket Generation',
        description: 'Generate QR-code tickets.',
        category: 'Features & Functionality',
        supportingQuote: 'QR-code tickets',
      }),
      makeConfirmed({
        id: 'C2',
        title: 'Razorpay Payment Integration',
        description: 'Use Razorpay gateway.',
        category: 'Tech & Hosting',
        supportingQuote: 'We will use Razorpay and our merchant account is already active.',
        evidenceSource: 'clarification_answer',
        evidenceQuestionId: 'Q1',
        evidenceAnswerId: 'ans_razorpay',
      }),
    ],
    risks: [
      {
        id: 'R1',
        category: 'Dependency Risks',
        severity: 'Medium',
        status: 'Open',
        dependencyState: 'decision_resolved_dependency_pending',
        title: 'Pending client-provided content or external assets',
        explanation: 'Event details scheduled for 20 December 2026.',
        potentialImpact: 'Delays final content population.',
        recommendedResolution: 'Track delivery on 20 December 2026.',
        clarificationQuestion: 'When will event details be supplied?',
        relatedRequirements: [],
        supportingEvidence: [
          makeRiskEvidence(
            'The client will deliver all event details on 20 December 2026.',
            'clarification_answer',
            'Q4',
            'ans_content'
          ),
        ],
      },
      {
        id: 'R2',
        category: 'Dependency Risks',
        severity: 'High',
        status: 'Resolved',
        title: 'Unselected payment gateway dependency',
        explanation: 'Resolved with Razorpay.',
        potentialImpact: 'None.',
        recommendedResolution: 'Integrate Razorpay.',
        clarificationQuestion: 'Which payment gateway will be used?',
        relatedRequirements: ['Razorpay Payment Integration'],
        resolutionAnswerIds: ['ans_razorpay'],
        resolutionQuestionIds: ['Q1'],
        supportingEvidence: [
          makeRiskEvidence(
            'We will use Razorpay and our merchant account is already active.',
            'clarification_answer',
            'Q1',
            'ans_razorpay'
          ),
        ],
      },
    ],
    clarificationTrace: [
      {
        answerId: 'ans_razorpay',
        questionId: 'Q1',
        questionText: 'Which payment gateway will be used?',
        relatedTopic: 'Payment Gateway',
        status: 'answered',
        answerText: 'We will use Razorpay and our merchant account is already active.',
        outcome: 'confirmed',
        note: 'Confirmed Razorpay payment integration.',
        linkedRequirementIds: ['C2'],
        linkedRiskIds: ['R2'],
      },
      {
        answerId: 'ans_content',
        questionId: 'Q4',
        questionText: 'When will event details be delivered?',
        relatedTopic: 'Content & Assets',
        status: 'answered',
        answerText: 'The client will deliver all event details on 20 December 2026.',
        outcome: 'confirmed',
        note: 'Recorded scheduled content delivery date.',
        linkedRequirementIds: ['C1'], // Stale/erroneous positional ref that validator MUST strip!
        linkedRiskIds: ['R1'],
      },
    ],
  });

  const validated = validateCrossReferencesAndConsistency(analysis);
  const q1Trace = validated.clarificationTrace?.find((t) => t.questionId === 'Q1');
  const q4Trace = validated.clarificationTrace?.find((t) => t.questionId === 'Q4');

  assert.deepEqual(q1Trace?.linkedRequirementIds, ['C2']);
  assert.deepEqual(q1Trace?.linkedRiskIds, ['R2']);
  assert.deepEqual(q4Trace?.linkedRequirementIds, [], 'Content-delivery answer must NEVER stay linked to QR-code Tickets');
  assert.deepEqual(q4Trace?.linkedRiskIds, ['R1']);
});

// ---------------------------------------------------------------------------
// REL-08: PDF Reviewer-Edited Appendix labeling & INR cleanliness
// ---------------------------------------------------------------------------
test('REL-08: Labels trailing reviewer notes under Reviewer Notes instead of Scope-Risk & Contradiction Assessment while keeping section-specific edits accurately labeled', () => {
  const analysis = makeBaseAnalysis({
    confirmedRequirements: [
      makeConfirmed({
        id: 'C1',
        title: 'Product Catalogue',
        description: 'Display bakery catalogue.',
        category: 'Features & Functionality',
        supportingQuote: 'product catalogue',
      }),
    ],
  });
  const generatedMd = formatBriefToMarkdown(analysis);
  assert.match(generatedMd, /## 13\. Scope-Risk & Contradiction Assessment/);

  const customBriefText = `${generatedMd}\n\nReviewer Note: Client confirmed preliminary budget cap of ₹40,000 for phase 1.`;
  const delta = extractReviewerEditDelta(generatedMd, customBriefText);

  assert.equal(delta.isIncremental, true);
  assert.equal(delta.entries.length, 1);
  assert.equal(
    delta.entries[0].section,
    'Reviewer Notes',
    'Appended reviewer notes must be labeled Reviewer Notes, never Scope-Risk & Contradiction Assessment'
  );
  assert.ok(!/Scope-Risk/i.test(delta.entries[0].section));

  const pdfModel = preparePdfExportModel({
    analysis,
    customBriefText,
  });
  assert.equal(pdfModel.reviewerEditAppendix?.entries[0].section, 'Reviewer Notes');
  assert.ok(pdfModel.reviewerEditAppendix?.entries[0].lines[0].includes('INR 40,000'));

  const pdfBytes = generateProjectBriefPdfBytes({
    analysis,
    customBriefText,
    compress: false,
  });
  assert.equal(pdfBytes.ok, true);
  if (pdfBytes.ok) {
    const rawPdfText = new TextDecoder('latin1').decode(pdfBytes.bytes);
    assert.ok(rawPdfText.includes('Reviewer Notes:'));
    assert.ok(rawPdfText.includes('INR 40,000'));
    assert.ok(!rawPdfText.includes('13. Scope-Risk & Contradiction Assessment (0):'));
  }
});

// ---------------------------------------------------------------------------
// POL-01..04: Production Polish Regressions (Budget vs Low-Cost Hosting + Sequential Numbering)
// ---------------------------------------------------------------------------
test('POL-01: Missing budget requires a direct budget amount/range question and is never replaced by a low-cost hosting question', () => {
  const hostingQuestion = {
    id: 'Q1',
    question: 'What does low-cost hosting mean to you (provider preference or monthly cost tier)?',
    priority: 'High' as const,
    relatedItemIds: ['M1'], // even if erroneously linked to M1 (Project Budget)!
    relatedTopic: 'Low-cost hosting / Budget',
    whyItMatters: 'Clarifies hosting infrastructure expectations.',
    decisionKey: 'decision:budget', // even if upstream mis-tagged as decision:budget!
  };

  assert.equal(isDirectBudgetAmountOrRangeQuestion(hostingQuestion), false);
  assert.equal(classifyQuestionDecisionKey(hostingQuestion), 'decision:hosting');

  const analysis = makeBaseAnalysis({
    originalRequest:
      'Build a website for our tutoring academy with course listings, contact form, and low-cost hosting.',
    missingInformation: [
      {
        id: 'M1',
        title: 'Project Budget',
        category: 'Budget & Acceptance',
        whyItMatters: 'Defines feasible scope and engineering architecture.',
        suggestedQuestion: 'What does low-cost hosting mean?', // deliberately non-budget wording
        priority: 'Medium',
      },
      {
        id: 'M2',
        title: 'Hosting & Deployment Environment',
        category: 'Tech & Hosting',
        whyItMatters: 'Needed for infrastructure setup.',
        suggestedQuestion: hostingQuestion.question,
        priority: 'Medium',
      },
    ],
    clientQuestions: [hostingQuestion],
    pendingDecisions: ['Project Budget — not specified', 'Hosting — low-cost requested'],
  });

  const validated = validateCrossReferencesAndConsistency(analysis);

  const directBudgetQs = validated.clientQuestions.filter((q) =>
    isDirectBudgetAmountOrRangeQuestion(q)
  );
  const hostingQs = validated.clientQuestions.filter((q) =>
    /host/i.test(`${q.relatedTopic} ${q.question}`)
  );

  assert.ok(
    directBudgetQs.length >= 1,
    `Expected a direct budget amount or range question alongside low-cost hosting, got: ${JSON.stringify(validated.clientQuestions.map((q) => q.question))}`
  );
  assert.equal(directBudgetQs[0].priority, 'High');
  assert.match(directBudgetQs[0].question, /budget\s+(?:amount|or\s+budget\s+range|range)/i);
  assert.ok(hostingQs.length >= 1, 'Low-cost hosting question must also remain preserved under hosting');
});

test('POL-02: Deduplicating client questions preserves BOTH low-cost hosting and direct project budget questions separately', () => {
  const lowCostHostingQ = {
    id: 'Q1',
    question: 'Which low-cost hosting provider or monthly hosting cost tier do you prefer?',
    priority: 'High' as const,
    relatedItemIds: ['M2'],
    relatedTopic: 'Budget & Hosting: Low-cost hosting',
    whyItMatters: 'Defines hosting cost expectations.',
    sourceType: 'risk' as const,
  };
  const projectBudgetQ = {
    id: 'Q2',
    question: 'What is the approved budget or budget range for this project?',
    priority: 'Medium' as const,
    relatedItemIds: ['M1'],
    relatedTopic: 'Project Budget',
    whyItMatters: 'Defines total development budget.',
    sourceType: 'requirement' as const,
  };

  assert.equal(classifyQuestionDecisionKey(lowCostHostingQ), 'decision:hosting');
  assert.equal(classifyQuestionDecisionKey(projectBudgetQ), 'decision:budget');

  const deduped = deduplicateClientQuestions([lowCostHostingQ, projectBudgetQ]);
  assert.equal(deduped.length, 2, 'Low-cost hosting must never merge with or replace project budget');
  assert.ok(deduped.some((q) => isDirectBudgetAmountOrRangeQuestion(q)));
  assert.ok(deduped.some((q) => /low-cost hosting/i.test(q.question)));
});

test('POL-03: Rule-based fallback emits direct High-priority budget question for low-cost hosting prompts and retains it if only hosting is answered', () => {
  const prompt =
    'We need a responsive clinic website with doctor profiles, appointment inquiry form, and low-cost hosting. Do not include online payment.';
  const round0 = analyzeRequestRuleBased(prompt, 'Test fallback');

  const budgetQ = round0.clientQuestions.find((q) => isDirectBudgetAmountOrRangeQuestion(q));
  assert.ok(budgetQ, 'Rule-based fallback must include a direct budget amount/range question');
  assert.equal(budgetQ.priority, 'High');
  assert.ok(
    round0.clientQuestions.some((q) => /host|low-cost|affordable/i.test(`${q.relatedTopic} ${q.question}`)),
    'Hosting / affordable clarification question should remain separate'
  );

  // Answering ONLY a hosting/deployment question with monthly hosting spend must NOT clear missing project budget
  const hostingAnswerQ = round0.clientQuestions.find((q) =>
    /host/i.test(`${q.relatedTopic} ${q.question}`)
  );
  assert.ok(hostingAnswerQ);
  const round1 = reanalyzeRequestRuleBased({
    originalRequest: prompt,
    clarificationRound: 1,
    fallbackReason: 'Test fallback',
    previousRequirements: [
      ...round0.confirmedRequirements.map((c) => ({
        id: c.id,
        stableId: c.stableId,
        title: c.title,
        category: c.category,
        status: 'confirmed' as const,
        supportingQuote: c.supportingQuote,
        isExclusion: c.isExclusion,
        constraintKind: c.constraintKind,
      })),
      ...round0.unclearRequirements.map((u) => ({
        id: u.id,
        stableId: u.stableId,
        title: u.title,
        category: u.category,
        status: 'unclear' as const,
        supportingQuote: u.supportingQuote,
        explanation: u.explanation,
        suggestedQuestion: u.suggestedQuestion,
      })),
      ...round0.missingInformation.map((m) => ({
        id: m.id,
        stableId: m.stableId,
        title: m.title,
        category: m.category,
        status: 'missing' as const,
        whyItMatters: m.whyItMatters,
        suggestedQuestion: m.suggestedQuestion,
        priority: m.priority,
      })),
    ],
    previousQuestions: round0.clientQuestions.map((q) => ({
      id: q.id,
      stableId: q.stableId,
      decisionKey: q.decisionKey,
      question: q.question,
      priority: q.priority,
      relatedTopic: q.relatedTopic,
      relatedRequirementStableIds: q.relatedRequirementStableIds,
    })),
    usedQuestionIds: round0.clientQuestions.map((q) => q.id),
    nextQuestionNumber: round0.clientQuestions.length + 1,
    answers: [
      {
        answerId: 'ans_hosting',
        questionId: hostingAnswerQ.id,
        questionStableId: hostingAnswerQ.stableId,
        decisionKey: hostingAnswerQ.decisionKey,
        questionText: hostingAnswerQ.question,
        relatedTopic: hostingAnswerQ.relatedTopic,
        status: 'answered',
        answerText: 'Use Hostinger shared hosting at around INR 250/month; we already own the domain.',
        updatedAt: '2026-12-12T10:00:00.000Z',
      },
    ],
  });

  assert.ok(
    round1.clientQuestions.some((q) => isDirectBudgetAmountOrRangeQuestion(q)),
    'Overall project budget question must remain open when only monthly hosting preference was answered'
  );
  assert.ok(
    round1.missingInformation.some((m) => /budget/i.test(m.title)),
    'Missing project budget must stay tracked in missingInformation'
  );
});

test('POL-04: Final Brief website headings, Markdown brief, and PDF export preserve sequential numbering without duplicate section 8', () => {
  const finalBriefPath = path.resolve(process.cwd(), 'src/components/FinalBriefSection.tsx');
  const finalBriefSrc = fs.readFileSync(finalBriefPath, 'utf8');
  const headingMatches = Array.from(
    finalBriefSrc.matchAll(/<h5[^>]*>\s*(\d+)\.\s*([^<\n({]+)/g),
    (m) => `${m[1]}. ${m[2].replace(/&amp;/g, '&').trim()}`
  );

  assert.deepEqual(headingMatches, [
    '1. Project Overview',
    '2. Original Client Request',
    '3. Project Objectives',
    '4. Confirmed Requirements',
    '5. Unclear Requirements',
    '6. Missing Information',
    '7. Scope-Risk & Contradiction Assessment',
    '8. Deliverables Checklist',
    '9. Client Clarification Questions',
    '10. Known Constraints',
    '11. Pending Decisions',
    '12. Brief Readiness Score',
    '13. Recommended Next Steps',
  ]);

  const md = formatBriefToMarkdown(makeBaseAnalysis());
  for (let num = 1; num <= 13; num++) {
    assert.ok(
      new RegExp(`^## ${num}\\. `, 'm').test(md),
      `Markdown brief must contain sequential section header "## ${num}."`
    );
  }

  const pdfResult = generateProjectBriefPdfBytes({
    analysis: makeBaseAnalysis(),
    customBriefText: null,
    clarificationHistory: [],
  });
  assert.ok(pdfResult.ok, 'PDF export must succeed');
  const pdfHeader = Buffer.from(pdfResult.bytes.slice(0, 8)).toString('ascii');
  assert.ok(pdfHeader.startsWith('%PDF-'), 'PDF export must produce valid PDF bytes');
});

