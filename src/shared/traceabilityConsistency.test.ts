import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assembleBriefAnalysis,
  calculateReadinessScore,
  formatBriefToMarkdown,
  incorporateClarificationAnswers,
  isScheduledFutureContentDeliveryAnswer,
  reconcileWithAuthoritativePreviousRequirements,
  runDeterministicGates,
  runDeterministicSemanticGate,
  validateCrossReferencesAndConsistency,
  type PreviousRequirementRef,
} from './verification.ts';
import {
  ensureStableAnswerId,
  mergeRiskQuestionsIntoClientQuestions,
  validateAndEnrichRisks,
} from './riskDetection.ts';
import { reanalyzeRequestRuleBased } from './clarification.ts';
import { analyzeRequestRuleBased } from './ruleBasedFallback.ts';
import {
  generateProjectBriefPdfBytes,
  preparePdfExportModel,
} from '../utils/pdfExport.ts';
import type { BriefAnalysis, ClarificationAnswer } from './types.ts';
import type { RawGeminiExtraction } from './schema.ts';

const EVENT_BOOKING_REQUEST =
  'Build an event booking website with ticket selection, online payments, QR-code tickets, and automated email confirmations. We have not selected a payment gateway or email provider yet, and the client will provide event details later.';

function makeAnswer(overrides: Partial<ClarificationAnswer> & { questionId: string; answerText: string }): ClarificationAnswer {
  const base: ClarificationAnswer = {
    questionId: overrides.questionId,
    questionStableId: overrides.questionStableId,
    questionText: overrides.questionText ?? 'Please clarify this requirement.',
    relatedTopic: overrides.relatedTopic ?? 'General',
    decisionKey: overrides.decisionKey,
    relatedRiskId: overrides.relatedRiskId,
    relatedRiskIds: overrides.relatedRiskIds,
    relatedRiskStableIds: overrides.relatedRiskStableIds,
    roundNumber: overrides.roundNumber ?? 1,
    status: overrides.status ?? 'answered',
    answerText: overrides.answerText,
    updatedAt: overrides.updatedAt ?? '2026-12-12T07:00:00.000Z',
  };
  return {
    ...base,
    answerId: overrides.answerId ?? ensureStableAnswerId(base),
  };
}

function toPreviousRefs(analysis: BriefAnalysis): PreviousRequirementRef[] {
  return [
    ...analysis.confirmedRequirements.map((c) => ({
      id: c.id,
      stableId: c.stableId,
      title: c.title,
      category: c.category,
      description: c.description,
      supportingQuote: c.supportingQuote,
      status: 'confirmed' as const,
      isExclusion: c.isExclusion,
      constraintKind: c.constraintKind,
      evidenceSource: c.evidenceSource,
      evidenceQuestionId: c.evidenceQuestionId,
      evidenceAnswerId: c.evidenceAnswerId,
      historicalEvidence: c.historicalEvidence,
      matchType: c.quoteVerification.matchType,
      startOffset: c.quoteVerification.startOffset,
      endOffset: c.quoteVerification.endOffset,
    })),
    ...analysis.unclearRequirements.map((u) => ({
      id: u.id,
      stableId: u.stableId,
      title: u.title,
      category: u.category,
      supportingQuote: u.supportingQuote,
      explanation: u.explanation,
      suggestedQuestion: u.suggestedQuestion,
      status: 'unclear' as const,
      evidenceSource: u.evidenceSource,
      evidenceQuestionId: u.evidenceQuestionId,
      evidenceAnswerId: u.evidenceAnswerId,
      historicalEvidence: u.historicalEvidence,
      matchType: u.quoteVerification.matchType,
      startOffset: u.quoteVerification.startOffset,
      endOffset: u.quoteVerification.endOffset,
      downgradedFromConfirmed: u.downgradedFromConfirmed,
      downgradeReason: u.downgradeReason,
      cueTags: u.cueTags,
    })),
    ...analysis.missingInformation.map((m) => ({
      id: m.id,
      stableId: m.stableId,
      title: m.title,
      category: m.category,
      whyItMatters: m.whyItMatters,
      suggestedQuestion: m.suggestedQuestion,
      priority: m.priority,
      status: 'missing' as const,
    })),
  ];
}

