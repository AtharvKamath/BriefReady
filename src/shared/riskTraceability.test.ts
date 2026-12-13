import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assembleBriefAnalysis,
  calculateReadinessScore,
  classifyQuestionDecisionKey,
  deduplicateClientQuestions,
  runDeterministicGates,
  runDeterministicSemanticGate,
  validateCrossReferencesAndConsistency,
} from './verification.ts';
import {
  detectDeterministicRisks,
  ensureStableAnswerId,
  evaluateRiskResolutionAgainstAnswer,
  mergeRiskQuestionsIntoClientQuestions,
  validateAndEnrichRisks,
} from './riskDetection.ts';
import {
  mergeMultiRoundAnswers,
  reanalyzeRequestRuleBased,
} from './clarification.ts';
import { reanalyzeClientRequest } from '../../server/geminiService.ts';
import {
  preparePdfExportModel,
  generateProjectBriefPdfBytes,
} from '../utils/pdfExport.ts';
import {
  STORAGE_PROJECT_KEY,
  loadProjectStateFromStorage,
  saveProjectStateToStorage,
} from '../utils/storage.ts';
import type { BriefAnalysis, ClarificationAnswer, ClientQuestion } from './types.ts';
import type { RawGeminiExtraction } from './schema.ts';

const EVENT_BOOKING_REQUEST =
  'Create an online event booking platform with payment integration, email confirmations and QR-code tickets. We have not selected a payment gateway or email provider yet. The client will provide event details later.';

const PAYMENT_ANSWER_TEXT = 'We will use Razorpay and already have an active merchant account.';
const EMAIL_ANSWER_TEXT = 'We will use Resend, and the client owns the verified email account.';
const CONTENT_SCHEDULE_TEXT = 'The client will deliver all event details on 20 December 2026.';
const CONTENT_READY_NOW_TEXT = 'All event details, descriptions, and schedules are ready and shared today.';

function makeAnswer(overrides: Partial<ClarificationAnswer> & { questionId: string; questionText: string; relatedTopic: string; answerText: string }): ClarificationAnswer {
  const base: ClarificationAnswer = {
    status: 'answered',
    updatedAt: '2026-12-11T12:00:00.000Z',
    roundNumber: 1,
    ...overrides,
  };
  return {
    ...base,
    answerId: ensureStableAnswerId(base),
  };
}

function getDependencyRisksByTopic(risks: BriefAnalysis['risks'] = []) {
  const payment = risks.find((r) => /payment\s+gateway/i.test(r.title));
  const email = risks.find((r) => /email.*provider/i.test(r.title));
  const content = risks.find((r) => /client[- ]?provided\s+content|event\s+details|media/i.test(r.title));
  return { payment, email, content };
}

test('Baseline Event Booking detection creates 3 distinct Dependency Risks with stable IDs and isolated evidence', () => {
  const risks = detectDeterministicRisks(EVENT_BOOKING_REQUEST, []);
  const { payment, email, content } = getDependencyRisksByTopic(risks);

  assert.ok(payment, 'Must detect Unselected Payment Gateway risk');
  assert.ok(email, 'Must detect Unselected Email / SMS Provider risk');
  assert.ok(content, 'Must detect Pending Client Content / Media risk');

  assert.ok(payment.stableId && email.stableId && content.stableId, 'Every risk must have a stableId');
  assert.notEqual(payment.stableId, email.stableId);
  assert.notEqual(email.stableId, content.stableId);
  assert.equal(payment.status, 'Needs Clarification');
  assert.equal(email.status, 'Needs Clarification');
  assert.equal(content.status, 'Needs Clarification');
});

test('Scenario A: Payment gateway answer only resolves Payment Gateway risk; Email & Event Details remain Open', () => {
  const ansPayment = makeAnswer({
    questionId: 'Q1',
    questionText: 'Which payment gateway will be used and does the client already own the merchant account?',
    relatedTopic: 'Dependency Risks',
    answerText: PAYMENT_ANSWER_TEXT,
    decisionKey: 'decision:payment_provider',
  });

  const result = reanalyzeRequestRuleBased({
    originalRequest: EVENT_BOOKING_REQUEST,
    answers: [ansPayment],
    clarificationRound: 1,
    fallbackReason: 'Deterministic scenario A test',
  });

  const { payment, email, content } = getDependencyRisksByTopic(result.risks);
  assert.ok(payment && email && content);

  assert.equal(payment.status, 'Resolved');
  assert.equal(payment.dependencyState, 'resolved');
  assert.ok(payment.resolutionNote?.includes('Razorpay'));
  assert.ok(payment.supportingEvidence.some((e) => e.source === 'clarification_answer' && e.quote.includes('Razorpay')));

  assert.equal(email.status, 'Needs Clarification', 'Email provider risk must stay open/unanswered when only payment gateway was answered');
  assert.equal(email.resolutionNote, undefined);
  assert.ok(!email.supportingEvidence.some((e) => e.source === 'clarification_answer'), 'Email risk must NOT cite payment answer');

  assert.equal(content.status, 'Needs Clarification', 'Pending Event Details risk must stay open/unanswered when only payment gateway was answered');
  assert.equal(content.resolutionNote, undefined);
  assert.ok(!content.supportingEvidence.some((e) => e.source === 'clarification_answer'), 'Event details risk must NOT cite payment answer');
});

