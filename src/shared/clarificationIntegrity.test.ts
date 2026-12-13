import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assembleBriefAnalysis,
  buildReadinessDependencyDistinctionNote,
  calculateReadinessScore,
  deduplicateClientQuestions,
  formatBriefToMarkdown,
  incorporateClarificationAnswers,
  reconcileWithAuthoritativePreviousRequirements,
  runDeterministicGates,
  runDeterministicSemanticGate,
  type PreviousRequirementRef,
  type QuestionIdContext,
} from './verification.ts';
import {
  ensureStableAnswerId,
  mergeRiskQuestionsIntoClientQuestions,
  validateAndEnrichRisks,
} from './riskDetection.ts';
import { reanalyzeRequestRuleBased } from './clarification.ts';
import { analyzeRequestRuleBased } from './ruleBasedFallback.ts';
import { preparePdfExportModel, generateProjectBriefPdfBytes } from '../utils/pdfExport.ts';
import { StoredProjectStateSchema } from './schema.ts';
import type { BriefAnalysis, ClarificationAnswer, ClientQuestion } from './types.ts';
import type { RawGeminiExtraction } from './schema.ts';

const EVENT_BOOKING_REQUEST =
  'Create an online event booking platform with payment integration, email confirmations and QR-code tickets. We have not selected a payment gateway or email provider yet. The client will provide event details later.';

const BAKERY_REQUEST =
  'Build a website for our local artisan bakery where customers can browse cakes and pastries, place online orders, and pay online. No subscription box feature. We want it to look premium and clean.';

function toPreviousRefs(analysis: BriefAnalysis): PreviousRequirementRef[] {
  return [
    ...analysis.confirmedRequirements.map((c) => ({
      id: c.id,
      stableId: c.stableId,
      title: c.title,
      category: c.category,
      status: 'confirmed' as const,
      isExclusion: c.isExclusion,
      constraintKind: c.constraintKind,
      description: c.description,
      supportingQuote: c.supportingQuote,
      matchType: c.quoteVerification.matchType,
      startOffset: c.quoteVerification.startOffset,
      endOffset: c.quoteVerification.endOffset,
      evidenceSource: c.evidenceSource,
      evidenceQuestionId: c.evidenceQuestionId,
      evidenceAnswerId: c.evidenceAnswerId,
      historicalEvidence: c.historicalEvidence,
    })),
    ...analysis.unclearRequirements.map((u) => ({
      id: u.id,
      stableId: u.stableId,
      title: u.title,
      category: u.category,
      status: 'unclear' as const,
      supportingQuote: u.supportingQuote,
      matchType: u.quoteVerification.matchType,
      startOffset: u.quoteVerification.startOffset,
      endOffset: u.quoteVerification.endOffset,
      evidenceSource: u.evidenceSource,
      evidenceQuestionId: u.evidenceQuestionId,
      evidenceAnswerId: u.evidenceAnswerId,
      explanation: u.explanation,
      suggestedQuestion: u.suggestedQuestion,
      cueTags: u.cueTags,
      downgradedFromConfirmed: u.downgradedFromConfirmed,
      downgradeReason: u.downgradeReason,
    })),
    ...analysis.missingInformation.map((m) => ({
      id: m.id,
      stableId: m.stableId,
      title: m.title,
      category: m.category,
      status: 'missing' as const,
      whyItMatters: m.whyItMatters,
      suggestedQuestion: m.suggestedQuestion,
      priority: m.priority,
    })),
  ];
}

function buildQuestionIdContext(
  prevAnalysis: BriefAnalysis,
  usedIds: string[]
): QuestionIdContext {
  return {
    previousQuestions: prevAnalysis.clientQuestions.map((q) => ({
      id: q.id,
      stableId: q.stableId,
      decisionKey: q.decisionKey,
      question: q.question,
      relatedTopic: q.relatedTopic,
      priority: q.priority,
      sourceType: q.sourceType,
      relatedRiskStableIds: q.relatedRiskStableIds,
      relatedRequirementStableIds: q.relatedRequirementStableIds,
    })),
    usedQuestionIds: Array.from(new Set([...usedIds, ...prevAnalysis.clientQuestions.map((q) => q.id)])),
    nextQuestionNumber: prevAnalysis.nextQuestionNumber,
  };
}