// =========================================================================
// QA9-01: Content-delivery answers MUST NOT map to unrelated QR-code Tickets
// =========================================================================
test('QA9-01: Event-content delivery answer never maps to unrelated QR-code Tickets (C3) even when description mentions delivering event tickets', () => {
  const ansPay = makeAnswer({
    questionId: 'Q1',
    questionText: 'Which payment gateway will be used?',
    relatedTopic: 'Payment Gateway',
    decisionKey: 'decision:payment_provider',
    answerText: 'We will use Razorpay and our merchant account is already active.',
    roundNumber: 1,
  });
  const ansEmail = makeAnswer({
    questionId: 'Q4',
    questionText: 'Which email provider will be used for confirmations?',
    relatedTopic: 'Email Provider',
    decisionKey: 'decision:email_provider',
    answerText: 'We will use Resend and the client already owns a verified account.',
    roundNumber: 2,
  });
  const ansContent = makeAnswer({
    questionId: 'Q5',
    questionText: 'When will the client provide the event details?',
    relatedTopic: 'Event Details',
    decisionKey: 'decision:content_delivery',
    answerText: 'The client will deliver all event details on 20 December 2026.',
    roundNumber: 3,
  });
  const allAnswers = [ansPay, ansEmail, ansContent];

  // Reproduce the exact QA 8 live Gemini shape: C1=Payment, C2=Email, C3=QR-code Tickets
  // with a description containing "deliver" and "event" that previously fooled loose token matching!
  const raw: RawGeminiExtraction = {
    projectTitle: 'Event Booking Website',
    projectOverview: 'Event booking website with Razorpay payments, Resend email confirmations, and QR-code tickets.',
    objectives: ['Sell event tickets online', 'Deliver QR-code tickets and confirmation emails'],
    confirmedRequirements: [
      {
        title: 'Online Payments via Razorpay',
        description: 'Process online ticket payments using Razorpay with an active merchant account.',
        category: 'Features & Functionality',
        supportingQuote: 'We will use Razorpay and our merchant account is already active.',
        isExclusion: false,
      },
      {
        title: 'Automated Email Confirmations via Resend',
        description: 'Send transactional booking confirmation emails through the client verified Resend account.',
        category: 'Features & Functionality',
        supportingQuote: 'We will use Resend and the client already owns a verified account.',
        isExclusion: false,
      },
      {
        title: 'QR-code Tickets',
        description: 'Generate and deliver QR-code tickets for event bookings.',
        category: 'Features & Functionality',
        supportingQuote: 'QR-code tickets',
        isExclusion: false,
      },
    ],
    unclearRequirements: [],
    missingInformation: [
      {
        title: 'Project Budget',
        category: 'Budget & Acceptance',
        whyItMatters: 'Budget bounds implementation scope.',
        suggestedQuestion: 'What is the approved budget for this project?',
        priority: 'High',
      },
      {
        title: 'Project Launch Timeline',
        category: 'Timeline & Deadlines',
        whyItMatters: 'Needed to schedule milestones.',
        suggestedQuestion: 'What is the target project launch date?',
        priority: 'High',
      },
      {
        title: 'Target Audience',
        category: 'Goal & Audience',
        whyItMatters: 'Guides UX and ticket flow design.',
        suggestedQuestion: 'Who is the primary target audience for these events?',
        priority: 'Medium',
      },
    ],
    clientQuestions: [
      {
        question: 'What is the approved budget for this project?',
        priority: 'High',
        relatedTopic: 'Project Budget',
        whyItMatters: 'Sets scope limits.',
      },
      {
        question: 'What is the target project launch date?',
        priority: 'High',
        relatedTopic: 'Project Launch Timeline',
        whyItMatters: 'Sets delivery schedule.',
      },
    ],
    deliverables: [
      {
        name: 'Razorpay Payment Integration',
        description: 'Checkout via Razorpay.',
        status: 'confirmed',
        supportingEvidence: 'We will use Razorpay and our merchant account is already active.',
      },
      {
        name: 'Resend Email Confirmation Service',
        description: 'Automated confirmation emails via Resend.',
        status: 'confirmed',
        supportingEvidence: 'We will use Resend and the client already owns a verified account.',
      },
      {
        name: 'QR-code Ticket Generator',
        description: 'Generate QR-code tickets for bookings.',
        status: 'confirmed',
        supportingEvidence: 'QR-code tickets',
      },
    ],
    constraints: ['Event details are scheduled for delivery on 20 December 2026.'],
    pendingDecisions: [
      'Project budget',
      'Project launch timeline',
      'Target audience',
    ],
    recommendedNextSteps: ['Confirm budget, launch date, and audience.'],
    risks: [],
  };

  const gate23 = runDeterministicGates(EVENT_BOOKING_REQUEST, raw, allAnswers);
  const gate4 = runDeterministicSemanticGate(gate23, allAnswers);
  const incorporated = incorporateClarificationAnswers({
    originalRequest: EVENT_BOOKING_REQUEST,
    confirmedRequirements: gate4.confirmedRequirements,
    unclearRequirements: gate4.unclearRequirements,
    missingInformation: gate23.missingInformation,
    clarificationAnswers: allAnswers,
  });

  const risks = validateAndEnrichRisks({
    originalRequest: EVENT_BOOKING_REQUEST,
    rawRisks: raw.risks,
    confirmedRequirements: incorporated.confirmedRequirements,
    unclearRequirements: incorporated.unclearRequirements,
    missingInformation: incorporated.missingInformation,
    clarificationAnswers: allAnswers,
  });

  const mergedQuestions = mergeRiskQuestionsIntoClientQuestions(
    gate23.clientQuestions,
    risks,
    allAnswers,
    []
  );

  const assembled = assembleBriefAnalysis({
    originalRequest: EVENT_BOOKING_REQUEST,
    raw,
    gate2And3: { ...gate23, missingInformation: incorporated.missingInformation },
    gate4: {
      ...gate4,
      confirmedRequirements: incorporated.confirmedRequirements,
      unclearRequirements: incorporated.unclearRequirements,
    },
    modelUsed: 'gemini-3.1-flash-lite',
    modelCallsUsed: 1,
    risks,
    clientQuestionsOverride: mergedQuestions,
    clarificationRound: 3,
    clarificationTrace: incorporated.clarificationTrace,
    appliedClarificationAnswers: allAnswers,
  });

  const qrReq = assembled.confirmedRequirements.find((c) => /qr-code/i.test(c.title));
  const payReq = assembled.confirmedRequirements.find((c) => /razorpay|payment/i.test(c.title));
  const emailReq = assembled.confirmedRequirements.find((c) => /resend|email/i.test(c.title));
  assert.ok(qrReq && payReq && emailReq, 'C1 Payment, C2 Email, and C3 QR-code Tickets must all be present');

  // QR-code Tickets MUST retain original_request evidence and NEVER be linked to Q5
  assert.equal(qrReq.evidenceSource, 'original_request');
  assert.equal(qrReq.supportingQuote, 'QR-code tickets');
  assert.equal(qrReq.evidenceQuestionId, undefined);

  const tracePay = assembled.clarificationTrace?.find((t) => t.questionId === 'Q1');
  const traceEmail = assembled.clarificationTrace?.find((t) => t.questionId === 'Q4');
  const traceContent = assembled.clarificationTrace?.find((t) => t.questionId === 'Q5');
  assert.ok(tracePay && traceEmail && traceContent);

  // Q1 Razorpay -> Payment requirement + Payment risk ONLY
  assert.deepEqual(tracePay.linkedRequirementIds, [payReq.id]);
  assert.ok(tracePay.linkedRiskIds.length === 1);
  assert.ok(!tracePay.linkedRequirementIds.includes(qrReq.id));

  // Q4 Resend -> Email requirement + Email risk ONLY
  assert.deepEqual(traceEmail.linkedRequirementIds, [emailReq.id]);
  assert.ok(traceEmail.linkedRiskIds.length === 1);
  assert.ok(!traceEmail.linkedRequirementIds.includes(qrReq.id));

  // Q5 Event-content delivery -> NO unrelated requirement association (NEVER C3 QR-code Tickets!), linked ONLY to R1 content risk
  assert.ok(!traceContent.linkedRequirementIds.includes(qrReq.id));
  assert.deepEqual(
    traceContent.linkedRequirementIds,
    [],
    `Event-content delivery answer must not fabricate a requirement link or map to ${qrReq.id}; got: ${traceContent.linkedRequirementIds.join(', ')}`
  );

  const contentRisk = (assembled.risks ?? []).find((r) => /client[- ]?provided|event\s+details/i.test(r.title));
  assert.ok(contentRisk, 'Scheduled content dependency risk must exist');
  assert.deepEqual(traceContent.linkedRiskIds, [contentRisk.id]);
  assert.equal(contentRisk.status, 'Open');
  assert.equal(contentRisk.dependencyState, 'decision_resolved_dependency_pending');
});