test('Scenario B: Email provider answer only resolves Email Provider risk; Payment & Event Details remain Open', () => {
  const ansEmail = makeAnswer({
    questionId: 'Q5',
    questionText: 'Which email service provider (e.g., SendGrid, AWS SES, Resend) will send confirmations?',
    relatedTopic: 'Dependency Risks',
    answerText: EMAIL_ANSWER_TEXT,
    decisionKey: 'decision:email_provider',
  });

  const result = reanalyzeRequestRuleBased({
    originalRequest: EVENT_BOOKING_REQUEST,
    answers: [ansEmail],
    clarificationRound: 1,
    fallbackReason: 'Deterministic scenario B test',
  });

  const { payment, email, content } = getDependencyRisksByTopic(result.risks);
  assert.ok(payment && email && content);

  assert.equal(email.status, 'Resolved');
  assert.equal(email.dependencyState, 'resolved');
  assert.ok(email.resolutionNote?.includes('Resend'));
  assert.ok(email.supportingEvidence.some((e) => e.source === 'clarification_answer' && e.quote.includes('Resend')));

  assert.equal(payment.status, 'Needs Clarification', 'Payment gateway risk must remain open/unanswered');
  assert.equal(payment.resolutionNote, undefined);
  assert.ok(!payment.supportingEvidence.some((e) => e.source === 'clarification_answer'));

  assert.equal(content.status, 'Needs Clarification', 'Event details risk must remain open/unanswered');
  assert.equal(content.resolutionNote, undefined);
  assert.ok(!content.supportingEvidence.some((e) => e.source === 'clarification_answer'));
});

test('Scenario C: Future content delivery date confirms schedule while keeping implementation dependency Open', () => {
  const ansSchedule = makeAnswer({
    questionId: 'Q6',
    questionText: 'Who will supply the event details and by what date will they be ready?',
    relatedTopic: 'Dependency Risks',
    answerText: CONTENT_SCHEDULE_TEXT,
    decisionKey: 'decision:content_delivery',
  });

  const result = reanalyzeRequestRuleBased({
    originalRequest: EVENT_BOOKING_REQUEST,
    answers: [ansSchedule],
    clarificationRound: 1,
    fallbackReason: 'Deterministic scenario C test',
  });

  const { payment, email, content } = getDependencyRisksByTopic(result.risks);
  assert.ok(payment && email && content);

  assert.equal(payment.status, 'Needs Clarification');
  assert.equal(email.status, 'Needs Clarification');

  // Content scheduling must NOT falsely mark content as already supplied/Resolved
  assert.equal(content.status, 'Open', 'Future delivery date must keep implementation dependency Open');
  assert.equal(content.dependencyState, 'decision_resolved_dependency_pending');
  assert.ok(content.resolutionNote?.includes('20 December 2026'), 'Resolution note must cite confirmed delivery date');
  assert.ok(content.outstandingDependencyNote?.includes('20 December 2026'), 'Must record outstanding implementation dependency note');
  assert.ok(
    content.supportingEvidence.some((e) => e.source === 'clarification_answer' && e.quote.includes('20 December 2026')),
    'Must cite exact scheduling clarification answer'
  );
  assert.ok(
    result.pendingDecisions.some((pd) => pd.includes('20 December 2026')),
    'Pending decisions must reflect the scheduled delivery dependency'
  );
  // Already-answered scheduling question should NOT be re-asked redundantly
  assert.ok(
    !result.clientQuestions.some((q) => q.decisionKey === 'decision:content_delivery'),
    'Must not re-ask the already-answered event details scheduling question'
  );
});

test('Scenario C2: Content explicitly ready now resolves Pending Event Details risk completely', () => {
  const ansReady = makeAnswer({
    questionId: 'Q6',
    questionText: 'Who will supply the event details and when will they be ready?',
    relatedTopic: 'Dependency Risks',
    answerText: CONTENT_READY_NOW_TEXT,
    decisionKey: 'decision:content_delivery',
  });

  const result = reanalyzeRequestRuleBased({
    originalRequest: EVENT_BOOKING_REQUEST,
    answers: [ansReady],
    clarificationRound: 1,
    fallbackReason: 'Deterministic ready-now test',
  });

  const { content } = getDependencyRisksByTopic(result.risks);
  assert.ok(content);
  assert.equal(content.status, 'Resolved');
  assert.equal(content.dependencyState, 'resolved');
});