// =========================================================================
// 1. QA 6 HIGH-SEVERITY BUG #1: Authoritative preservation when AI drops
//    unanswered missing requirements during partial clarification regeneration
// =========================================================================
test('QA6 Bug #1: unanswered missing requirements (budget, timeline, audience, hosting) are strictly preserved when AI returns missingInformation: []', () => {
  // Initial analysis has 3 confirmed + 4 missing (Budget, Timeline, Target Audience, Hosting/Platform) = 7 total
  const initial = analyzeRequestRuleBased(EVENT_BOOKING_REQUEST, 'test');
  const prevRefs = toPreviousRefs(initial);
  const initialMissingCount = initial.missingInformation.length;
  assert.ok(initialMissingCount >= 3, `Expected >=3 missing requirements initially, got ${initialMissingCount}`);

  // Simulate Cycle 1: user answers ONLY payment gateway, email provider, and event delivery schedule
  // and does NOT answer budget, timeline, target audience, or hosting/platform.
  const answers: ClarificationAnswer[] = (
    [
      {
        questionId: 'Q1',
        questionStableId: 'QST-PAY-01',
        decisionKey: 'decision:payment_provider',
        questionText: 'Which payment gateway will be used?',
        relatedTopic: 'Dependency Risks: Unselected payment gateway',
        status: 'answered' as const,
        answerText: 'Use Razorpay as the payment gateway.',
        roundNumber: 1,
        updatedAt: '2026-12-12T00:00:00.000Z',
      },
      {
        questionId: 'Q2',
        questionStableId: 'QST-EMAIL-01',
        decisionKey: 'decision:email_provider',
        questionText: 'Which email provider will be used for confirmations?',
        relatedTopic: 'Dependency Risks: Unselected email or messaging provider',
        status: 'answered' as const,
        answerText: 'Use Resend for transactional email confirmations.',
        roundNumber: 1,
        updatedAt: '2026-12-12T00:00:01.000Z',
      },
      {
        questionId: 'Q3',
        questionStableId: 'QST-CONTENT-01',
        decisionKey: 'decision:content_delivery',
        questionText: 'When will the client provide the event details?',
        relatedTopic: 'Dependency Risks: Pending client-provided content or external assets',
        status: 'answered' as const,
        answerText: 'The client will deliver all event details on 20 December 2026.',
        roundNumber: 1,
        updatedAt: '2026-12-12T00:00:02.000Z',
      },
    ] satisfies ClarificationAnswer[]
  ).map((a) => ({ ...a, answerId: ensureStableAnswerId(a) }));

  // Simulate a buggy Gemini re-analysis response that returns missingInformation: []
  const buggyGeminiOutput: RawGeminiExtraction = {
    projectTitle: 'Online Event Booking Platform',
    projectOverview: 'Event booking platform with Razorpay, Resend, and QR tickets.',
    objectives: ['Enable online event ticket booking with QR tickets'],
    confirmedRequirements: [
      {
        title: 'Online Event Booking & QR Tickets',
        description: 'Build an event booking platform with QR-code tickets.',
        supportingQuote: 'Create an online event booking platform with payment integration, email confirmations and QR-code tickets.',
        category: 'Features & Functionality',
        isExclusion: false,
      },
      {
        title: 'Payment Gateway (Razorpay)',
        description: 'Integrate Razorpay for event payments.',
        supportingQuote: 'Use Razorpay as the payment gateway.',
        category: 'Tech & Hosting',
        isExclusion: false,
      },
      {
        title: 'Email Provider (Resend)',
        description: 'Send email confirmations via Resend.',
        supportingQuote: 'Use Resend for transactional email confirmations.',
        category: 'Tech & Hosting',
        isExclusion: false,
      },
      {
        title: 'Event Details Delivery Schedule',
        description: 'Client will provide event details on 20 December 2026.',
        supportingQuote: 'The client will deliver all event details on 20 December 2026.',
        category: 'Content & Data',
        isExclusion: false,
      },
    ],
    unclearRequirements: [],
    missingInformation: [], // BUGGY AI OMISSION!
    deliverables: [],
    clientQuestions: [],
    constraints: [],
    pendingDecisions: [],
    recommendedNextSteps: ['Confirm remaining budget and timeline'],
    risks: [],
  };

  const gate2And3 = runDeterministicGates(EVENT_BOOKING_REQUEST, buggyGeminiOutput, answers);
  const gate4 = runDeterministicSemanticGate(gate2And3, answers);
  const incorporated = incorporateClarificationAnswers({
    originalRequest: EVENT_BOOKING_REQUEST,
    confirmedRequirements: gate4.confirmedRequirements,
    unclearRequirements: gate4.unclearRequirements,
    missingInformation: gate2And3.missingInformation,
    clarificationAnswers: answers,
  });

  const reconciled = reconcileWithAuthoritativePreviousRequirements({
    originalRequest: EVENT_BOOKING_REQUEST,
    previousRequirements: prevRefs,
    confirmedRequirements: incorporated.confirmedRequirements,
    unclearRequirements: incorporated.unclearRequirements,
    missingInformation: incorporated.missingInformation,
    clarificationAnswers: answers,
  });

  const risks = validateAndEnrichRisks({
    originalRequest: EVENT_BOOKING_REQUEST,
    rawRisks: buggyGeminiOutput.risks,
    confirmedRequirements: reconciled.confirmedRequirements,
    unclearRequirements: reconciled.unclearRequirements,
    missingInformation: reconciled.missingInformation,
    clarificationAnswers: answers,
  });

  const qCtx = buildQuestionIdContext(initial, answers.map((a) => a.questionId));
  const mergedQuestions = mergeRiskQuestionsIntoClientQuestions(
    [...gate2And3.clientQuestions, ...reconciled.preservedQuestions],
    risks,
    answers,
    reconciled.confirmedRequirements.filter((c) => c.isExclusion),
    qCtx
  );

  const finalBrief = assembleBriefAnalysis({
    originalRequest: EVENT_BOOKING_REQUEST,
    raw: buggyGeminiOutput,
    gate2And3: { ...gate2And3, missingInformation: reconciled.missingInformation },
    gate4: {
      ...gate4,
      confirmedRequirements: reconciled.confirmedRequirements,
      unclearRequirements: reconciled.unclearRequirements,
    },
    modelUsed: 'gemini-3.1-flash-lite',
    modelCallsUsed: 1,
    risks,
    clientQuestionsOverride: mergedQuestions,
    clarificationRound: 1,
    clarificationTrace: incorporated.clarificationTrace,
    appliedClarificationAnswers: answers,
    previousRequirements: prevRefs,
    questionIdContext: qCtx,
  });

  // Unanswered missing requirements MUST be preserved and readiness MUST NOT artificially hit 100%!
  assert.ok(
    finalBrief.missingInformation.length >= 3,
    `Expected unanswered missing requirements to be preserved (>=3), got ${finalBrief.missingInformation.length}`
  );
  assert.ok(
    finalBrief.readinessScore.score < 100,
    `Readiness score must NOT artificially jump to 100% while budget/timeline/audience remain unanswered (got ${finalBrief.readinessScore.score}%)`
  );
  assert.ok(
    finalBrief.missingInformation.some((m) => /budget/i.test(m.title)),
    'Budget missing requirement must be preserved'
  );
  assert.ok(
    finalBrief.missingInformation.some((m) => /timeline|deadline|launch\s+date/i.test(`${m.title} ${m.category}`)),
    'Timeline/deadline missing requirement must be preserved'
  );
  assert.ok(
    finalBrief.clientQuestions.length >= 3,
    'Follow-up clarification questions for preserved missing requirements must remain open'
  );
});