// =========================================================================
// QA9-02: Risk-only scheduled content delivery does NOT fabricate requirements or deliverables
// =========================================================================
test('QA9-02: Risk-only scheduled future content-delivery answer does not fabricate a synthetic confirmed requirement or deliverable', () => {
  const ansContent = makeAnswer({
    questionId: 'Q5',
    questionText: 'When will the client provide the event details?',
    relatedTopic: 'Dependency Risks',
    decisionKey: 'decision:content_delivery',
    answerText: 'The client will deliver all event details on 20 December 2026.',
    roundNumber: 1,
  });

  assert.equal(isScheduledFutureContentDeliveryAnswer(ansContent), true);

  const baseline = analyzeRequestRuleBased(EVENT_BOOKING_REQUEST, 'baseline');
  const updated = reanalyzeRequestRuleBased({
    originalRequest: EVENT_BOOKING_REQUEST,
    answers: [ansContent],
    previousRequirements: toPreviousRefs(baseline),
    previousQuestions: baseline.clientQuestions,
    clarificationRound: 1,
    fallbackReason: 'risk-only test',
  });

  // Confirmed count must NOT increase by fabricating a fake "Content & Assets" software requirement!
  assert.equal(
    updated.confirmedRequirements.some((c) => /20 December 2026/i.test(c.supportingQuote)),
    false,
    'Future content delivery schedule must not fabricate a synthetic confirmed requirement'
  );
  assert.equal(
    updated.deliverables.some((d) => /20 December 2026/i.test(`${d.name} ${d.description} ${d.supportingEvidence ?? ''}`)),
    false,
    'Future content delivery schedule must not fabricate a synthetic deliverable'
  );

  // Instead it is cleanly tracked under Constraints, R1, Pending Decisions, and clarificationTrace -> [R1]
  assert.ok(
    updated.constraints.some((c) => c.includes('20 December 2026')),
    'Confirmed content delivery schedule must be recorded under constraints'
  );
  const contentTrace = updated.clarificationTrace?.find((t) => t.questionId === 'Q5');
  assert.ok(contentTrace);
  assert.deepEqual(contentTrace.linkedRequirementIds, []);
  const contentRisk = (updated.risks ?? []).find((r) => /client[- ]?provided|event\s+details/i.test(r.title));
  assert.ok(contentRisk);
  assert.deepEqual(contentTrace.linkedRiskIds, [contentRisk.id]);
});