test('Scenario D: All 3 answers map 1-to-1 with zero cross-contamination across Payment, Email, and Event Details', () => {
  const ansPayment = makeAnswer({
    questionId: 'Q1',
    questionText: 'Which payment gateway will be used?',
    relatedTopic: 'Dependency Risks',
    answerText: PAYMENT_ANSWER_TEXT,
    decisionKey: 'decision:payment_provider',
  });
  const ansEmail = makeAnswer({
    questionId: 'Q5',
    questionText: 'Which email provider will be used for confirmations?',
    relatedTopic: 'Dependency Risks',
    answerText: EMAIL_ANSWER_TEXT,
    decisionKey: 'decision:email_provider',
  });
  const ansContent = makeAnswer({
    questionId: 'Q6',
    questionText: 'When will the client provide the event details?',
    relatedTopic: 'Dependency Risks',
    answerText: CONTENT_SCHEDULE_TEXT,
    decisionKey: 'decision:content_delivery',
  });

  const result = reanalyzeRequestRuleBased({
    originalRequest: EVENT_BOOKING_REQUEST,
    answers: [ansPayment, ansEmail, ansContent],
    clarificationRound: 1,
    fallbackReason: 'Deterministic scenario D test',
  });

  const { payment, email, content } = getDependencyRisksByTopic(result.risks);
  assert.ok(payment && email && content);

  assert.equal(payment.status, 'Resolved');
  assert.ok(payment.resolutionNote?.includes('Razorpay'));
  assert.ok(!payment.resolutionNote?.includes('Resend'));
  assert.ok(!payment.resolutionNote?.includes('20 December 2026'));

  assert.equal(email.status, 'Resolved');
  assert.ok(email.resolutionNote?.includes('Resend'));
  assert.ok(!email.resolutionNote?.includes('Razorpay'));
  assert.ok(!email.resolutionNote?.includes('20 December 2026'));
  assert.ok(email.supportingEvidence.every((e) => !e.quote.includes('Razorpay')));

  assert.equal(content.status, 'Open');
  assert.equal(content.dependencyState, 'decision_resolved_dependency_pending');
  assert.ok(content.resolutionNote?.includes('20 December 2026'));
  assert.ok(!content.resolutionNote?.includes('Resend'));
  assert.ok(!content.resolutionNote?.includes('Razorpay'));
  assert.ok(content.supportingEvidence.every((e) => !e.quote.includes('Resend') && !e.quote.includes('Razorpay')));

  // Verify clarificationTrace linkedRiskIds match deterministically validated risk resolutions
  const paymentTrace = result.clarificationTrace?.find((t) => t.answerText === PAYMENT_ANSWER_TEXT);
  const emailTrace = result.clarificationTrace?.find((t) => t.answerText === EMAIL_ANSWER_TEXT);
  const contentTrace = result.clarificationTrace?.find((t) => t.answerText === CONTENT_SCHEDULE_TEXT);
  assert.deepEqual(paymentTrace?.linkedRiskIds, [payment.id]);
  assert.deepEqual(emailTrace?.linkedRiskIds, [email.id]);
  assert.deepEqual(contentTrace?.linkedRiskIds, [content.id]);
});

test('Scenario E: Unrelated clarification answer resolves ZERO dependency risks even with stale relatedRiskId', () => {
  const initialRisks = detectDeterministicRisks(EVENT_BOOKING_REQUEST, []);
  const { payment, email, content } = getDependencyRisksByTopic(initialRisks);
  assert.ok(payment && email && content);

  const unrelatedAnswer = makeAnswer({
    questionId: 'Q1',
    questionText: 'Should the platform include dark mode?',
    relatedTopic: 'Visual Design',
    answerText: 'Yes, include a dark mode toggle in the navigation bar.',
    // Deliberately inject a wrong relatedRiskId to prove domain check cannot be bypassed!
    relatedRiskId: payment.id,
    relatedRiskStableIds: payment.stableId ? [payment.stableId] : undefined,
  });

  const evalPayment = evaluateRiskResolutionAgainstAnswer({
    riskCategory: payment.category,
    riskTitle: payment.title,
    riskTopics: ['payment', 'gateway'],
    dependencySubtopic: 'payment_gateway',
    riskId: payment.id,
    riskStableId: payment.stableId,
    answer: unrelatedAnswer,
  });
  const evalEmail = evaluateRiskResolutionAgainstAnswer({
    riskCategory: email.category,
    riskTitle: email.title,
    riskTopics: ['email', 'provider'],
    dependencySubtopic: 'email_messaging',
    riskId: email.id,
    riskStableId: email.stableId,
    answer: unrelatedAnswer,
  });
  const evalContent = evaluateRiskResolutionAgainstAnswer({
    riskCategory: content.category,
    riskTitle: content.title,
    riskTopics: ['event', 'details', 'content'],
    dependencySubtopic: 'client_content_details',
    riskId: content.id,
    riskStableId: content.stableId,
    answer: unrelatedAnswer,
  });

  assert.equal(evalPayment, null);
  assert.equal(evalEmail, null);
  assert.equal(evalContent, null);

  const result = reanalyzeRequestRuleBased({
    originalRequest: EVENT_BOOKING_REQUEST,
    answers: [unrelatedAnswer],
    clarificationRound: 1,
    fallbackReason: 'Scenario E test',
  });
  const after = getDependencyRisksByTopic(result.risks);
  assert.equal(after.payment?.status, 'Needs Clarification');
  assert.equal(after.email?.status, 'Needs Clarification');
  assert.equal(after.content?.status, 'Needs Clarification');
});