// =========================================================================
// 2. QA 6 HIGH-SEVERITY BUG #2: Globally unique, never-reused question IDs
//    across sequential clarification cycles (Scenarios A -> B -> C -> D)
// =========================================================================
test('QA6 Bug #2: question display IDs are NEVER reused across sequential cycles and answered Q1 never collides with later cycles', () => {
  // Cycle 0: Initial analysis
  const cycle0 = analyzeRequestRuleBased(EVENT_BOOKING_REQUEST, 'test');
  const qPay = cycle0.clientQuestions.find((q) => /payment\s*gateway/i.test(`${q.relatedTopic} ${q.question}`));
  const qEmail = cycle0.clientQuestions.find((q) => /email/i.test(`${q.relatedTopic} ${q.question}`));
  const qContent = cycle0.clientQuestions.find((q) => /event\s+details|content/i.test(`${q.relatedTopic} ${q.question}`));
  assert.ok(qPay && qEmail && qContent, 'Initial analysis must expose payment, email, and event details questions');

  const usedIds = new Set<string>(cycle0.clientQuestions.map((q) => q.id));

  // Cycle 1 (Scenario B): Answer ONLY payment gateway
  const ans1: ClarificationAnswer = {
    questionId: qPay.id,
    questionStableId: qPay.stableId,
    decisionKey: qPay.decisionKey,
    questionText: qPay.question,
    relatedTopic: qPay.relatedTopic,
    relatedRiskId: qPay.relatedRiskId,
    relatedRiskIds: qPay.relatedRiskIds,
    relatedRiskStableIds: qPay.relatedRiskStableIds,
    status: 'answered',
    answerText: 'We will use Razorpay as our payment gateway.',
    roundNumber: 1,
    updatedAt: '2026-12-12T01:00:00.000Z',
  };
  ans1.answerId = ensureStableAnswerId(ans1);

  const cycle1 = reanalyzeRequestRuleBased({
    originalRequest: EVENT_BOOKING_REQUEST,
    answers: [ans1],
    priorAnswers: [],
    previousRequirements: toPreviousRefs(cycle0),
    previousRisks: (cycle0.risks ?? []).map((r) => ({
      id: r.id,
      stableId: r.stableId,
      title: r.title,
      category: r.category,
      status: r.status,
    })),
    previousQuestions: cycle0.clientQuestions,
    nextQuestionNumber: cycle0.nextQuestionNumber,
    usedQuestionIds: Array.from(usedIds),
    clarificationRound: 1,
    fallbackReason: 'test',
  });

  // Retired qPay.id MUST NOT appear in cycle1.clientQuestions!
  assert.ok(
    !cycle1.clientQuestions.some((q) => q.id === qPay.id),
    `Answered ${qPay.id} must NEVER be reused in Cycle 1 open questions: ${cycle1.clientQuestions.map((q) => q.id).join(', ')}`
  );
  // Email question should preserve its original non-retired ID (qEmail.id)
  const qEmailCycle1 = cycle1.clientQuestions.find((q) => /email/i.test(`${q.relatedTopic} ${q.question}`));
  assert.ok(qEmailCycle1, 'Email provider question must remain open in Cycle 1');
  assert.equal(qEmailCycle1.id, qEmail.id, 'Unanswered email question must keep its original ID across cycles');
  assert.notEqual(qEmailCycle1.id, qPay.id, 'Email question must never adopt retired payment question ID');

  // Payment risk Resolved; Email & Content risks still Open/Needs Clarification
  const payRisk1 = (cycle1.risks ?? []).find((r) => /payment/i.test(r.title));
  const emailRisk1 = (cycle1.risks ?? []).find((r) => /email/i.test(r.title));
  const contentRisk1 = (cycle1.risks ?? []).find((r) => /content|event\s+details/i.test(r.title));
  assert.equal(payRisk1?.status, 'Resolved');
  assert.notEqual(emailRisk1?.status, 'Resolved');
  assert.notEqual(contentRisk1?.status, 'Resolved');

  // Cycle 2 (Scenario C): Answer ONLY email provider
  cycle1.clientQuestions.forEach((q) => usedIds.add(q.id));
  const ans2: ClarificationAnswer = {
    questionId: qEmailCycle1.id,
    questionStableId: qEmailCycle1.stableId,
    decisionKey: qEmailCycle1.decisionKey,
    questionText: qEmailCycle1.question,
    relatedTopic: qEmailCycle1.relatedTopic,
    relatedRiskId: qEmailCycle1.relatedRiskId,
    relatedRiskIds: qEmailCycle1.relatedRiskIds,
    relatedRiskStableIds: qEmailCycle1.relatedRiskStableIds,
    status: 'answered',
    answerText: 'We will use Resend for transactional emails.',
    roundNumber: 2,
    updatedAt: '2026-12-12T02:00:00.000Z',
  };
  ans2.answerId = ensureStableAnswerId(ans2);

  const cycle2 = reanalyzeRequestRuleBased({
    originalRequest: EVENT_BOOKING_REQUEST,
    answers: [ans2],
    priorAnswers: [ans1],
    previousRequirements: toPreviousRefs(cycle1),
    previousRisks: (cycle1.risks ?? []).map((r) => ({
      id: r.id,
      stableId: r.stableId,
      title: r.title,
      category: r.category,
      status: r.status,
    })),
    previousQuestions: cycle1.clientQuestions,
    nextQuestionNumber: cycle1.nextQuestionNumber,
    usedQuestionIds: Array.from(usedIds),
    clarificationRound: 2,
    fallbackReason: 'test',
  });

  // Neither qPay.id nor qEmail.id may be reused!
  assert.ok(!cycle2.clientQuestions.some((q) => q.id === qPay.id), 'Cycle 2 must not reuse payment Q-ID');
  assert.ok(!cycle2.clientQuestions.some((q) => q.id === qEmail.id), 'Cycle 2 must not reuse email Q-ID');

  // Payment requirement MUST stay Razorpay — NEVER contaminated by Resend!
  const payConfirmed = cycle2.confirmedRequirements.find((c) => /payment|razorpay/i.test(`${c.title} ${c.supportingQuote}`));
  assert.ok(payConfirmed, 'Payment confirmed requirement must exist');
  assert.ok(
    !/resend/i.test(payConfirmed.supportingQuote),
    `Payment requirement must NEVER be contaminated with Resend: "${payConfirmed.supportingQuote}"`
  );

  // Email trace MUST NOT link to Payment requirement!
  const emailTrace = (cycle2.clarificationTrace ?? []).find((t) => /resend/i.test(t.answerText));
  assert.ok(emailTrace, 'Email clarification trace entry must exist');
  for (const linkedId of emailTrace.linkedRequirementIds) {
    const req = cycle2.confirmedRequirements.find((c) => c.id === linkedId);
    if (req) {
      assert.ok(
        !/payment\s*gateway|razorpay/i.test(`${req.title} ${req.supportingQuote}`),
        `Email trace must NOT link to payment requirement ${req.id} (${req.title})`
      );
    }
  }

  // Cycle 3 (Scenario D): Answer event details with future date
  cycle2.clientQuestions.forEach((q) => usedIds.add(q.id));
  const qContentCycle2 = cycle2.clientQuestions.find((q) => /event\s+details|content/i.test(`${q.relatedTopic} ${q.question}`));
  assert.ok(qContentCycle2, 'Event details question must remain open in Cycle 2');
  assert.equal(qContentCycle2.id, qContent.id, 'Event details question must preserve its original Q-ID');

  const ans3: ClarificationAnswer = {
    questionId: qContentCycle2.id,
    questionStableId: qContentCycle2.stableId,
    decisionKey: qContentCycle2.decisionKey,
    questionText: qContentCycle2.question,
    relatedTopic: qContentCycle2.relatedTopic,
    relatedRiskId: qContentCycle2.relatedRiskId,
    relatedRiskIds: qContentCycle2.relatedRiskIds,
    relatedRiskStableIds: qContentCycle2.relatedRiskStableIds,
    status: 'answered',
    answerText: 'The client will deliver all event details on 20 December 2026.',
    roundNumber: 3,
    updatedAt: '2026-12-12T03:00:00.000Z',
  };
  ans3.answerId = ensureStableAnswerId(ans3);

  const cycle3 = reanalyzeRequestRuleBased({
    originalRequest: EVENT_BOOKING_REQUEST,
    answers: [ans3],
    priorAnswers: [ans1, ans2],
    previousRequirements: toPreviousRefs(cycle2),
    previousRisks: (cycle2.risks ?? []).map((r) => ({
      id: r.id,
      stableId: r.stableId,
      title: r.title,
      category: r.category,
      status: r.status,
    })),
    previousQuestions: cycle2.clientQuestions,
    nextQuestionNumber: cycle2.nextQuestionNumber,
    usedQuestionIds: Array.from(usedIds),
    clarificationRound: 3,
    fallbackReason: 'test',
  });

  // Unanswered missing requirements (Budget, Timeline, etc.) MUST STILL be preserved after 3 sequential cycles!
  assert.ok(cycle3.missingInformation.length >= 2, 'Unanswered missing requirements must remain preserved across all 3 cycles');
  assert.ok(cycle3.readinessScore.score < 100, 'Readiness must remain < 100% while budget/timeline are still unanswered');

  // All 3 prior answered Q-IDs are retired and NEVER reused
  for (const retiredId of [qPay.id, qEmail.id, qContent.id]) {
    assert.ok(
      !cycle3.clientQuestions.some((q) => q.id === retiredId),
      `Retired ${retiredId} must not appear in Cycle 3 open questions`
    );
  }

  // Content delivery risk MUST stay Open with schedule confirmed, updated explanation, and NO duplicate prefix!
  const contentRisk3 = (cycle3.risks ?? []).find((r) => /content|event\s+details/i.test(r.title));
  assert.ok(contentRisk3, 'Content dependency risk must remain present');
  assert.equal(contentRisk3.status, 'Open');
  assert.equal(contentRisk3.dependencyState, 'decision_resolved_dependency_pending');
  assert.match(contentRisk3.explanation, /20 December 2026/i, 'Risk explanation must acknowledge confirmed delivery date');
  assert.doesNotMatch(
    contentRisk3.explanation,
    /unspecified later time/i,
    'Risk explanation must no longer claim an unspecified later time once schedule is confirmed'
  );
  assert.ok(contentRisk3.outstandingDependencyNote, 'Outstanding dependency note must be present');
  assert.doesNotMatch(
    contentRisk3.outstandingDependencyNote,
    /^Outstanding implementation dependency:/i,
    'outstandingDependencyNote must NOT include a duplicate leading prefix'
  );

  // Markdown & PDF must also have zero duplicate prefix and preserve non-reused Q-IDs
  const md = formatBriefToMarkdown(cycle3);
  assert.doesNotMatch(
    md,
    /Outstanding implementation dependency:\s*Outstanding implementation dependency:/i,
    'Markdown must not contain doubled Outstanding implementation dependency prefix'
  );
  const pdfModel = preparePdfExportModel({
    analysis: cycle3,
    customBriefText: null,
    clarificationHistory: [],
  });
  for (let i = 0; i < cycle3.clientQuestions.length; i++) {
    assert.equal(
      pdfModel.questionRows[i][0],
      cycle3.clientQuestions[i].id,
      'PDF question rows must display exact stable non-reused q.id rather than renumbered Q1..Qn'
    );
  }
});