// =========================================================================
// QA9-03: Stable requirement associations after reordering, splicing & regeneration
// =========================================================================
test('QA9-03: Clarification trace requirement links remain semantically accurate after requirement reordering and stale positional IDs', () => {
  const ansPay = makeAnswer({
    questionId: 'Q1',
    questionText: 'Which payment gateway will be used?',
    relatedTopic: 'Payment Gateway',
    decisionKey: 'decision:payment_provider',
    answerText: 'We will use Razorpay and our merchant account is already active.',
    roundNumber: 1,
  });
  const ansEmail = makeAnswer({
    questionId: 'Q4',
    questionText: 'Which email provider will be used?',
    relatedTopic: 'Email Provider',
    decisionKey: 'decision:email_provider',
    answerText: 'We will use Resend and the client already owns a verified account.',
    roundNumber: 2,
  });
  const ansContent = makeAnswer({
    questionId: 'Q5',
    questionText: 'When will the client provide event details?',
    relatedTopic: 'Content Delivery',
    decisionKey: 'decision:content_delivery',
    answerText: 'The client will deliver all event details on 20 December 2026.',
    roundNumber: 3,
  });

  const base = analyzeRequestRuleBased(EVENT_BOOKING_REQUEST, 'base');

  // Deliberately reorder requirements (putting QR-code Tickets at index 2 -> C3, Resend at index 0 -> C1,
  // Razorpay at index 3 -> C4) AND inject stale corrupted positional trace IDs (`Q5 -> ['C3']`, `Q1 -> ['C1']`)!
  const reorderedDraft: BriefAnalysis = {
    ...base,
    confirmedRequirements: [
      {
        id: 'C_OLD_9',
        stableId: 'REQ-EMAIL-STABLE',
        title: 'Email Service Provider (Resend)',
        description: 'Transactional emails via Resend.',
        category: 'Tech & Hosting',
        supportingQuote: 'We will use Resend and the client already owns a verified account.',
        quoteVerification: {
          matchType: 'exact',
          originalQuote: 'We will use Resend and the client already owns a verified account.',
          matchedText: 'We will use Resend and the client already owns a verified account.',
          startOffset: null,
          endOffset: null,
          source: 'clarification_answer',
          sourceId: ansEmail.answerId,
          sourceQuestionId: 'Q4',
        },
        evidenceSource: 'clarification_answer',
        evidenceQuestionId: 'Q4',
        evidenceAnswerId: ansEmail.answerId,
        isExclusion: false,
        semanticCheck: { verdict: 'supports', reason: 'Verified' },
        needsHumanReview: false,
      },
      {
        id: 'C_OLD_2',
        stableId: 'REQ-TICKET-STABLE',
        title: 'Ticket Selection',
        description: 'Users select event tickets.',
        category: 'Features & Functionality',
        supportingQuote: 'ticket selection',
        quoteVerification: {
          matchType: 'exact',
          originalQuote: 'ticket selection',
          matchedText: 'ticket selection',
          startOffset: 36,
          endOffset: 52,
          source: 'original_request',
        },
        evidenceSource: 'original_request',
        isExclusion: false,
        semanticCheck: { verdict: 'supports', reason: 'Verified' },
        needsHumanReview: false,
      },
      {
        id: 'C3', // Occupies positional C3!
        stableId: 'REQ-QR-STABLE',
        title: 'QR-code Tickets',
        description: 'Generate QR-code tickets.',
        category: 'Features & Functionality',
        supportingQuote: 'QR-code tickets',
        quoteVerification: {
          matchType: 'exact',
          originalQuote: 'QR-code tickets',
          matchedText: 'QR-code tickets',
          startOffset: 71,
          endOffset: 86,
          source: 'original_request',
        },
        evidenceSource: 'original_request',
        isExclusion: false,
        semanticCheck: { verdict: 'supports', reason: 'Verified' },
        needsHumanReview: false,
      },
      {
        id: 'C_OLD_1',
        stableId: 'REQ-PAY-STABLE',
        title: 'Payment Gateway (Razorpay)',
        description: 'Online payments via Razorpay.',
        category: 'Tech & Hosting',
        supportingQuote: 'We will use Razorpay and our merchant account is already active.',
        quoteVerification: {
          matchType: 'exact',
          originalQuote: 'We will use Razorpay and our merchant account is already active.',
          matchedText: 'We will use Razorpay and our merchant account is already active.',
          startOffset: null,
          endOffset: null,
          source: 'clarification_answer',
          sourceId: ansPay.answerId,
          sourceQuestionId: 'Q1',
        },
        evidenceSource: 'clarification_answer',
        evidenceQuestionId: 'Q1',
        evidenceAnswerId: ansPay.answerId,
        isExclusion: false,
        semanticCheck: { verdict: 'supports', reason: 'Verified' },
        needsHumanReview: false,
      },
    ],
    clarificationTrace: [
      {
        answerId: ansPay.answerId,
        questionId: 'Q1',
        questionText: ansPay.questionText,
        relatedTopic: 'Payment Gateway',
        answerText: ansPay.answerText,
        status: 'answered',
        outcome: 'confirmed',
        linkedRequirementIds: ['C1'], // Stale wrong positional ID (now Resend)!
        linkedRiskIds: [],
        note: 'Stale positional test',
      },
      {
        answerId: ansEmail.answerId,
        questionId: 'Q4',
        questionText: ansEmail.questionText,
        relatedTopic: 'Email Provider',
        answerText: ansEmail.answerText,
        status: 'answered',
        outcome: 'confirmed',
        linkedRequirementIds: ['C2'], // Stale wrong positional ID (now Ticket Selection)!
        linkedRiskIds: [],
        note: 'Stale positional test',
      },
      {
        answerId: ansContent.answerId,
        questionId: 'Q5',
        questionText: ansContent.questionText,
        relatedTopic: 'Content Delivery',
        answerText: ansContent.answerText,
        status: 'answered',
        outcome: 'confirmed',
        linkedRequirementIds: ['C3'], // Stale wrong positional ID (now QR-code Tickets)!
        linkedRiskIds: [],
        note: 'Stale positional test',
      },
    ],
    appliedClarificationAnswers: [ansPay, ansEmail, ansContent],
    risks: validateAndEnrichRisks({
      originalRequest: EVENT_BOOKING_REQUEST,
      confirmedRequirements: [],
      unclearRequirements: [],
      missingInformation: [],
      clarificationAnswers: [ansPay, ansEmail, ansContent],
    }),
  };

  const validated = validateCrossReferencesAndConsistency(reorderedDraft);

  // Confirm reordered positions
  assert.equal(validated.confirmedRequirements[0].id, 'C1');
  assert.match(validated.confirmedRequirements[0].title, /Resend/i);
  assert.equal(validated.confirmedRequirements[2].id, 'C3');
  assert.match(validated.confirmedRequirements[2].title, /QR-code/i);
  assert.equal(validated.confirmedRequirements[3].id, 'C4');
  assert.match(validated.confirmedRequirements[3].title, /Razorpay/i);

  // Trace MUST follow authoritative provenance & semantic ownership — NOT stale C1/C2/C3!
  const tPay = validated.clarificationTrace?.find((t) => t.questionId === 'Q1');
  const tEmail = validated.clarificationTrace?.find((t) => t.questionId === 'Q4');
  const tContent = validated.clarificationTrace?.find((t) => t.questionId === 'Q5');

  assert.deepEqual(tPay?.linkedRequirementIds, ['C4']);
  assert.deepEqual(tPay?.linkedRequirementStableIds, ['REQ-PAY-STABLE']);

  assert.deepEqual(tEmail?.linkedRequirementIds, ['C1']);
  assert.deepEqual(tEmail?.linkedRequirementStableIds, ['REQ-EMAIL-STABLE']);

  assert.deepEqual(tContent?.linkedRequirementIds, []);
  assert.ok((tContent?.linkedRiskIds ?? []).length === 1);
});