test('Scenario F: Reordered question display numbers (Q1/Q5/Q9 permuted) still bind each answer to its exact domain risk', () => {
  const reorderedAnswers = [
    makeAnswer({
      questionId: 'Q1', // Normally payment was Q1; here Q1 is Email Provider!
      questionStableId: 'QST-EMAIL-CUSTOM',
      questionText: 'Which email provider will send confirmation emails?',
      relatedTopic: 'Email Confirmations',
      answerText: EMAIL_ANSWER_TEXT,
    }),
    makeAnswer({
      questionId: 'Q5', // Normally email was Q5; here Q5 is Content Delivery!
      questionStableId: 'QST-CONTENT-CUSTOM',
      questionText: 'When will the client provide the event details?',
      relatedTopic: 'Event Details',
      answerText: CONTENT_SCHEDULE_TEXT,
    }),
    makeAnswer({
      questionId: 'Q9', // Payment moved to Q9!
      questionStableId: 'QST-PAYMENT-CUSTOM',
      questionText: 'Which payment gateway will be used for ticket checkout?',
      relatedTopic: 'Payment Gateway',
      answerText: PAYMENT_ANSWER_TEXT,
    }),
  ];

  const result = reanalyzeRequestRuleBased({
    originalRequest: EVENT_BOOKING_REQUEST,
    answers: reorderedAnswers,
    clarificationRound: 1,
    fallbackReason: 'Scenario F reordered fixture test',
  });

  const { payment, email, content } = getDependencyRisksByTopic(result.risks);
  assert.ok(payment && email && content);

  assert.equal(payment.status, 'Resolved');
  assert.ok(payment.resolutionNote?.includes('Q9') && payment.resolutionNote?.includes('Razorpay'));

  assert.equal(email.status, 'Resolved');
  assert.ok(email.resolutionNote?.includes('Q1') && email.resolutionNote?.includes('Resend'));

  assert.equal(content.status, 'Open');
  assert.equal(content.dependencyState, 'decision_resolved_dependency_pending');
  assert.ok(content.resolutionNote?.includes('Q5') && content.resolutionNote?.includes('20 December 2026'));
});

test('Scenario G: Multiple clarification cycles preserve stable risk IDs and prior answers without drift', () => {
  const ans1 = makeAnswer({
    questionId: 'Q1',
    questionStableId: 'QST-PAY-1',
    questionText: 'Which payment gateway will be used?',
    relatedTopic: 'Dependency Risks',
    answerText: PAYMENT_ANSWER_TEXT,
    decisionKey: 'decision:payment_provider',
    roundNumber: 1,
  });

  const round1 = reanalyzeRequestRuleBased({
    originalRequest: EVENT_BOOKING_REQUEST,
    answers: [ans1],
    clarificationRound: 1,
    fallbackReason: 'Round 1',
  });

  const r1Risks = getDependencyRisksByTopic(round1.risks);
  assert.equal(r1Risks.payment?.status, 'Resolved');
  assert.equal(r1Risks.email?.status, 'Needs Clarification');
  assert.equal(r1Risks.content?.status, 'Needs Clarification');

  const prevRisksRound1 = (round1.risks ?? []).map((r) => ({
    id: r.id,
    stableId: r.stableId,
    category: r.category,
    title: r.title,
    status: r.status,
  }));

  // Round 2: Q1 is now Email Provider because Payment Gateway question disappeared!
  const ans2 = makeAnswer({
    questionId: 'Q1',
    questionStableId: 'QST-EMAIL-1',
    questionText: 'Which email service provider will send confirmations?',
    relatedTopic: 'Dependency Risks',
    answerText: EMAIL_ANSWER_TEXT,
    decisionKey: 'decision:email_provider',
    roundNumber: 2,
  });

  // Verify mergeMultiRoundAnswers does NOT collide Round 1 Q1 with Round 2 Q1!
  const mergedR2 = mergeMultiRoundAnswers([ans1], [ans2]);
  assert.equal(mergedR2.length, 2, 'Prior Round 1 Q1 and Round 2 Q1 with distinct stable IDs must both be preserved');

  const round2 = reanalyzeRequestRuleBased({
    originalRequest: EVENT_BOOKING_REQUEST,
    priorAnswers: [ans1],
    answers: [ans2],
    previousRisks: prevRisksRound1,
    clarificationRound: 2,
    fallbackReason: 'Round 2',
  });

  const r2Risks = getDependencyRisksByTopic(round2.risks);
  assert.equal(r2Risks.payment?.stableId, r1Risks.payment?.stableId, 'Payment risk stableId must persist across rounds');
  assert.equal(r2Risks.email?.stableId, r1Risks.email?.stableId, 'Email risk stableId must persist across rounds');
  assert.equal(r2Risks.content?.stableId, r1Risks.content?.stableId, 'Content risk stableId must persist across rounds');

  assert.equal(r2Risks.payment?.status, 'Resolved');
  assert.ok(r2Risks.payment?.resolutionNote?.includes('Razorpay'));
  assert.equal(r2Risks.email?.status, 'Resolved');
  assert.ok(r2Risks.email?.resolutionNote?.includes('Resend'));
  assert.equal(r2Risks.content?.status, 'Needs Clarification');
  assert.equal(r2Risks.content?.dependencyState, 'unresolved');

  // Round 3: Content delivery schedule
  const ans3 = makeAnswer({
    questionId: 'Q1',
    questionStableId: 'QST-CONTENT-1',
    questionText: 'When will the client deliver event details?',
    relatedTopic: 'Dependency Risks',
    answerText: CONTENT_SCHEDULE_TEXT,
    decisionKey: 'decision:content_delivery',
    roundNumber: 3,
  });

  const round3 = reanalyzeRequestRuleBased({
    originalRequest: EVENT_BOOKING_REQUEST,
    priorAnswers: [ans1, ans2],
    answers: [ans3],
    previousRisks: (round2.risks ?? []).map((r) => ({
      id: r.id,
      stableId: r.stableId,
      category: r.category,
      title: r.title,
      status: r.status,
    })),
    clarificationRound: 3,
    fallbackReason: 'Round 3',
  });

  const r3Risks = getDependencyRisksByTopic(round3.risks);
  assert.equal(r3Risks.payment?.status, 'Resolved');
  assert.ok(r3Risks.payment?.resolutionNote?.includes('Razorpay'));
  assert.equal(r3Risks.email?.status, 'Resolved');
  assert.ok(r3Risks.email?.resolutionNote?.includes('Resend'));
  assert.equal(r3Risks.content?.status, 'Open');
  assert.equal(r3Risks.content?.dependencyState, 'decision_resolved_dependency_pending');
  assert.ok(r3Risks.content?.resolutionNote?.includes('20 December 2026'));
});