// =========================================================================
// 3. QA 6 Scenario G: Cross-domain anti-contamination when legacy Q1 repeats
//    OR buggy AI misattributes Resend to Payment Integration
// =========================================================================
test('QA6 Scenario G: cross-domain anti-contamination blocks Resend from binding to Payment Integration even when both answers carried legacy Q1', () => {
  const ansPay: ClarificationAnswer = {
    questionId: 'Q1',
    questionStableId: 'QST-PAY-LEGACY',
    decisionKey: 'decision:payment_provider',
    questionText: 'Which payment gateway should be used?',
    relatedTopic: 'Payment Integration',
    status: 'answered',
    answerText: 'Use Razorpay.',
    roundNumber: 1,
    updatedAt: '2026-12-12T01:00:00.000Z',
  };
  ansPay.answerId = ensureStableAnswerId(ansPay);

  const ansEmail: ClarificationAnswer = {
    questionId: 'Q1', // Deliberately simulated legacy Q1 collision!
    questionStableId: 'QST-EMAIL-LEGACY',
    decisionKey: 'decision:email_provider',
    questionText: 'Which email provider should be used?',
    relatedTopic: 'Email Confirmations',
    status: 'answered',
    answerText: 'Use Resend for email confirmations.',
    roundNumber: 2,
    updatedAt: '2026-12-12T02:00:00.000Z',
  };
  ansEmail.answerId = ensureStableAnswerId(ansEmail);

  // Simulate buggy AI attaching Resend quote to Payment Integration!
  const contaminatedConfirmed = [
    {
      id: 'C1',
      stableId: 'REQ-PAY-1',
      title: 'Payment Integration',
      description: 'Payment gateway integration.',
      supportingQuote: 'Use Resend for email confirmations.',
      quoteVerification: {
        originalQuote: 'Use Resend for email confirmations.',
        matchedText: 'Use Resend for email confirmations.',
        matchType: 'exact' as const,
        startOffset: null,
        endOffset: null,
        source: 'clarification_answer' as const,
        sourceQuestionId: 'Q1',
      },
      evidenceSource: 'clarification_answer' as const,
      evidenceQuestionId: 'Q1',
      category: 'Tech & Hosting' as const,
      isExclusion: false,
      needsHumanReview: false,
      semanticCheck: {
        verdict: 'supports' as const,
        reason: 'Verified fixture',
      },
    },
  ];

  const incorporated = incorporateClarificationAnswers({
    originalRequest: EVENT_BOOKING_REQUEST,
    confirmedRequirements: contaminatedConfirmed,
    unclearRequirements: [],
    missingInformation: [],
    clarificationAnswers: [ansPay, ansEmail],
  });

  // Payment requirement MUST NOT contain Resend; Email requirement MUST be separate and contain Resend
  const paymentItems = incorporated.confirmedRequirements.filter((c) =>
    /payment|razorpay/i.test(`${c.title} ${c.supportingQuote}`)
  );
  const emailItems = incorporated.confirmedRequirements.filter((c) =>
    /email|resend/i.test(`${c.title} ${c.supportingQuote}`)
  );

  assert.ok(paymentItems.length >= 1, 'Razorpay payment decision must be captured');
  assert.ok(emailItems.length >= 1, 'Resend email decision must be captured');
  for (const p of paymentItems) {
    assert.doesNotMatch(p.supportingQuote, /resend/i, 'Payment item must never cite Resend');
  }
  for (const e of emailItems) {
    assert.doesNotMatch(e.supportingQuote, /razorpay/i, 'Email item must never cite Razorpay');
  }

  // Trace for Resend must never point to Razorpay payment item
  const resendTrace = incorporated.clarificationTrace.find((t) => /resend/i.test(t.answerText));
  const razorpayTrace = incorporated.clarificationTrace.find((t) => /razorpay/i.test(t.answerText));
  assert.ok(resendTrace && razorpayTrace);
  assert.notEqual(resendTrace.answerId, razorpayTrace.answerId);
  assert.equal(
    resendTrace.linkedRequirementIds.filter((id) => razorpayTrace.linkedRequirementIds.includes(id)).length,
    0,
    'Resend and Razorpay traces must never share the same linked requirement ID'
  );
});