// =========================================================================
// QA9-04: Anti-contamination strips content-delivery quote misattached to QR-code Tickets
// =========================================================================
test('QA9-04: Anti-contamination rejects AI misattribution of event-content delivery answer onto QR-code Tickets', () => {
  const ansContent = makeAnswer({
    questionId: 'Q5',
    questionText: 'When will the client provide the event details?',
    relatedTopic: 'Event Details',
    decisionKey: 'decision:content_delivery',
    answerText: 'The client will deliver all event details on 20 December 2026.',
    roundNumber: 3,
  });

  const previousQrRef: PreviousRequirementRef = {
    id: 'C3',
    stableId: 'REQ-QR-ORIG',
    title: 'QR-code Tickets',
    category: 'Features & Functionality',
    description: 'Generate QR-code tickets for event attendees.',
    supportingQuote: 'QR-code tickets',
    status: 'confirmed',
    isExclusion: false,
    evidenceSource: 'original_request',
    matchType: 'exact',
  };

  // Simulate buggy AI attaching Q5's quote onto QR-code Tickets
  const corruptedConfirmed = [
    {
      id: 'C3',
      stableId: 'REQ-QR-ORIG',
      title: 'QR-code Tickets',
      description: 'Generate QR-code tickets.',
      category: 'Features & Functionality',
      supportingQuote: 'The client will deliver all event details on 20 December 2026.',
      quoteVerification: {
        matchType: 'exact' as const,
        originalQuote: 'The client will deliver all event details on 20 December 2026.',
        matchedText: 'The client will deliver all event details on 20 December 2026.',
        startOffset: null,
        endOffset: null,
        source: 'clarification_answer' as const,
        sourceId: ansContent.answerId,
        sourceQuestionId: 'Q5',
      },
      evidenceSource: 'clarification_answer' as const,
      evidenceQuestionId: 'Q5',
      evidenceAnswerId: ansContent.answerId,
      isExclusion: false,
      semanticCheck: { verdict: 'supports' as const, reason: 'Mock buggy AI' },
      needsHumanReview: false,
    },
  ];

  const incorporated = incorporateClarificationAnswers({
    originalRequest: EVENT_BOOKING_REQUEST,
    confirmedRequirements: corruptedConfirmed,
    unclearRequirements: [],
    missingInformation: [],
    clarificationAnswers: [ansContent],
  });

  // Corrupted QR-code requirement was rejected from clarification_answer
  assert.equal(
    incorporated.confirmedRequirements.some((c) => /qr-code/i.test(c.title) && c.evidenceSource === 'clarification_answer'),
    false
  );

  // Authoritative reconciliation restores original QR-code Tickets cleanly with original_request evidence!
  const reconciled = reconcileWithAuthoritativePreviousRequirements({
    originalRequest: EVENT_BOOKING_REQUEST,
    previousRequirements: [previousQrRef],
    confirmedRequirements: incorporated.confirmedRequirements,
    unclearRequirements: incorporated.unclearRequirements,
    missingInformation: incorporated.missingInformation,
    clarificationAnswers: [ansContent],
  });

  const restoredQr = reconciled.confirmedRequirements.find((c) => /qr-code/i.test(c.title));
  assert.ok(restoredQr, 'Original QR-code Tickets requirement must be preserved');
  assert.equal(restoredQr.evidenceSource, 'original_request');
  assert.equal(restoredQr.supportingQuote, 'QR-code tickets');
  assert.equal(restoredQr.stableId, 'REQ-QR-ORIG');
});