test('Deterministic validator strips cross-assigned Gemini AI risk claims and enforces exact domain answers', () => {
  const ansPayment = makeAnswer({
    questionId: 'Q1',
    questionText: 'Which payment gateway will be used?',
    relatedTopic: 'Dependency Risks',
    answerText: PAYMENT_ANSWER_TEXT,
  });
  const ansEmail = makeAnswer({
    questionId: 'Q5',
    questionText: 'Which email provider will be used?',
    relatedTopic: 'Dependency Risks',
    answerText: EMAIL_ANSWER_TEXT,
  });

  // Simulate the exact QA 4 bug coming from an LLM response:
  // Gemini attaches Razorpay (Q1) to Email Provider and Resend (Q5) to Pending Event Details!
  const corruptedAiRisks = [
    {
      category: 'Dependency Risks' as const,
      title: 'Unselected Email Service Provider',
      severity: 'Medium' as const,
      explanation: 'Email provider was unselected.',
      potentialImpact: 'Cannot send confirmation emails.',
      recommendedResolution: 'Select email provider.',
      clarificationQuestion: 'Which email provider?',
      relatedRequirements: ['Email confirmations'],
      supportingQuotes: [
        'We have not selected a payment gateway or email provider yet.',
        PAYMENT_ANSWER_TEXT, // WRONG: payment answer smuggled onto Email risk!
      ],
      status: 'Resolved' as const,
      resolutionNote: `Resolved via Q1: "${PAYMENT_ANSWER_TEXT}"`,
    },
    {
      category: 'Dependency Risks' as const,
      title: 'Pending Event Details from Client',
      severity: 'Medium' as const,
      explanation: 'Client will provide event details later.',
      potentialImpact: 'Blocks event setup.',
      recommendedResolution: 'Confirm delivery date.',
      clarificationQuestion: 'When will event details be provided?',
      relatedRequirements: ['Event details'],
      supportingQuotes: [
        'The client will provide event details later.',
        EMAIL_ANSWER_TEXT, // WRONG: email answer smuggled onto Event Details risk!
      ],
      status: 'Resolved' as const,
      resolutionNote: `Resolved via Q5: "${EMAIL_ANSWER_TEXT}"`,
    },
  ];

  const validated = validateAndEnrichRisks({
    originalRequest: EVENT_BOOKING_REQUEST,
    rawRisks: corruptedAiRisks,
    confirmedRequirements: [],
    unclearRequirements: [],
    missingInformation: [],
    clarificationAnswers: [ansPayment, ansEmail],
  });

  const { payment, email, content } = getDependencyRisksByTopic(validated);
  assert.ok(payment && email && content);

  assert.equal(payment.status, 'Resolved');
  assert.ok(payment.resolutionNote?.includes('Razorpay'));

  assert.equal(email.status, 'Resolved');
  assert.ok(email.resolutionNote?.includes('Resend'));
  assert.ok(
    email.supportingEvidence.every((e) => !e.quote.includes('Razorpay')),
    'Smuggled Razorpay quote MUST be stripped from Email Provider risk'
  );

  assert.equal(content.status, 'Needs Clarification', 'Unanswered Event Details risk MUST NOT be marked Resolved by smuggled Resend quote');
  assert.equal(content.resolutionNote, undefined);
  assert.ok(
    content.supportingEvidence.every((e) => !e.quote.includes('Resend')),
    'Smuggled Resend quote MUST be stripped from Pending Event Details risk'
  );
});

test('Section 6: Plainly worded "with payment integration" stays Confirmed without false "Incomplete evidence fragment" question', () => {
  const rawExtraction: RawGeminiExtraction = {
    projectTitle: 'Online Event Booking Platform',
    projectOverview: 'Event booking platform with payments, email confirmations, and QR-code tickets.',
    objectives: ['Enable online event ticket booking with QR codes'],
    confirmedRequirements: [
      {
        title: 'Online event booking platform',
        description: 'Build an online event booking platform.',
        category: 'Goal & Audience',
        supportingQuote: 'Create an online event booking platform',
        isExclusion: false,
      },
      {
        title: 'Payment integration',
        description: 'Support online payment integration for ticket purchases.',
        category: 'Features & Functionality',
        supportingQuote: 'with payment integration',
        isExclusion: false,
      },
      {
        title: 'Email confirmations',
        description: 'Send email confirmations after booking.',
        category: 'Features & Functionality',
        supportingQuote: 'email confirmations',
        isExclusion: false,
      },
      {
        title: 'QR-code tickets',
        description: 'Generate QR-code tickets for booked events.',
        category: 'Features & Functionality',
        supportingQuote: 'and QR-code tickets',
        isExclusion: false,
      },
    ],
    unclearRequirements: [],
    missingInformation: [],
    clientQuestions: [],
    deliverables: [],
    constraints: [],
    pendingDecisions: [],
    recommendedNextSteps: ['Select payment gateway and email provider.'],
  };

  const gate23 = runDeterministicGates(EVENT_BOOKING_REQUEST, rawExtraction, []);
  const gate4 = runDeterministicSemanticGate(gate23, []);

  const paymentConfirmed = gate4.confirmedRequirements.find((c) => /payment\s+integration/i.test(c.title));
  assert.ok(paymentConfirmed, '"with payment integration" must remain Confirmed after Gate 2/3/4');
  assert.equal(paymentConfirmed.supportingQuote, 'payment integration', 'Leading "with " connector should normalize to exact verified substring');
  assert.equal(paymentConfirmed.quoteVerification.matchType, 'exact');

  const qrConfirmed = gate4.confirmedRequirements.find((c) => /qr-code/i.test(c.title));
  assert.ok(qrConfirmed, '"and QR-code tickets" must remain Confirmed after Gate 2/3/4');
  assert.equal(qrConfirmed.supportingQuote, 'QR-code tickets');

  const falseFragmentDowngrade = gate4.unclearRequirements.find((u) =>
    /incomplete evidence fragment/i.test(u.downgradeReason ?? '')
  );
  assert.equal(falseFragmentDowngrade, undefined, 'Must NOT falsely downgrade positive connector phrases as incomplete fragments');

  const redundantQuestion = gate23.clientQuestions.find((q) =>
    /please confirm the exact requirement intended by/i.test(q.question)
  );
  assert.equal(redundantQuestion, undefined, 'Must NOT generate redundant High-priority confirmation question for clear payment integration');
});