// =========================================================================
// 4. QA 6 Scenario E: Sequential vs Combined Event Booking equivalence
// =========================================================================
test('QA6 Scenario E: sequential 3-cycle clarification and combined 1-cycle clarification converge on consistent risks, requirements, and readiness', () => {
  const initial = analyzeRequestRuleBased(EVENT_BOOKING_REQUEST, 'test');
  const qPay = initial.clientQuestions.find((q) => /payment\s*gateway/i.test(`${q.relatedTopic} ${q.question}`))!;
  const qEmail = initial.clientQuestions.find((q) => /email/i.test(`${q.relatedTopic} ${q.question}`))!;
  const qContent = initial.clientQuestions.find((q) => /event\s+details|content/i.test(`${q.relatedTopic} ${q.question}`))!;

  const mkAns = (q: ClientQuestion, answerText: string, roundNumber: number): ClarificationAnswer => {
    const a: ClarificationAnswer = {
      questionId: q.id,
      questionStableId: q.stableId,
      decisionKey: q.decisionKey,
      questionText: q.question,
      relatedTopic: q.relatedTopic,
      relatedRiskId: q.relatedRiskId,
      relatedRiskIds: q.relatedRiskIds,
      relatedRiskStableIds: q.relatedRiskStableIds,
      status: 'answered',
      answerText,
      roundNumber,
      updatedAt: `2026-12-12T0${roundNumber}:00:00.000Z`,
    };
    return { ...a, answerId: ensureStableAnswerId(a) };
  };

  const aPay = mkAns(qPay, 'Use Razorpay.', 1);
  const aEmail = mkAns(qEmail, 'Use Resend.', 2);
  const aContent = mkAns(qContent, 'The client will deliver all event details on 20 December 2026.', 3);

  // Combined 1-cycle submission
  const combined = reanalyzeRequestRuleBased({
    originalRequest: EVENT_BOOKING_REQUEST,
    answers: [aPay, aEmail, aContent],
    previousRequirements: toPreviousRefs(initial),
    previousQuestions: initial.clientQuestions,
    nextQuestionNumber: initial.nextQuestionNumber,
    usedQuestionIds: initial.clientQuestions.map((q) => q.id),
    clarificationRound: 1,
    fallbackReason: 'test',
  });

  // Sequential 3-cycle submission
  const r1 = reanalyzeRequestRuleBased({
    originalRequest: EVENT_BOOKING_REQUEST,
    answers: [aPay],
    previousRequirements: toPreviousRefs(initial),
    previousQuestions: initial.clientQuestions,
    nextQuestionNumber: initial.nextQuestionNumber,
    usedQuestionIds: initial.clientQuestions.map((q) => q.id),
    clarificationRound: 1,
    fallbackReason: 'test',
  });
  const r2 = reanalyzeRequestRuleBased({
    originalRequest: EVENT_BOOKING_REQUEST,
    answers: [aEmail],
    priorAnswers: [aPay],
    previousRequirements: toPreviousRefs(r1),
    previousQuestions: r1.clientQuestions,
    nextQuestionNumber: r1.nextQuestionNumber,
    usedQuestionIds: [...initial.clientQuestions.map((q) => q.id), ...r1.clientQuestions.map((q) => q.id)],
    clarificationRound: 2,
    fallbackReason: 'test',
  });
  const sequential = reanalyzeRequestRuleBased({
    originalRequest: EVENT_BOOKING_REQUEST,
    answers: [aContent],
    priorAnswers: [aPay, aEmail],
    previousRequirements: toPreviousRefs(r2),
    previousQuestions: r2.clientQuestions,
    nextQuestionNumber: r2.nextQuestionNumber,
    usedQuestionIds: [
      ...initial.clientQuestions.map((q) => q.id),
      ...r1.clientQuestions.map((q) => q.id),
      ...r2.clientQuestions.map((q) => q.id),
    ],
    clarificationRound: 3,
    fallbackReason: 'test',
  });

  // Both workflows must have identical risk status counts and identical missing counts & readiness score
  const riskSummary = (b: BriefAnalysis) =>
    (b.risks ?? [])
      .map((r) => `${r.category}|${r.title}|${r.status}|${r.dependencyState ?? ''}`)
      .sort();

  assert.deepEqual(riskSummary(sequential), riskSummary(combined));
  assert.equal(sequential.missingInformation.length, combined.missingInformation.length);
  assert.equal(sequential.readinessScore.score, combined.readinessScore.score);
});