// =========================================================================
// QA9-05: PDF & Markdown clarification references match canonical semantic associations
// =========================================================================
test('QA9-05: PDF export model, raw PDF binary stream, and Markdown brief emit identical canonical clarification associations', () => {
  const baseline = analyzeRequestRuleBased(EVENT_BOOKING_REQUEST, 'baseline');
  const qPay = baseline.clientQuestions.find((q) => /payment\s*gateway/i.test(`${q.relatedTopic} ${q.question}`))!;
  const qEmail = baseline.clientQuestions.find((q) => /email/i.test(`${q.relatedTopic} ${q.question}`))!;
  const qContent = baseline.clientQuestions.find((q) => /event\s+details|content/i.test(`${q.relatedTopic} ${q.question}`))!;

  const ansPay = makeAnswer({
    questionId: qPay.id,
    questionStableId: qPay.stableId,
    questionText: qPay.question,
    relatedTopic: qPay.relatedTopic,
    decisionKey: qPay.decisionKey,
    answerText: 'We will use Razorpay and our merchant account is already active.',
    roundNumber: 1,
  });
  const ansEmail = makeAnswer({
    questionId: qEmail.id,
    questionStableId: qEmail.stableId,
    questionText: qEmail.question,
    relatedTopic: qEmail.relatedTopic,
    decisionKey: qEmail.decisionKey,
    answerText: 'We will use Resend and the client already owns a verified account.',
    roundNumber: 2,
  });
  const ansContent = makeAnswer({
    questionId: qContent.id,
    questionStableId: qContent.stableId,
    questionText: qContent.question,
    relatedTopic: qContent.relatedTopic,
    decisionKey: qContent.decisionKey,
    answerText: 'The client will deliver all event details on 20 December 2026.',
    roundNumber: 3,
  });

  const finalAnalysis = reanalyzeRequestRuleBased({
    originalRequest: EVENT_BOOKING_REQUEST,
    answers: [ansContent],
    priorAnswers: [ansPay, ansEmail],
    previousRequirements: toPreviousRefs(baseline),
    previousQuestions: baseline.clientQuestions,
    clarificationRound: 3,
    fallbackReason: 'pdf consistency test',
  });

  const qrReq = finalAnalysis.confirmedRequirements.find((c) => /qr-code/i.test(`${c.title} ${c.supportingQuote}`));
  const contentRisk = (finalAnalysis.risks ?? []).find((r) => /client[- ]?provided|event\s+details/i.test(r.title));
  assert.ok(qrReq && contentRisk);

  const md = formatBriefToMarkdown(finalAnalysis);
  const pdfModel = preparePdfExportModel({
    analysis: finalAnalysis,
    customBriefText: null,
    clarificationHistory: [],
  });
  const pdfBytes = generateProjectBriefPdfBytes({
    analysis: finalAnalysis,
    customBriefText: null,
    clarificationHistory: [],
    compress: false,
  });
  assert.equal(pdfBytes.ok, true);

  const pdfContentLine = pdfModel.clarificationSummary.find((line) => line.includes('20 December 2026'));
  assert.ok(pdfContentLine, 'PDF clarification summary must include the 20 December 2026 content delivery answer');
  assert.ok(
    pdfContentLine.includes(`-> ${contentRisk.id}`),
    `PDF content delivery summary must link strictly to ${contentRisk.id}; got: ${pdfContentLine}`
  );
  assert.ok(
    !pdfContentLine.includes(qrReq.id),
    `PDF content delivery summary must NEVER link to QR-code requirement ${qrReq.id}; got: ${pdfContentLine}`
  );

  // Markdown must carry the exact same semantic link
  assert.ok(
    md.includes(`20 December 2026. → ${contentRisk.id}`),
    'Markdown clarification summary must match canonical semantic link to content risk only'
  );

  if (pdfBytes.ok) {
    const rawStr = Buffer.from(pdfBytes.bytes).toString('latin1');
    assert.ok(rawStr.includes(`-> ${contentRisk.id}`), 'Raw PDF stream must contain canonical content risk link');
    assert.ok(!rawStr.includes(`20 December 2026. -> ${qrReq.id}`), 'Raw PDF stream must never link content delivery to QR-code requirement');
  }
});