test('Section 7: Bakery readiness never reaches 100% while "Missing Payment Integration Strategy" is listed, and Visual Design stays positive', () => {
  const bakeryRequest =
    'I want a modern bakery website where customers can browse cakes and place orders. It should look premium and launch quickly.';

  const paymentMethodsAnswer = makeAnswer({
    questionId: 'Q1',
    questionText: 'Which customer payment methods should be supported (UPI, cards, Cash on Delivery)?',
    relatedTopic: 'Payment Methods',
    answerText: 'UPI and Cash on Delivery',
  });
  const designAnswer = makeAnswer({
    questionId: 'Q2',
    questionText: 'What visual style do you prefer, and can you share example websites?',
    relatedTopic: 'Visual Design',
    answerText: 'Premium minimalist style with warm neutral colours; we do not have example websites.',
  });

  // Verify decision key separates payment methods from payment integration strategy
  const methodsQ: ClientQuestion = {
    id: 'Q1',
    priority: 'High',
    question: 'Which customer payment methods (UPI, cards, cash on delivery) should be supported?',
    relatedTopic: 'Payment Methods',
    relatedItemIds: [],
    whyItMatters: 'Determines checkout options.',
  };
  const strategyQ: ClientQuestion = {
    id: 'Q2',
    priority: 'High',
    question: 'Which payment gateway or payment integration strategy will be used?',
    relatedTopic: 'Payment Integration Strategy',
    relatedItemIds: [],
    whyItMatters: 'Determines technical integration.',
  };
  assert.equal(classifyQuestionDecisionKey(methodsQ), 'decision:payment_methods');
  assert.equal(classifyQuestionDecisionKey(strategyQ), 'decision:payment_provider');

  // Simulate Gemini returning 0 missingInformation while still listing "Missing Payment Integration Strategy" in pendingDecisions!
  const rawBakery: RawGeminiExtraction = {
    projectTitle: 'Artisan Bakery Website',
    projectOverview: 'Bakery ordering website.',
    objectives: ['Allow customers to browse cakes and order online.'],
    confirmedRequirements: [
      {
        title: 'Bakery Website',
        description: 'Build a website for the bakery.',
        category: 'Goal & Audience',
        supportingQuote: 'bakery website',
        isExclusion: false,
      },
      {
        title: 'Cake Browsing & Ordering',
        description: 'Customers can browse cakes and place orders.',
        category: 'Features & Functionality',
        supportingQuote: 'customers can browse cakes and place orders',
        isExclusion: false,
      },
      {
        title: 'Payment Methods',
        description: 'Support UPI and Cash on Delivery.',
        category: 'Features & Functionality',
        supportingQuote: 'UPI and Cash on Delivery',
        isExclusion: false,
      },
      {
        title: 'Visual Design Direction',
        description: 'Premium minimalist style with warm neutral colours.',
        category: 'Design & Branding',
        supportingQuote: 'Premium minimalist style with warm neutral colours; we do not have example websites.',
        isExclusion: false,
      },
    ],
    unclearRequirements: [],
    missingInformation: [],
    clientQuestions: [],
    deliverables: [],
    constraints: [],
    pendingDecisions: ['Missing Payment Integration Strategy'],
    recommendedNextSteps: ['Confirm payment integration strategy.'],
  };

  const gate23 = runDeterministicGates(bakeryRequest, rawBakery, [paymentMethodsAnswer, designAnswer]);
  const gate4 = runDeterministicSemanticGate(gate23, [paymentMethodsAnswer, designAnswer]);
  const assembled = assembleBriefAnalysis({
    originalRequest: bakeryRequest,
    raw: rawBakery,
    gate2And3: gate23,
    gate4,
    modelUsed: 'gemini-3.1-flash-lite',
    modelCallsUsed: 1,
    appliedClarificationAnswers: [paymentMethodsAnswer, designAnswer],
  });

  // Readiness must NOT be 100% because "Missing Payment Integration Strategy" was flagged as unresolved!
  assert.ok(assembled.missingInformation.length >= 1, 'Missing Payment Integration Strategy must be represented in missingInformation');
  assert.ok(
    assembled.missingInformation.some((m) => /payment\s+integration\s+strategy/i.test(m.title)),
    'Must materialize Payment Integration Strategy under missingInformation'
  );
  assert.ok(
    assembled.readinessScore.score < 100,
    `Readiness score must be < 100 when Payment Integration Strategy is missing, got ${assembled.readinessScore.score}`
  );
  const expectedScore = calculateReadinessScore(
    assembled.confirmedRequirements.length,
    assembled.unclearRequirements.length,
    assembled.missingInformation.length
  ).score;
  assert.equal(assembled.readinessScore.score, expectedScore, 'Readiness formula must remain exact');

  // Visual Design must stay Positive Confirmed (NEVER excluded) and missing references recorded separately
  const visualReq = assembled.confirmedRequirements.find((c) => /visual\s+design/i.test(c.title));
  assert.ok(visualReq, 'Visual Design must be Confirmed');
  assert.equal(visualReq.isExclusion, false, 'Visual Design with "we do not have example websites" must NEVER be an exclusion');
  assert.ok(
    assembled.constraints.some((c) => /example\/reference websites|we do not have example websites/i.test(c)),
    'Missing reference websites must be recorded separately under constraints'
  );
});