// =========================================================================
// 5. QA 6 Scenario H & I: Reordered questions + Skipped / Not Decided Yet
// =========================================================================
test('QA6 Scenarios H & I: reordered questions keep stable IDs and skipped / not_decided answers never resolve requirements or drop open items', () => {
  const initial = analyzeRequestRuleBased(EVENT_BOOKING_REQUEST, 'test');
  const reversedQuestions = [...initial.clientQuestions].reverse();

  // Deduplicate reversed questions with questionIdContext -> each question keeps its EXACT original ID!
  const preserved = deduplicateClientQuestions(
    reversedQuestions,
    [],
    [],
    initial.risks ?? [],
    buildQuestionIdContext(initial, initial.clientQuestions.map((q) => q.id))
  );

  for (const orig of initial.clientQuestions) {
    const match = preserved.find((p) => p.stableId === orig.stableId);
    assert.ok(match, `Question ${orig.id} (${orig.stableId}) must survive reordering`);
    assert.equal(match.id, orig.id, `Reordered question must preserve exact ID ${orig.id}`);
  }

  // Submit skipped + not_decided + vague answers
  const q0 = initial.clientQuestions[0];
  const q1 = initial.clientQuestions[1];
  const deferredAnswers: ClarificationAnswer[] = (
    [
      {
        questionId: q0.id,
        questionStableId: q0.stableId,
        decisionKey: q0.decisionKey,
        questionText: q0.question,
        relatedTopic: q0.relatedTopic,
        status: 'not_decided' as const,
        answerText: '',
        roundNumber: 1,
        updatedAt: '2026-12-12T00:00:00.000Z',
      },
      {
        questionId: q1.id,
        questionStableId: q1.stableId,
        decisionKey: q1.decisionKey,
        questionText: q1.question,
        relatedTopic: q1.relatedTopic,
        status: 'skipped' as const,
        answerText: '',
        roundNumber: 1,
        updatedAt: '2026-12-12T00:00:01.000Z',
      },
    ] satisfies ClarificationAnswer[]
  ).map((a) => ({ ...a, answerId: ensureStableAnswerId(a) }));

  const afterDeferred = reanalyzeRequestRuleBased({
    originalRequest: EVENT_BOOKING_REQUEST,
    answers: deferredAnswers,
    previousRequirements: toPreviousRefs(initial),
    previousQuestions: initial.clientQuestions,
    nextQuestionNumber: initial.nextQuestionNumber,
    usedQuestionIds: initial.clientQuestions.map((q) => q.id),
    clarificationRound: 1,
    fallbackReason: 'test',
  });

  assert.equal(
    afterDeferred.missingInformation.length,
    initial.missingInformation.length,
    'Skipped / not_decided answers must never remove missing requirements'
  );
  assert.equal(
    (afterDeferred.risks ?? []).filter((r) => r.status === 'Resolved').length,
    0,
    'Skipped / not_decided answers must never resolve any risk'
  );
});