// =========================================================================
// QA9-06: Hosting pending-decision consistency & deterministic readiness
// =========================================================================
test('QA9-06: Unresolved hosting pending decision is included in missingInformation and reflected in deterministic readiness score', () => {
  const base = analyzeRequestRuleBased(EVENT_BOOKING_REQUEST, 'base');

  // Reproduce QA 8 state: 3 confirmed, 0 unclear, 3 missing (budget, timeline, audience),
  // PLUS "Selection of the development hosting environment." sitting in pendingDecisions!
  const draftWithHostingPending: BriefAnalysis = {
    ...base,
    confirmedRequirements: base.confirmedRequirements.slice(0, 3),
    unclearRequirements: [],
    missingInformation: [
      {
        id: 'M1',
        title: 'Project Budget',
        category: 'Budget & Acceptance',
        whyItMatters: 'Sets scope limits.',
        suggestedQuestion: 'What is the approved budget?',
        priority: 'High',
      },
      {
        id: 'M2',
        title: 'Project Timeline',
        category: 'Timeline & Deadlines',
        whyItMatters: 'Sets delivery milestones.',
        suggestedQuestion: 'What is the target launch date?',
        priority: 'High',
      },
      {
        id: 'M3',
        title: 'Target Audience',
        category: 'Goal & Audience',
        whyItMatters: 'Defines primary user personas.',
        suggestedQuestion: 'Who is the target audience?',
        priority: 'Medium',
      },
    ],
    pendingDecisions: [
      'Project budget',
      'Project timeline',
      'Target audience',
      'Selection of the development hosting environment.',
    ],
    clientQuestions: [
      {
        id: 'Q1',
        question: 'What is the approved budget?',
        priority: 'High',
        relatedItemIds: ['M1'],
        relatedTopic: 'Project Budget',
        whyItMatters: 'Sets scope limits.',
      },
    ],
    risks: [],
  };

  const validated = validateCrossReferencesAndConsistency(draftWithHostingPending);

  // Hosting MUST now be included in missingInformation under Tech & Hosting!
  const hostingMissing = validated.missingInformation.find((m) =>
    /hosting|deployment/i.test(`${m.title} ${m.suggestedQuestion}`)
  );
  assert.ok(hostingMissing, 'Hosting pending decision must be materialized in missingInformation');
  assert.equal(hostingMissing.category, 'Tech & Hosting');
  assert.equal(validated.missingInformation.length, 4);

  // Readiness formula MUST reflect 3 confirmed / (3 + 0 + 4) = 43% deterministically
  const expectedReadiness = calculateReadinessScore(3, 0, 4);
  assert.equal(validated.readinessScore.score, expectedReadiness.score);
  assert.equal(validated.readinessScore.score, 43);
  assert.equal(validated.readinessScore.missingCount, 4);

  // An open clarification question for hosting must also be present
  assert.ok(
    validated.clientQuestions.some((q) => /hosting|deployment/i.test(`${q.relatedTopic} ${q.question}`)),
    'Hosting missing requirement must have a matching open client question'
  );

  // Hosting should not be duplicated twice inside pendingDecisions
  const hostingPendingEntries = validated.pendingDecisions.filter((p) => /hosting/i.test(p));
  assert.equal(
    hostingPendingEntries.length,
    1,
    `Hosting should appear once cleanly in pendingDecisions; got: ${hostingPendingEntries.join(' | ')}`
  );
});