test('Gemini failure fallback during re-analysis preserves answers and deterministic risk traceability', async () => {
  const ansPayment = makeAnswer({
    questionId: 'Q1',
    questionText: 'Which payment gateway will be used?',
    relatedTopic: 'Dependency Risks',
    answerText: PAYMENT_ANSWER_TEXT,
  });
  const ansEmail = makeAnswer({
    questionId: 'Q5',
    questionText: 'Which email provider will be used?',
    relatedTopic: 'Dependency Risks',
    answerText: EMAIL_ANSWER_TEXT,
  });
  const ansContent = makeAnswer({
    questionId: 'Q6',
    questionText: 'When will event details be provided?',
    relatedTopic: 'Dependency Risks',
    answerText: CONTENT_SCHEDULE_TEXT,
  });

  const fallbackResult = await reanalyzeClientRequest(
    {
      originalRequest: EVENT_BOOKING_REQUEST,
      clarificationRound: 1,
      priorAnswers: [],
      answers: [ansPayment, ansEmail, ansContent],
    },
    undefined,
    { _forceFailureForTest: new Error('Simulated 503 Gemini outage') }
  );

  assert.equal(fallbackResult.analysisMode, 'rule-based-fallback');
  const { payment, email, content } = getDependencyRisksByTopic(fallbackResult.risks);
  assert.equal(payment?.status, 'Resolved');
  assert.ok(payment?.resolutionNote?.includes('Razorpay'));
  assert.equal(email?.status, 'Resolved');
  assert.ok(email?.resolutionNote?.includes('Resend'));
  assert.equal(content?.status, 'Open');
  assert.equal(content?.dependencyState, 'decision_resolved_dependency_pending');
  assert.ok(content?.resolutionNote?.includes('20 December 2026'));
});

test('localStorage persistence preserves stable IDs and gracefully recovers corrupted state', () => {
  const store = new Map<string, string>();
  const mockLocalStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
  };
  const originalWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window: unknown }).window = { localStorage: mockLocalStorage };

  try {
    const analysis = reanalyzeRequestRuleBased({
      originalRequest: EVENT_BOOKING_REQUEST,
      answers: [
        makeAnswer({
          questionId: 'Q1',
          questionText: 'Which payment gateway will be used?',
          relatedTopic: 'Dependency Risks',
          answerText: PAYMENT_ANSWER_TEXT,
        }),
      ],
      clarificationRound: 1,
      fallbackReason: 'Storage test',
    });

    const saved = saveProjectStateToStorage({
      draftText: EVENT_BOOKING_REQUEST,
      originalAnalysis: analysis,
      latestAnalysis: analysis,
      clarificationAnswers: {},
      clarificationHistory: [],
      customBriefText: 'BriefReady Round 3 final independent QA completed by Team NEXORA.',
    });
    assert.equal(saved, true);

    const loaded = loadProjectStateFromStorage();
    assert.equal(loaded.recoveredFromCorruption, false);
    assert.equal(
      loaded.state?.customBriefText,
      'BriefReady Round 3 final independent QA completed by Team NEXORA.'
    );
    assert.ok(loaded.state?.latestAnalysis?.risks?.every((r) => Boolean(r.stableId)));

    // Corrupt storage and verify graceful recovery
    store.set(STORAGE_PROJECT_KEY, '{corrupted-json');
    const recovered = loadProjectStateFromStorage();
    assert.equal(recovered.recoveredFromCorruption, true);
    assert.equal(recovered.state, null);
  } finally {
    if (originalWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window: unknown }).window = originalWindow;
    }
  }
});