// =========================================================================
// 6. QA 6 Section 4: Readiness Score 100% + Open Implementation Dependency
//    explicit distinction in helper, Markdown, and PDF export
// =========================================================================
test('QA6 Section 4: Readiness keeps exact formula and explicitly distinguishes 100% requirement clarification from open implementation dependencies', () => {
  const exactScore = calculateReadinessScore(7, 0, 0);
  assert.equal(exactScore.score, 100, 'Readiness formula must remain unchanged');

  const initial = analyzeRequestRuleBased(EVENT_BOOKING_REQUEST, 'test');
  const syntheticAllClarified: BriefAnalysis = {
    ...initial,
    unclearRequirements: [],
    missingInformation: [],
    readinessScore: calculateReadinessScore(initial.confirmedRequirements.length, 0, 0),
    risks: [
      {
        id: 'R1',
        stableId: 'RSK-CONTENT',
        title: 'Pending client-provided content or external assets',
        category: 'Dependency Risks',
        severity: 'Medium',
        status: 'Open',
        dependencyState: 'decision_resolved_dependency_pending',
        relatedRequirements: ['Event details'],
        supportingEvidence: [
          {
            quote: 'The client will provide event details later.',
            source: 'original_request',
            matchType: 'exact',
            startOffset: 0,
            endOffset: 44,
          },
        ],
        explanation:
          'The client confirmed a delivery schedule (Q3: "20 December 2026"), while actual content remains pending.',
        potentialImpact: 'Launch may be delayed until event details are received.',
        recommendedResolution: 'Track delivery on 20 December 2026.',
        clarificationQuestion: 'When will event details be supplied?',
        resolutionNote: 'Delivery schedule confirmed via Q3: "20 December 2026".',
        outstandingDependencyNote:
          'Required client content / event details are not yet supplied (scheduled delivery: "20 December 2026").',
      },
    ],
  };

  const distinctionNote = buildReadinessDependencyDistinctionNote(syntheticAllClarified);
  assert.ok(distinctionNote, 'Distinction note must appear when readiness is 100% with an open implementation dependency');
  assert.match(distinctionNote, /Requirement clarification is 100% complete/i);
  assert.match(distinctionNote, /open implementation dependency remains pending/i);

  const md = formatBriefToMarkdown(syntheticAllClarified);
  assert.match(md, /Implementation Dependency Note:/);
  assert.match(md, /Requirement clarification is 100% complete/i);

  const pdfModel = preparePdfExportModel({
    analysis: syntheticAllClarified,
    clarificationHistory: [],
    customBriefText: `${md}\n\nBriefReady Round 3 final independent QA completed by Team NEXORA.`,
  });
  assert.ok(pdfModel.readinessSummary.implementationDependencyNote);
  assert.match(pdfModel.readinessSummary.implementationDependencyNote, /Requirement clarification is 100% complete/i);

  const pdfResult = generateProjectBriefPdfBytes({
    analysis: syntheticAllClarified,
    clarificationHistory: [],
    customBriefText: `${md}\n\nBriefReady Round 3 final independent QA completed by Team NEXORA.`,
  });
  assert.equal(pdfResult.ok, true, 'Generated PDF must succeed');
  if (pdfResult.ok) {
    assert.ok(pdfResult.bytes.length > 2000, 'Generated PDF must be non-empty');
    assert.equal(new TextDecoder().decode(pdfResult.bytes.slice(0, 5)), '%PDF-');
  }
});