// =========================================================================
// QA9-07: Compound missing deduplication prevents double-counting readiness
// =========================================================================
test('QA9-07: Redundant compound missing item (Timeline and Budget) is deduplicated when individual Timeline and Budget already exist', () => {
  const base = analyzeRequestRuleBased(EVENT_BOOKING_REQUEST, 'base');
  const draft: BriefAnalysis = {
    ...base,
    confirmedRequirements: base.confirmedRequirements.slice(0, 3),
    unclearRequirements: [],
    missingInformation: [
      {
        id: 'M1',
        title: 'Project Timeline',
        category: 'Timeline & Deadlines',
        whyItMatters: 'Sets launch schedule.',
        suggestedQuestion: 'What is the target launch date?',
        priority: 'High',
      },
      {
        id: 'M2',
        title: 'Project Budget',
        category: 'Budget & Acceptance',
        whyItMatters: 'Sets budget boundaries.',
        suggestedQuestion: 'What is the project budget?',
        priority: 'High',
      },
      {
        id: 'M3',
        title: 'Hosting/Platform Specification',
        category: 'Tech & Hosting',
        whyItMatters: 'Defines deployment environment.',
        suggestedQuestion: 'Which hosting provider will be used?',
        priority: 'Medium',
      },
      {
        id: 'M4',
        title: 'Timeline and Budget',
        category: 'Timeline & Deadlines',
        whyItMatters: 'Duplicate compound item.',
        suggestedQuestion: 'What is the expected launch date and budget?',
        priority: 'High',
      },
    ],
    pendingDecisions: [
      'Final project launch timeline.',
      'Budget allocation.',
      'Hosting provider selection.',
      'Timeline and Budget — not specified',
    ],
    risks: [],
  };

  const validated = validateCrossReferencesAndConsistency(draft);

  assert.equal(validated.missingInformation.length, 3, 'Duplicate compound "Timeline and Budget" must be pruned');
  assert.equal(
    validated.missingInformation.some((m) => /timeline\s+and\s+budget/i.test(m.title)),
    false
  );
  assert.equal(
    validated.pendingDecisions.some((p) => /timeline\s+and\s+budget/i.test(p)),
    false,
    'Redundant compound pending decision must also be deduplicated'
  );
  // 3 Confirmed / (3 + 0 + 3) = 50% (not artificially dragged down to 43% by a duplicate M4!)
  assert.equal(validated.readinessScore.score, 50);
});

// =========================================================================
// QA9-08: Clear distinction between counted missing requirements vs. implementation-only decisions & external dependencies
// =========================================================================
test('QA9-08: Implementation-only decisions and external dependencies stay visible outside missingInformation and readiness count with explicit labels', () => {
  const base = analyzeRequestRuleBased(EVENT_BOOKING_REQUEST, 'base');
  const draft: BriefAnalysis = {
    ...base,
    confirmedRequirements: base.confirmedRequirements.slice(0, 3),
    unclearRequirements: [],
    missingInformation: [
      {
        id: 'M1',
        title: 'Project Budget',
        category: 'Budget & Acceptance',
        whyItMatters: 'Sets budget ceiling.',
        suggestedQuestion: 'What is the approved budget?',
        priority: 'High',
      },
    ],
    pendingDecisions: [
      'Project budget',
      'Internal staging branch naming convention',
      'Required client content / event details are not yet supplied (scheduled delivery: "The client will deliver all event details on 20 December 2026.").',
    ],
    risks: [],
  };

  const validated = validateCrossReferencesAndConsistency(draft);

  // Only genuine missing requirement (Budget) is counted in missingInformation (1 missing, NOT 3!)
  assert.equal(validated.missingInformation.length, 1);
  assert.equal(validated.readinessScore.score, calculateReadinessScore(3, 0, 1).score);
  assert.equal(validated.readinessScore.score, 75);

  // Legitimate implementation-only decision and external dependency are NOT silently removed,
  // AND are explicitly distinguished as outside requirement readiness!
  const implEntry = validated.pendingDecisions.find((p) => /staging branch naming convention/i.test(p));
  const depEntry = validated.pendingDecisions.find((p) => /20 December 2026/i.test(p));
  assert.ok(implEntry, 'Implementation-only decision must not be silently dropped');
  assert.match(
    implEntry,
    /^Implementation decision \(outside requirement readiness\):/i,
    'Implementation-only decision must be explicitly distinguished from counted missing requirements'
  );
  assert.ok(depEntry, 'External scheduled dependency must not be silently dropped');
  assert.match(
    depEntry,
    /^Implementation dependency \(outside requirement readiness\):/i,
    'External dependency must be explicitly distinguished from counted missing requirements'
  );
});