test('Actual PDF binary generation (short & long briefs) includes manual edits, risk resolution evidence, and pending dependencies', () => {
  const manualEditSentence = 'BriefReady Round 3 final independent QA completed by Team NEXORA.';

  const ansPayment = makeAnswer({
    questionId: 'Q1',
    questionText: 'Which payment gateway will be used?',
    relatedTopic: 'Dependency Risks',
    answerText: PAYMENT_ANSWER_TEXT,
  });
  const ansEmail = makeAnswer({
    questionId: 'Q5',
    questionText: 'Which email provider will be used?',
    relatedTopic: 'Dependency Risks',
    answerText: EMAIL_ANSWER_TEXT,
  });
  const ansContent = makeAnswer({
    questionId: 'Q6',
    questionText: 'When will the client provide event details?',
    relatedTopic: 'Dependency Risks',
    answerText: CONTENT_SCHEDULE_TEXT,
  });

  const shortAnalysis = reanalyzeRequestRuleBased({
    originalRequest: `${EVENT_BOOKING_REQUEST} Budget cap is ₹85,000. Do not build a native mobile app.`,
    answers: [ansPayment, ansEmail, ansContent],
    clarificationRound: 1,
    fallbackReason: 'PDF short brief test',
  });

  const customEditedBrief = `# ${shortAnalysis.projectTitle}\n\n${manualEditSentence}\n\nBudget: ₹85,000.`;

  const shortModel = preparePdfExportModel({
    analysis: shortAnalysis,
    customBriefText: customEditedBrief,
  });
  assert.equal(shortModel.hasCustomBriefEdits, true);
  assert.ok(shortModel.latestEditedBriefText?.includes(manualEditSentence));
  assert.ok(shortModel.latestEditedBriefText?.includes('INR 85,000'), 'INR symbol must be sanitized for Helvetica PDF');
  assert.ok(
    shortModel.riskRows.some((row) => row[1].includes('Schedule Confirmed - Dependency Pending')),
    'PDF risk table must clearly distinguish schedule-confirmed/dependency-pending status'
  );
  assert.ok(
    shortModel.riskRows.some((row) => row[3].includes('20 December 2026') && row[3].includes('Outstanding Dependency:')),
    'PDF risk table must include outstanding dependency note'
  );

  const shortPdf = generateProjectBriefPdfBytes({
    analysis: shortAnalysis,
    customBriefText: customEditedBrief,
    compress: false,
  });
  assert.equal(shortPdf.ok, true);
  if (!shortPdf.ok) return;
  const shortRaw = Buffer.from(shortPdf.bytes).toString('latin1');

  assert.ok(shortPdf.bytes.length > 4000, `Short PDF should be a substantial binary, got ${shortPdf.bytes.length} bytes`);
  assert.ok(shortRaw.startsWith('%PDF-'), 'Short PDF must start with %PDF- header');
  assert.ok(shortRaw.includes('%%EOF'), 'Short PDF must end with %%EOF marker');
  assert.ok(shortRaw.includes('BriefReady Round 3 final independent QA completed by Team NEXORA.'), 'Uncompressed PDF stream must contain exact manually edited sentence');
  assert.ok(shortRaw.includes('INR 85,000'), 'Uncompressed PDF stream must contain sanitized INR 85,000');
  assert.ok(shortRaw.includes('20 December 2026'), 'Uncompressed PDF stream must contain confirmed delivery date');
  assert.ok(shortRaw.includes('Razorpay') && shortRaw.includes('Resend'), 'Uncompressed PDF stream must contain validated resolution answers');
  assert.ok(shortPdf.pageCount >= 1);

  // Build a long multi-page brief (20+ requirements, multiple risks, long edited text)
  const longAnalysis: BriefAnalysis = {
    ...shortAnalysis,
    confirmedRequirements: Array.from({ length: 14 }, (_, idx) => ({
      ...shortAnalysis.confirmedRequirements[0],
      id: `C${idx + 1}`,
      stableId: `REQ-LONG-${idx + 1}`,
      title: `Long Requirement Module ${idx + 1}`,
      description: `Detailed production specification for module ${idx + 1} with acceptance checks and budget ceiling ₹${(idx + 1) * 10000}.`,
      supportingQuote: shortAnalysis.confirmedRequirements[0]?.supportingQuote ?? 'online event booking platform',
      isExclusion: idx === 13,
      constraintKind: idx === 13 ? 'exclusion' : undefined,
    })),
    unclearRequirements: Array.from({ length: 6 }, (_, idx) => ({
      id: `U${idx + 1}`,
      stableId: `REQ-UNCL-${idx + 1}`,
      title: `Unclear Detail ${idx + 1}`,
      supportingQuote: 'event details later',
      quoteVerification: {
        matchType: 'exact',
        originalQuote: 'event details later',
        matchedText: 'event details later',
        startOffset: 0,
        endOffset: 19,
        source: 'original_request',
      },
      explanation: `Needs explicit quantitative threshold for detail ${idx + 1}.`,
      suggestedQuestion: `What measurable target applies to detail ${idx + 1}?`,
      category: 'Features & Functionality',
      needsHumanReview: false,
    })),
  };

  const longCustomBrief = [
    `# ${longAnalysis.projectTitle}`,
    manualEditSentence,
    ...Array.from(
      { length: 22 },
      (_, i) => `- Milestone ${i + 1}: Complete verification deliverable ${i + 1} within ₹25,000 allocation.`
    ),
  ].join('\n');

  const longPdf = generateProjectBriefPdfBytes({
    analysis: longAnalysis,
    customBriefText: longCustomBrief,
    compress: false,
  });
  assert.equal(longPdf.ok, true);
  if (!longPdf.ok) return;
  const longRaw = Buffer.from(longPdf.bytes).toString('latin1');

  assert.ok(longPdf.pageCount >= 2, `Long brief PDF should paginate across multiple pages, got ${longPdf.pageCount}`);
  assert.ok(longRaw.startsWith('%PDF-'));
  assert.ok(longRaw.includes('%%EOF'));
  assert.ok(longRaw.includes(manualEditSentence));
  assert.ok(!longRaw.includes('<script'), 'PDF must never contain raw HTML/script artifacts');
});