// =========================================================================
// 7. Preserved Bakery explicit exclusion ("No subscription box feature")
//    and localStorage StoredProjectStateSchema round-trip (Scenario J)
// =========================================================================
test('QA6 Preserved Regressions: Bakery "No subscription box feature" stays Confirmed Excluded and StoredProjectStateSchema preserves cycleId & nextQuestionNumber', () => {
  const bakery = analyzeRequestRuleBased(BAKERY_REQUEST, 'test');
  const excl = bakery.confirmedRequirements.find(
    (c) => c.isExclusion && /subscription\s+box/i.test(`${c.title} ${c.supportingQuote}`)
  );
  assert.ok(excl, '"No subscription box feature." must be classified as Confirmed Excluded');

  const stored = StoredProjectStateSchema.safeParse({
    version: 3,
    draftText: EVENT_BOOKING_REQUEST,
    latestAnalysis: { ...bakery, nextQuestionNumber: 9 },
    originalAnalysis: bakery,
    clarificationAnswers: {},
    clarificationHistory: [
      {
        roundNumber: 1,
        cycleId: 'CYCLE-1',
        submittedAt: '2026-12-12T00:00:00.000Z',
        answers: [],
        readinessScoreAfter: bakery.readinessScore.score,
        confirmedCountAfter: bakery.confirmedRequirements.length,
        unclearCountAfter: bakery.unclearRequirements.length,
        missingCountAfter: bakery.missingInformation.length,
        openRisksAfter: 0,
      },
    ],
    customBriefText: null,
    savedAt: '2026-12-12T00:00:00.000Z',
  });
  assert.equal(stored.success, true, 'StoredProjectStateSchema must accept cycleId and nextQuestionNumber');
});
